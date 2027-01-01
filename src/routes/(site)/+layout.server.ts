import type { LayoutServerLoad } from './$types';
import { getShow, stores } from '$lib/talehoard/load';
import { getMenu } from '$lib/talehoard/pages';

export const load: LayoutServerLoad = async ({ locals, platform, url, setHeaders }) => {
	const st = stores(locals, platform);
	const [show, menu] = await Promise.all([getShow(st), getMenu(st)]);
	// "Keep this site out of search": said in a header as well as in the page's own tag.
	if (show.hidden) setHeaders({ 'x-robots-tag': 'noindex, nofollow' });
	// Links, canonical tags and embed codes use the show's own address when it has one.
	return { show, menu, origin: show.siteAddress ?? url.origin };
};
