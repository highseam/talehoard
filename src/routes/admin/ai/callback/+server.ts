import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { CONNECT_COOKIE, ConnectionProblem, exchangeCode, readConnection, saveKey, withConnection } from '$lib/talehoard/ai/connection';

/**
 * GET /admin/ai/callback — where OpenRouter sends the person back after they
 * approve (or refuse) a key for this site.
 *
 * It arrives with a one-time code. The code is only worth anything together
 * with the verifier this site made before sending them off, which sits in a
 * cookie only this browser has; `state` ties the two halves to one attempt.
 * The key is fetched server to server and stored. It never reaches the page.
 *
 * Every outcome goes back to /admin/ai with a short word saying how it went.
 * The words are a fixed set; nothing from the address is shown as text.
 */
export const GET: RequestHandler = async (event) => {
	const back = (outcome: string): never => redirect(303, `/admin/ai?connect=${outcome}`);
	if (!event.locals.user) {
		redirect(303, `/admin/login?redirect=${encodeURIComponent(event.url.pathname + event.url.search)}`);
	}
	const env = event.platform?.env;
	if (!env?.DB || !env.CMS_SECRET) return back('nostore');

	const cookie = event.cookies.get(CONNECT_COOKIE) ?? '';
	event.cookies.delete(CONNECT_COOKIE, { path: '/admin/ai' });
	const dot = cookie.indexOf('.');
	const state = dot > 0 ? cookie.slice(0, dot) : '';
	const verifier = dot > 0 ? cookie.slice(dot + 1) : '';

	const code = event.url.searchParams.get('code');
	// Refused at OpenRouter: it sends the person back with no code.
	if (!code) return back('cancelled');
	// No cookie: the attempt is older than ten minutes, or began in another browser.
	if (!state || !verifier) return back('expired');
	if (event.url.searchParams.get('state') !== state) return back('mismatch');

	const connection = await readConnection(env.DB, env.CMS_SECRET);
	let key: string;
	try {
		key = await exchangeCode(withConnection(env, connection), code, verifier);
	} catch (err) {
		if (err instanceof ConnectionProblem) return back(/expired|did not match/.test(err.message) ? 'expired' : 'failed');
		throw err;
	}
	await saveKey(env.DB, env.CMS_SECRET, key, 'connect');
	return back('done');
};
