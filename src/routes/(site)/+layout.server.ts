import type { LayoutServerLoad } from './$types';
import { getShow, stores } from '$lib/talehoard/load';

export const load: LayoutServerLoad = async ({ locals, platform, url, setHeaders }) => {
	const show = await getShow(stores(locals, platform));
	// "Keep this site out of search": said in a header as well as in the page's own tag.
	if (show.hidden) setHeaders({ 'x-robots-tag': 'noindex, nofollow' });
	// Links, canonical tags and embed codes use the show's own address when it has one.
	return { show, origin: show.siteAddress ?? url.origin };
};
