/**
 * The site's AI connection, as its owner sets it in the admin.
 *
 * A developer puts OPENROUTER_API_KEY in the Worker's environment and is
 * done. Someone who set the site up with one click has never seen a
 * terminal, so the same thing can be done from the admin: "Connect
 * OpenRouter" sends them to OpenRouter to approve a key for this site
 * (OAuth with PKCE, no password or key ever typed here), or a key can be
 * pasted. The environment still wins where it is set.
 *
 * How the key is kept:
 *  - In the site's own database, in the `th_install` table, which is not a
 *    highseam collection: the REST API cannot return it.
 *  - Encrypted (AES-GCM) with a key made from the site's session secret.
 *  - Never sent back to a browser. The admin shows its last four characters.
 *
 * What the encryption is worth, plainly: where the session secret is one
 * Talehoard made and keeps in the same database, it protects against the
 * key being read out of a table view or an export, and not against someone
 * who holds the whole database. Where CMS_SECRET is set in the environment,
 * the database alone is not enough to read it.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { DEFAULTS, type AiEnv } from './providers';

const TABLE = 'CREATE TABLE IF NOT EXISTS th_install (key TEXT PRIMARY KEY, value TEXT NOT NULL)';
const KEY_ROW = 'ai-openrouter-key';
const SETTINGS_ROW = 'ai-settings';

const encoder = new TextEncoder();
const clean = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() ? value.trim() : undefined);

// --- Encoding ---------------------------------------------------------------

function toBase64Url(bytes: Uint8Array): string {
	let binary = '';
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
	const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
	const bytes = new Uint8Array(new ArrayBuffer(binary.length));
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
	return bytes;
}

const toHex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

/** A random token that is safe in a URL and a cookie. */
export function randomToken(bytes = 32): string {
	return toBase64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

// --- Sealing ----------------------------------------------------------------

async function sealingKey(secret: string): Promise<CryptoKey> {
	const digest = await crypto.subtle.digest('SHA-256', encoder.encode(`talehoard ai connection v1\n${secret}`));
	return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

/** Encrypt `plain` so that only someone with `secret` can read it back. */
export async function seal(secret: string, plain: string): Promise<string> {
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await sealingKey(secret), encoder.encode(plain));
	return `v1.${toBase64Url(iv)}.${toBase64Url(new Uint8Array(sealed))}`;
}

/** What `seal` hid, or null when the secret is not the one it was sealed with. */
export async function unseal(secret: string, sealed: string): Promise<string | null> {
	const [version, iv, data] = sealed.split('.');
	if (version !== 'v1' || !iv || !data) return null;
	try {
		const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64Url(iv) }, await sealingKey(secret), fromBase64Url(data));
		return new TextDecoder().decode(plain);
	} catch {
		return null;
	}
}

// --- What is stored ---------------------------------------------------------

/** Which service does a job. `auto` leaves it to what is set up (see providers.ts). */
export type Choice = 'auto' | 'workers' | 'openrouter';

export interface AiSettings {
	transcribe: Choice;
	/** A model id for the choice above, or '' for the usual one. */
	transcribeModel: string;
	write: Choice;
	writeModel: string;
}

export const NO_SETTINGS: AiSettings = { transcribe: 'auto', transcribeModel: '', write: 'auto', writeModel: '' };

export interface KeyNote {
	/** The last four characters, the only part of the key the admin ever shows. */
	last4: string;
	/** How it got here: approved at OpenRouter, or pasted. */
	via: 'connect' | 'paste';
	/** When, as an ISO date. */
	at: string;
}

export interface Connection {
	/** The key itself. Server only: never put this in page data. */
	key: string | null;
	note: KeyNote | null;
	/** A key is stored but the site's secret no longer opens it. */
	unreadable: boolean;
	settings: AiSettings;
}

const isChoice = (value: unknown): value is Choice => value === 'auto' || value === 'workers' || value === 'openrouter';
const modelId = (value: unknown): string => {
	const id = typeof value === 'string' ? value.trim() : '';
	return /^[\w@./:+-]{1,120}$/.test(id) ? id : '';
};

