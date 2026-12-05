import { describe, expect, it } from 'vitest';
import {
	ConnectionProblem,
	NO_SETTINGS,
	approvalPage,
	approvalUrl,
	asKey,
	asSettings,
	challengeFor,
	exchangeCode,
	keyPages,
	keyStatus,
	randomToken,
	readConnection,
	removeKey,
	saveKey,
	saveSettings,
	seal,
	unseal,
	withConnection
} from './connection';
import { DEFAULTS, transcriber, writer } from './providers';

/** A stand-in for the one D1 table this uses. */
function database(options: { table?: boolean } = {}) {
	const rows = new Map<string, string>();
	let table = options.table ?? false;
	const statement = (sql: string, args: unknown[] = []) => ({
		bind: (...bound: unknown[]) => statement(sql, bound),
		async run() {
			if (/^CREATE TABLE/.test(sql)) table = true;
			else if (!table) throw new Error('no such table: th_install');
			else if (/^INSERT/.test(sql)) rows.set(String(args[0]), String(args[1]));
			else if (/^DELETE/.test(sql)) rows.delete(String(args[0]));
			return { success: true };
		},
		async all() {
			if (!table) throw new Error('no such table: th_install');
			return { results: args.filter((key) => rows.has(String(key))).map((key) => ({ key, value: rows.get(String(key)) })) };
		}
	});
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	return { db: { prepare: (sql: string) => statement(sql) } as any, rows };
}

const SECRET = 'a-long-enough-site-secret-0123456789';
// Made up, and deliberately not in the shape of a real key: a string that
// looks like one trips secret scanners, and rightly.
const KEY = 'made-up-key-for-these-tests-only-0123456789-7f3c';

describe('sealing', () => {
	it('gives back what it was given, to the right secret only', async () => {
		const sealed = await seal(SECRET, KEY);
		expect(sealed).not.toContain(KEY);
		expect(sealed.startsWith('v1.')).toBe(true);
		expect(await unseal(SECRET, sealed)).toBe(KEY);
		expect(await unseal('another-secret-entirely-0123456789', sealed)).toBeNull();
	});
	it('never seals the same way twice', async () => {
		expect(await seal(SECRET, KEY)).not.toBe(await seal(SECRET, KEY));
	});
	it('refuses what it did not make', async () => {
		expect(await unseal(SECRET, 'nonsense')).toBeNull();
		expect(await unseal(SECRET, 'v1.AAAA.BBBB')).toBeNull();
	});
});

describe('the stored connection', () => {
	it('is empty on a site that has stored nothing, table or no table', async () => {
		for (const table of [false, true]) {
			const { db } = database({ table });
			expect(await readConnection(db, SECRET)).toEqual({ key: null, note: null, unreadable: false, settings: NO_SETTINGS });
		}
	});

	it('keeps a key sealed and notes only its last four characters', async () => {
		const { db, rows } = database();
		await saveKey(db, SECRET, KEY, 'connect', new Date('2026-12-05T10:00:00Z'));
		const stored = [...rows.values()].join(' ');
		expect(stored).not.toContain(KEY);
		expect(stored).not.toContain(KEY.slice(0, 20));
		const back = await readConnection(db, SECRET);
		expect(back.key).toBe(KEY);
		expect(back.note).toEqual({ last4: '7f3c', via: 'connect', at: '2026-12-05T10:00:00.000Z' });
		expect(back.unreadable).toBe(false);
	});

	it('says so when the site secret has changed', async () => {
		const { db } = database();
		await saveKey(db, SECRET, KEY, 'paste');
		const back = await readConnection(db, 'a-different-secret-0123456789abcdef');
		expect(back.key).toBeNull();
		expect(back.unreadable).toBe(true);
		expect(back.note?.last4).toBe('7f3c');
	});

	it('forgets the key and keeps the settings', async () => {
		const { db } = database();
		await saveKey(db, SECRET, KEY, 'paste');
		await saveSettings(db, { ...NO_SETTINGS, write: 'workers' });
		await removeKey(db);
		const back = await readConnection(db, SECRET);
		expect(back.key).toBeNull();
		expect(back.note).toBeNull();
		expect(back.settings.write).toBe('workers');
	});
});

