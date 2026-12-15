import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireEditor } from '$lib/talehoard/editor';
import { checkAndReport } from '$lib/talehoard/import/refresh';
import { actorOf } from '$lib/talehoard/import/server';

/**
 * POST /admin/import/check — look at the feed this show was imported from,
 * now: add what is new among its newest episodes and bring the ones already
 * here into step. The same check the site makes by itself about once an
 * hour when it follows a feed, here as the editor who pressed the button.
 */
export const POST: RequestHandler = async (event) => {
	requireEditor(event);
	return json(await checkAndReport(actorOf(event)));
};