/** Settings from a form or a stored row; anything unexpected falls back to `auto`. */
export function asSettings(value: unknown): AiSettings {
	const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
	return {
		transcribe: isChoice(raw.transcribe) ? raw.transcribe : 'auto',
		transcribeModel: modelId(raw.transcribeModel),
		write: isChoice(raw.write) ? raw.write : 'auto',
		writeModel: modelId(raw.writeModel)
	};
}

/** A pasted key, tidied; null when it cannot be one. */
export function asKey(value: unknown): string | null {
	const key = typeof value === 'string' ? value.trim() : '';
	return /^[\x21-\x7e]{20,300}$/.test(key) ? key : null;
}

function parse(text: string | undefined): Record<string, unknown> {
	try {
		const value = JSON.parse(text ?? 'null');
		return value && typeof value === 'object' ? value : {};
	} catch {
		return {};
	}
}

/** What the admin has stored. A site that has stored nothing has no table yet, which is not an error. */
export async function readConnection(db: D1Database, secret: string | undefined): Promise<Connection> {
	let rows: { key: string; value: string }[] = [];
	try {
		const found = await db.prepare('SELECT key, value FROM th_install WHERE key IN (?, ?)').bind(KEY_ROW, SETTINGS_ROW).all<{ key: string; value: string }>();
		rows = found.results ?? [];
	} catch {
		rows = [];
	}
	const stored = parse(rows.find((row) => row.key === KEY_ROW)?.value);
	const settings = asSettings(parse(rows.find((row) => row.key === SETTINGS_ROW)?.value));
	if (typeof stored.sealed !== 'string') return { key: null, note: null, unreadable: false, settings };
	const key = secret ? await unseal(secret, stored.sealed) : null;
	const note: KeyNote = {
		last4: typeof stored.last4 === 'string' ? stored.last4.slice(-4) : '',
		via: stored.via === 'connect' ? 'connect' : 'paste',
		at: typeof stored.at === 'string' ? stored.at : ''
	};
	return { key, note, unreadable: key === null, settings };
}

async function put(db: D1Database, key: string, value: unknown): Promise<void> {
	await db.prepare(TABLE).run();
	await db.prepare('INSERT INTO th_install (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(key, JSON.stringify(value)).run();
}

export async function saveKey(db: D1Database, secret: string, key: string, via: KeyNote['via'], now = new Date()): Promise<void> {
	await put(db, KEY_ROW, { sealed: await seal(secret, key), last4: key.slice(-4), via, at: now.toISOString() });
}

export async function removeKey(db: D1Database): Promise<void> {
	await db.prepare(TABLE).run();
	await db.prepare('DELETE FROM th_install WHERE key = ?').bind(KEY_ROW).run();
}

export async function saveSettings(db: D1Database, settings: AiSettings): Promise<void> {
	await put(db, SETTINGS_ROW, asSettings(settings));
}

// --- What it comes to -------------------------------------------------------

function modelFor(choice: Choice, model: string, usual: { workers: string; openRouter: string }): string | undefined {
	if (choice === 'workers') return model.startsWith('@cf/') ? model : usual.workers;
	if (choice === 'openrouter') return model && !model.startsWith('@cf/') ? model : usual.openRouter;
	return undefined;
}

/**
 * The AI settings a request works with: the Worker's environment, with
 * what the admin stored filling whatever the environment leaves unset.
 */
export function withConnection(env: AiEnv, connection: Pick<Connection, 'key' | 'settings'> | null): AiEnv {
	const settings = connection?.settings ?? NO_SETTINGS;
	return {
		AI: env.AI,
		OPENROUTER_BASE_URL: env.OPENROUTER_BASE_URL,
		OPENROUTER_API_KEY: clean(env.OPENROUTER_API_KEY) ?? connection?.key ?? undefined,
		AI_TRANSCRIBE_MODEL:
			clean(env.AI_TRANSCRIBE_MODEL) ??
			modelFor(settings.transcribe, settings.transcribeModel, { workers: DEFAULTS.workersTranscribe, openRouter: DEFAULTS.openRouterTranscribe }),
		AI_TEXT_MODEL:
			clean(env.AI_TEXT_MODEL) ?? modelFor(settings.write, settings.writeModel, { workers: DEFAULTS.workersText, openRouter: DEFAULTS.openRouterText })
	};
}

// --- Connecting at OpenRouter ------------------------------------------------

/** The cookie that carries a connection attempt across the trip to OpenRouter and back. */
export const CONNECT_COOKIE = 'th_ai_connect';

/** A reason connecting did not work, in words fit to show. */
export class ConnectionProblem extends Error {}

const apiBase = (env: AiEnv) => (clean(env.OPENROUTER_BASE_URL) ?? DEFAULTS.openRouterBase).replace(/\/+$/, '');

/**
 * The page a person approves the connection on, or null when the API in
 * use is not OpenRouter's own (an AI Gateway address, say), which has no
 * such page: there a key is pasted.
 */
export function approvalPage(env: AiEnv): URL | null {
	try {
		const base = new URL(apiBase(env));
		return base.pathname === '/api/v1' ? new URL('/auth', base.origin) : null;
	} catch {
		return null;
	}
}

/** The PKCE challenge for a verifier: the SHA-256 of it, base64url. */
export async function challengeFor(verifier: string): Promise<string> {
	return toBase64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(verifier))));
}

