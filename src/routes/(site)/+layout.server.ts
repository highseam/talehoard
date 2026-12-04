import type { LayoutServerLoad } from './$types';
import { getShow, stores } from '$lib/talehoard/load';

export const load: LayoutServerLoad = async ({ locals, platform, url, setHeaders }) => {
	const show = await getShow(stores(locals, platform));
	// "Keep this site out of search": said in a header as well as in the page's own tag.
	if (show.hidden) setHeaders({ 'x-robots-tag': 'noindex, nofollow' });
	return { show, origin: url.origin };
};
