import type { LayoutServerLoad } from './$types';
import { getShow, stores } from '$lib/talehoard/load';
import { releaseText } from '$lib/talehoard/time';
import { getMenu } from '$lib/talehoard/pages';

export const load: LayoutServerLoad = async ({ locals, platform, url, setHeaders }) => {
	const st = stores(locals, platform);
	const [show, menu] = await Promise.all([getShow(st), getMenu(st)]);
	// "Keep this site out of search": said in a header as well as in the page's own tag.
	if (show.hidden) setHeaders({ 'x-robots-tag': 'noindex, nofollow' });
	// Links, canonical tags and embed codes use the show's own address when it has one.
	const at = locals.preview?.at;
	return {
		show,
		menu,
		origin: show.siteAddress ?? url.origin,
		/** What is being previewed, in words, or null for everybody else. */
		preview: locals.preview ? (typeof at === 'number' ? releaseText(new Date(at).toISOString(), show.language, show.timeZone) : 'everything, drafts included') : null
	};
};