/** Where to send the person to approve a key for this site. */
export function approvalUrl(page: URL, ask: { callback: string; challenge: string; state: string; label: string }): string {
	const url = new URL(page);
	url.searchParams.set('callback_url', ask.callback);
	url.searchParams.set('code_challenge', ask.challenge);
	url.searchParams.set('code_challenge_method', 'S256');
	url.searchParams.set('state', ask.state);
	url.searchParams.set('key_label', ask.label);
	return url.toString();
}

/** Trade the code OpenRouter sent back for the key it stands for. */
export async function exchangeCode(env: AiEnv, code: string, verifier: string, doFetch: typeof fetch = fetch): Promise<string> {
	let response: Response;
	try {
		response = await doFetch(`${apiBase(env)}/auth/keys`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: 'S256' }),
			signal: AbortSignal.timeout(20_000)
		});
	} catch {
		throw new ConnectionProblem('OpenRouter could not be reached to finish connecting.');
	}
	if (!response.ok) {
		await response.body?.cancel().catch(() => {});
		throw new ConnectionProblem(
			response.status === 403
				? 'OpenRouter would not hand over the key: the approval had expired or did not match. Connect again.'
				: `OpenRouter answered ${response.status} when asked for the key.`
		);
	}
	const body = (await response.json().catch(() => null)) as { key?: unknown } | null;
	const key = asKey(body?.key);
	if (!key) throw new ConnectionProblem('OpenRouter answered without a key.');
	return key;
}

export interface KeyStatus {
	ok: boolean;
	/** In words fit to show. */
	message: string;
	/** US dollars left on the key's own limit, or null when it has none. */
	remaining: number | null;
	/** US dollars the key has spent. */
	used: number | null;
}

/** Ask the service whether it accepts the key, and what it knows about it. */
export async function keyStatus(env: AiEnv, key: string, doFetch: typeof fetch = fetch): Promise<KeyStatus> {
	const none = { remaining: null, used: null };
	let response: Response;
	try {
		response = await doFetch(`${apiBase(env)}/key`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) });
	} catch {
		return { ok: false, message: 'The service could not be reached. Try again in a moment.', ...none };
	}
	if (response.status === 401 || response.status === 403) {
		await response.body?.cancel().catch(() => {});
		return { ok: false, message: 'The key was refused. It may have been deleted or switched off at OpenRouter.', ...none };
	}
	if (!response.ok) {
		await response.body?.cancel().catch(() => {});
		return { ok: false, message: `The service answered ${response.status}.`, ...none };
	}
	const body = (await response.json().catch(() => null)) as { data?: Record<string, unknown> } | null;
	const data = body?.data ?? {};
	const number = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
	const remaining = number(data.limit_remaining);
	const used = number(data.usage);
	if (remaining !== null && remaining <= 0) return { ok: false, message: 'The key works, but its spending limit is used up.', remaining, used };
	return { ok: true, message: 'The key works.', remaining, used };
}

/** OpenRouter's own pages for a key. They open only for the account that owns it. */
export async function keyPages(env: AiEnv, key: string): Promise<{ activity: string; settings: string } | null> {
	const page = approvalPage(env);
	if (!page) return null;
	const hash = toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(key))));
	return { activity: `${page.origin}/logs?api_key_hash=${hash}`, settings: `${page.origin}/keys/${hash}` };
}
