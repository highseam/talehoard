/**
 * The secret that signs login sessions, for an install that was not given
 * a good one.
 *
 * highseam signs sessions with CMS_SECRET and, when there is none, with a
 * constant that is printed in its source. A site set up with one click has
 * either no secret or the example value from `.dev.vars.example`, and both
 * are public: anyone could sign themselves a session. So when the secret
 * is missing or is one of those known values, Talehoard makes a random one
 * the first time it is needed and keeps it in the site's own database. An
 * owner who sets a real CMS_SECRET is left alone.
 */
import type { D1Database } from '@cloudflare/workers-types';

/** Values that are public knowledge: the example file's, highseam's fallback, and the usual stand-ins. */
const KNOWN = new Set(['change-me-to-a-long-random-string', 'dev-secret-change-me', 'changeme', 'change-me', 'secret', 'password']);

/** Whether a configured secret is fit to sign sessions with. */
export function usableSecret(value: unknown): value is string {
	if (typeof value !== 'string') return false;
	const secret = value.trim();
	return secret.length >= 16 && !KNOWN.has(secret.toLowerCase());
}

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

let pending: Promise<string> | null = null;

async function readOrCreate(db: D1Database): Promise<string> {
	await db.prepare('CREATE TABLE IF NOT EXISTS th_install (key TEXT PRIMARY KEY, value TEXT NOT NULL)').run();
	// Two first requests may race; only one row wins, and both read that one back.
	const fresh = hex(crypto.getRandomValues(new Uint8Array(32)));
	await db.prepare('INSERT OR IGNORE INTO th_install (key, value) VALUES (?, ?)').bind('session-secret', fresh).run();
	const row = await db.prepare('SELECT value FROM th_install WHERE key = ?').bind('session-secret').first<{ value: string }>();
	if (!row?.value) throw new Error('Could not store the session secret.');
	return row.value;
}

/** This install's own session secret, made on first use and kept in its database. */
export function installSecret(db: D1Database): Promise<string> {
	pending ??= readOrCreate(db).catch((err) => {
		pending = null;
		throw err;
	});
	return pending;
}
