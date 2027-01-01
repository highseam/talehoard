import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { stores } from '$lib/talehoard/load';
import { getPage, pageRefs } from '$lib/talehoard/pages';

/** A page the show has written: /about and the like. The site's own addresses are matched before this one. */
export const load: PageServerLoad = async ({ locals, platform, params }) => {
	const st = stores(locals, platform);
	const page = await getPage(st, params.slug);
	if (!page) error(404, 'Page not found');
	return { page, refs: await pageRefs(st, page.body) };
};
