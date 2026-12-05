import { error, json } from '@sveltejs/kit';
import { siteOrigin } from '$lib/talehoard/url';
import type { RequestHandler } from './$types';
import { requireEditor } from '$lib/talehoard/editor';
import { checkRedirect } from '$lib/talehoard/import/move';

/**
 * POST /admin/import/move/check — ask the old feed address where it sends
 * people now. Changes nothing; it only reports whether the redirect set at
 * the old host has taken effect.
 */
export const POST: RequestHandler = async (event) => {
	const user = requireEditor(event);
	const show = await event.locals.cms.findGlobal({ user }, 'show', { depth: 0 });
	if (typeof show.importedFrom !== 'string' || !show.importedFrom) error(400, 'This show was not imported from a feed.');
	return json(await checkRedirect(show.importedFrom, `${siteOrigin(show.siteAddress) ?? event.url.origin}/feed.xml`));
};
