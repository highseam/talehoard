import type { RequestHandler } from './$types';
import { getShow, stores } from '$lib/talehoard/load';

const OPEN = 'User-agent: *\nDisallow: /admin\nDisallow: /api/\n';

/**
 * GET /robots.txt. Everything is open except the admin and the API.
 *
 * A show marked "Keep this site out of search" is NOT closed off here, on
 * purpose. The request not to be listed is a noindex tag and header on every
 * page, and a crawler that is turned away at the door never reads it: the
 * address can then still be listed, bare, if anything links to it. So the
 * pages stay crawlable and each one says "do not list me".
 */
export const GET: RequestHandler = async ({ locals, platform }) => {
	const show = await getShow(stores(locals, platform));
	const note = show.hidden ? '# This site asks not to be listed in search: every page carries a noindex tag.\n# Crawling stays allowed so that request can be read.\n' : '';
	return new Response(note + OPEN, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=300' } });
};
