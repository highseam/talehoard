import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad, RequestEvent } from './$types';
import {
	CONNECT_COOKIE,
	NO_SETTINGS,
	approvalPage,
	approvalUrl,
	asKey,
	asSettings,
	challengeFor,
	keyPages,
	keyStatus,
	randomToken,
	readConnection,
	removeKey,
	saveKey,
	saveSettings,
	withConnection
} from '$lib/talehoard/ai/connection';
import { transcriber, writer, type AiEnv } from '$lib/talehoard/ai/providers';
import { getShow, stores } from '$lib/talehoard/load';
import { isSameSite } from '$lib/talehoard/stats';
import { formatDate } from '$lib/talehoard/time';

const set = (value: unknown) => typeof value === 'string' && value.trim().length > 0;

/** Everything the page and its actions need to know about where the settings stand. */
async function standing(event: RequestEvent) {
	if (!event.locals.user) redirect(303, `/admin/login?redirect=${encodeURIComponent(event.url.pathname)}`);
	// The actions change what the site spends money through: only from the admin's own pages.
	if (event.request.method !== 'GET' && !isSameSite(event.request.headers, event.url.origin)) {
		error(403, 'This can only be done from the admin.');
	}
	const env = event.platform?.env;
	const db = env?.DB;
	const secret = env?.CMS_SECRET;
	const connection = db ? await readConnection(db, secret) : null;
	const effective: AiEnv = withConnection(env ?? {}, connection);
	return { env, db, secret, connection, effective, envKey: set(env?.OPENROUTER_API_KEY) };
}

export const load: PageServerLoad = async (event) => {
	const { env, db, secret, connection, effective, envKey } = await standing(event);
	const show = await getShow(stores(event.locals, event.platform));
	const listens = transcriber(effective);
	const writes = writer(effective);
	const stored = connection?.note && !connection.unreadable ? connection.note : null;
	return {
		/** Whether this server has somewhere to keep a connection at all. */
		canStore: Boolean(db && secret),
		envKey,
		// The key itself never leaves the server: its last four characters, how it came and when.
		key: stored ? { last4: stored.last4, via: stored.via, on: formatDate(stored.at, show.language, 'long', show.timeZone) } : null,
		unreadable: Boolean(connection?.unreadable),
		canConnect: Boolean(approvalPage(effective)),
		pages: stored && connection?.key ? await keyPages(effective, connection.key) : null,
		settings: connection?.settings ?? NO_SETTINGS,
		envModels: {
			transcribe: set(env?.AI_TRANSCRIBE_MODEL) ? String(env?.AI_TRANSCRIBE_MODEL).trim() : null,
			write: set(env?.AI_TEXT_MODEL) ? String(env?.AI_TEXT_MODEL).trim() : null
		},
		builtIn: Boolean(env?.AI),
		hasKey: set(effective.OPENROUTER_API_KEY),
		inUse: {
			transcribe: listens ? { supplier: listens.supplier, model: listens.model } : null,
			write: writes ? { supplier: writes.supplier, model: writes.model } : null
		},
		outcome: event.url.searchParams.get('connect')
	};
};

const NO_STORE = 'This server has no database to keep a connection in. Set OPENROUTER_API_KEY in its environment instead.';

export const actions: Actions = {
	/** Send the person to OpenRouter to approve a key for this site. */
	connect: async (event) => {
		const { db, secret, effective, envKey } = await standing(event);
		if (!db || !secret) return fail(400, { connectError: NO_STORE });
		if (envKey) return fail(400, { connectError: 'The key is set in the Worker’s environment and is managed there.' });
		const page = approvalPage(effective);
		if (!page) return fail(400, { connectError: 'This site is set to use a service that has no approval page. Paste a key instead.' });

		const verifier = randomToken(48);
		const state = randomToken(18);
		event.cookies.set(CONNECT_COOKIE, `${state}.${verifier}`, {
			path: '/admin/ai',
			httpOnly: true,
			// Lax, so it comes back with the browser when OpenRouter sends the person here again.
			sameSite: 'lax',
			secure: event.url.protocol === 'https:',
			maxAge: 600
		});
		const show = await getShow(stores(event.locals, event.platform)).catch(() => null);
		const label = `Talehoard: ${show?.title?.trim() || event.url.host}`.slice(0, 60);
		redirect(
			303,
			approvalUrl(page, { callback: `${event.url.origin}/admin/ai/callback`, challenge: await challengeFor(verifier), state, label })
		);
	},

	/** Keep a key that was made by hand at the service. */
	paste: async (event) => {
		const { db, secret, effective, envKey } = await standing(event);
		if (!db || !secret) return fail(400, { pasteError: NO_STORE });
		if (envKey) return fail(400, { pasteError: 'The key is set in the Worker’s environment and is managed there.' });
		const key = asKey((await event.request.formData()).get('key'));
		if (!key) return fail(400, { pasteError: 'That does not look like a key. Copy the whole of it, with nothing before or after.' });
		const status = await keyStatus(effective, key);
		// A key the service refuses is not kept. One it could not be asked about is: the Test button settles it later.
		if (!status.ok && /refused/.test(status.message)) return fail(400, { pasteError: status.message });
		await saveKey(db, secret, key, 'paste');
		return { saved: true, test: status };
	},

	disconnect: async (event) => {
		const { db, connection, effective } = await standing(event);
		if (!db) return fail(400, { connectError: NO_STORE });
		// Forgetting the key here does not delete it at OpenRouter; say where to do that.
		const pages = connection?.key ? await keyPages(effective, connection.key) : null;
		await removeKey(db);
		return { disconnected: true, deleteAt: pages?.settings ?? null };
	},

	test: async (event) => {
		const { effective } = await standing(event);
		const key = effective.OPENROUTER_API_KEY;
		if (!key) return fail(400, { test: { ok: false, message: 'There is no key to test.', remaining: null, used: null } });
		return { test: await keyStatus(effective, key) };
	},

	models: async (event) => {
		const { db } = await standing(event);
		if (!db) return fail(400, { modelsError: NO_STORE });
		const form = await event.request.formData();
		await saveSettings(
			db,
			asSettings({
				transcribe: form.get('transcribe'),
				transcribeModel: form.get('transcribeModel'),
				write: form.get('write'),
				writeModel: form.get('writeModel')
			})
		);
		return { modelsSaved: true };
	}
};