describe('what a form may set', () => {
	it('falls back to automatic for anything unexpected', () => {
		expect(asSettings({ transcribe: 'everything', write: 7, transcribeModel: 'has spaces in it', writeModel: '<script>' })).toEqual(NO_SETTINGS);
		expect(asSettings(null)).toEqual(NO_SETTINGS);
	});
	it('keeps model ids of either kind', () => {
		const set = asSettings({ transcribe: 'workers', transcribeModel: ' @cf/openai/whisper-large-v3-turbo ', write: 'openrouter', writeModel: 'vendor/model-name:free' });
		expect(set.transcribeModel).toBe('@cf/openai/whisper-large-v3-turbo');
		expect(set.writeModel).toBe('vendor/model-name:free');
	});
	it('takes a key and nothing that could not be one', () => {
		expect(asKey(`  ${KEY}\n`)).toBe(KEY);
		expect(asKey('short')).toBeNull();
		expect(asKey('a key with spaces in the middle of it')).toBeNull();
		expect(asKey(undefined)).toBeNull();
	});
});

describe('withConnection', () => {
	const ai = { run: async () => ({}) };

	it('lets the environment win over what the admin stored', () => {
		const env = withConnection({ OPENROUTER_API_KEY: 'from-the-environment', AI_TEXT_MODEL: 'env/model' }, { key: KEY, settings: { ...NO_SETTINGS, write: 'workers' } });
		expect(env.OPENROUTER_API_KEY).toBe('from-the-environment');
		expect(env.AI_TEXT_MODEL).toBe('env/model');
	});

	it('uses the stored key where the environment has none', () => {
		const env = withConnection({ AI: ai }, { key: KEY, settings: NO_SETTINGS });
		expect(env.OPENROUTER_API_KEY).toBe(KEY);
		// Automatic: transcripts stay on the built-in service, the writing moves to OpenRouter.
		expect(transcriber(env)?.supplier).toBe('Workers AI');
		expect(writer(env)?.supplier).toBe('OpenRouter');
	});

	it('follows the service chosen for each job', () => {
		const env = withConnection({ AI: ai }, { key: KEY, settings: { transcribe: 'openrouter', transcribeModel: '', write: 'workers', writeModel: '' } });
		expect(transcriber(env)).toMatchObject({ supplier: 'OpenRouter', model: DEFAULTS.openRouterTranscribe });
		expect(writer(env)).toMatchObject({ supplier: 'Workers AI', model: DEFAULTS.workersText });
	});

	it('uses a named model only where it belongs to the chosen service', () => {
		const named = withConnection({ AI: ai }, { key: KEY, settings: { transcribe: 'auto', transcribeModel: '', write: 'openrouter', writeModel: 'vendor/model' } });
		expect(writer(named)?.model).toBe('vendor/model');
		const wrong = withConnection({ AI: ai }, { key: KEY, settings: { transcribe: 'auto', transcribeModel: '', write: 'workers', writeModel: 'vendor/model' } });
		expect(writer(wrong)?.model).toBe(DEFAULTS.workersText);
	});

	it('changes nothing for a site with no connection', () => {
		const env = withConnection({ AI: ai }, null);
		expect(env.OPENROUTER_API_KEY).toBeUndefined();
		expect(transcriber(env)?.supplier).toBe('Workers AI');
		expect(writer(env)?.supplier).toBe('Workers AI');
	});
});

