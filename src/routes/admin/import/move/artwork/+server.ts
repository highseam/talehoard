import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireEditor } from '$lib/talehoard/editor';
import { copyImage, refId, saveShow } from '$lib/talehoard/import/move';

/** POST /admin/import/move/artwork — copy show artwork that is still at another host into this site's media. */
export const POST: RequestHandler = async (event) => {
	const user = requireEditor(event);
	const show = await event.locals.cms.findGlobal({ user }, 'show', { depth: 0 });
	if (refId(show.artwork) || typeof show.artworkUrl !== 'string' || !show.artworkUrl) return json({ copied: false, needed: false });
	const title = typeof show.title === 'string' ? show.title : 'show';
	const id = await copyImage(event, show.artworkUrl, `${title}-artwork`, `${title} cover art`);
	if (id) await saveShow(event, { artwork: id });
	return json({ copied: Boolean(id), needed: true });
};
