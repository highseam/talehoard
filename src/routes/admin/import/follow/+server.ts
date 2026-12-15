import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireEditor } from '$lib/talehoard/editor';
import { publicUrl, saveShow } from '$lib/talehoard/import/server';

/**
 * POST /admin/import/follow — start or stop following the feed this show
 * was imported from. Body: { on }.
 *
 * Following is for a show that stays at its host. It needs a feed to
 * follow, so it can only be turned on for a show imported from an address.
 */
export const POST: RequestHandler = async (event) => {
	const user = requireEditor(event);
	const body = (await event.request.json().catch(() => ({}))) as Record<string, unknown>;
	const on = body.on === true;
	if (on) {
		const show = await event.locals.cms.findGlobal({ user }, 'show', { depth: 0 });
		if (!publicUrl(show.importedFrom)) error(400, 'This show was not imported from a feed address, so there is no feed to follow.');
	}
	await saveShow(event, { follows: on });
	return json({ follows: on });
};