describe('connecting at OpenRouter', () => {
	it('knows the approval page of OpenRouter and of nothing else', () => {
		expect(approvalPage({})?.href).toBe('https://openrouter.ai/auth');
		expect(approvalPage({ OPENROUTER_BASE_URL: 'http://127.0.0.1:5300/api/v1/' })?.href).toBe('http://127.0.0.1:5300/auth');
		expect(approvalPage({ OPENROUTER_BASE_URL: 'https://gateway.example.com/v1/account/gateway/openrouter' })).toBeNull();
	});

	it('makes a challenge the way PKCE defines it', async () => {
		// The worked example in RFC 7636, appendix B.
		expect(await challengeFor('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
	});

	it('makes tokens that are long, different and safe in an address', () => {
		const a = randomToken(48);
		expect(a).toMatch(/^[A-Za-z0-9_-]{64}$/);
		expect(randomToken(48)).not.toBe(a);
	});

	it('asks for approval with the callback, the challenge and the state', () => {
		const url = new URL(approvalUrl(new URL('https://openrouter.ai/auth'), { callback: 'https://show.example/admin/ai/callback', challenge: 'abc', state: 'xyz', label: 'Talehoard: A Show' }));
		expect(url.origin + url.pathname).toBe('https://openrouter.ai/auth');
		expect(Object.fromEntries(url.searchParams)).toEqual({
			callback_url: 'https://show.example/admin/ai/callback',
			code_challenge: 'abc',
			code_challenge_method: 'S256',
			state: 'xyz',
			key_label: 'Talehoard: A Show'
		});
	});

	it('trades the code and the verifier for the key', async () => {
		let sent: { url: string; body: unknown } | null = null;
		const doFetch = (async (url: string, init?: RequestInit) => {
			sent = { url, body: JSON.parse(String(init?.body)) };
			return Response.json({ key: KEY });
		}) as unknown as typeof fetch;
		expect(await exchangeCode({}, 'the-code', 'the-verifier', doFetch)).toBe(KEY);
		expect(sent).toEqual({
			url: 'https://openrouter.ai/api/v1/auth/keys',
			body: { code: 'the-code', code_verifier: 'the-verifier', code_challenge_method: 'S256' }
		});
	});

	it('says what went wrong in words, and never echoes the reply', async () => {
		const answering = (response: Response) => (async () => response) as unknown as typeof fetch;
		await expect(exchangeCode({}, 'c', 'v', answering(new Response('Invalid code or code_verifier', { status: 403 })))).rejects.toThrow(/Connect again/);
		await expect(exchangeCode({}, 'c', 'v', answering(new Response('boom', { status: 500 })))).rejects.toThrow(/answered 500/);
		await expect(exchangeCode({}, 'c', 'v', answering(Response.json({ nothing: true })))).rejects.toThrow(ConnectionProblem);
		const down = (async () => {
			throw new TypeError('fetch failed');
		}) as unknown as typeof fetch;
		await expect(exchangeCode({}, 'c', 'v', down)).rejects.toThrow(/could not be reached/);
	});
});

describe('keyStatus', () => {
	const answering = (response: Response) => (async () => response) as unknown as typeof fetch;

	it('reports a working key and what is left on it', async () => {
		const status = await keyStatus({}, KEY, answering(Response.json({ data: { limit: 10, limit_remaining: 7.5, usage: 2.5 } })));
		expect(status).toEqual({ ok: true, message: 'The key works.', remaining: 7.5, used: 2.5 });
	});
	it('copes with a key that has no limit', async () => {
		const status = await keyStatus({}, KEY, answering(Response.json({ data: { limit: null, limit_remaining: null, usage: 0 } })));
		expect(status).toMatchObject({ ok: true, remaining: null, used: 0 });
	});
	it('says when the limit is used up', async () => {
		const status = await keyStatus({}, KEY, answering(Response.json({ data: { limit: 5, limit_remaining: 0, usage: 5 } })));
		expect(status.ok).toBe(false);
		expect(status.message).toMatch(/used up/);
	});
	it('says when the key is refused', async () => {
		const status = await keyStatus({}, KEY, answering(new Response('no', { status: 401 })));
		expect(status).toMatchObject({ ok: false, remaining: null });
		expect(status.message).toMatch(/refused/);
	});
	it('sends the key as a bearer token to the service in use', async () => {
		let seen: { url: string; auth: string | null } | null = null;
		const doFetch = (async (url: string, init?: RequestInit) => {
			seen = { url, auth: new Headers(init?.headers).get('authorization') };
			return Response.json({ data: {} });
		}) as unknown as typeof fetch;
		await keyStatus({ OPENROUTER_BASE_URL: 'http://127.0.0.1:5300/api/v1' }, KEY, doFetch);
		expect(seen).toEqual({ url: 'http://127.0.0.1:5300/api/v1/key', auth: `Bearer ${KEY}` });
	});
});

describe('keyPages', () => {
	it('links to the key by its SHA-256, never by the key', async () => {
		const pages = await keyPages({}, 'abc');
		const hash = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
		expect(pages).toEqual({ activity: `https://openrouter.ai/logs?api_key_hash=${hash}`, settings: `https://openrouter.ai/keys/${hash}` });
	});
	it('has none for a service that is not OpenRouter', async () => {
		expect(await keyPages({ OPENROUTER_BASE_URL: 'https://gateway.example.com/v1/x' }, 'abc')).toBeNull();
	});
});
