import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireEditor } from '$lib/talehoard/editor';
import { checkShow } from '$lib/talehoard/import/plan';
import { importShow, publicUrl, saveShow } from '$lib/talehoard/import/server';

/**
 * POST /admin/import/show — save what a feed says about the show.
 * Body: { show, feedUrl, details, hide, follow }. With `details` false only the feed's
 * address and the show's permanent ID are kept, and the settings typed in
 * here stay as they are. `hide` turns on "Keep this site out of search".
 */
export const POST: RequestHandler = async (event) => {
	requireEditor(event);
	const body = (await event.request.json().catch(() => ({}))) as Record<string, unknown>;
	const show = checkShow(body.show);
	if (show.locked) error(403, 'This feed is locked by its owner, so it is not imported.');
	const feedUrl = publicUrl(body.feedUrl)?.toString() ?? null;
	// `follow`: the show stays at its host and this site is its website. It is then meant to be found, so it is not hidden.
	const follow = body.follow === true && feedUrl !== null;
	const result = await importShow(event, show, feedUrl, body.details !== false, body.hide === true && !follow);
	if (follow) {
		await saveShow(event, { follows: true });
		result.changed.push('set to follow the feed');
	}
	return json(result);
};
