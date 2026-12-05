import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireEditor } from '$lib/talehoard/editor';
import { saveShow } from '$lib/talehoard/import/move';
import { isFreeAddress, isLocalHost } from '$lib/talehoard/url';

/**
 * POST /admin/site-address — make the address this request arrived at the
 * show's own. It takes nothing from the body: the only address that can be
 * chosen this way is the one the person is already using the admin through,
 * which is the proof that it reaches this site.
 *
 * It also turns on "Tell apps the show has moved here", so a feed that was
 * already handed out at the old address names the new one as its home. The
 * old address answers with a redirect from now on.
 */
export const POST: RequestHandler = async (event) => {
	requireEditor(event);
	const { hostname, origin } = event.url;
	if (isLocalHost(hostname)) error(400, 'This is your own computer, not an address the public can reach.');
	if (isFreeAddress(hostname)) error(400, 'This is the free address every site gets. Add a domain of your own in Cloudflare first, then open the admin there.');
	await saveShow(event, { siteAddress: origin, moved: true });
	return json({ siteAddress: origin });
};
