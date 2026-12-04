import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { listEpisodes, stores, toPlayerEpisode } from '$lib/talehoard/load';

/** Episodes on a page of the archive. The first page is the home page. */
const PER_PAGE = 50;

export const load: PageServerLoad = async ({ locals, platform, parent, url }) => {
	const { show } = await parent();
	const asked = url.searchParams.get('page');
	const page = asked === null ? 1 : /^\d{1,5}$/.test(asked) ? Number(asked) : 0;
	if (page < 1) error(404, 'Page not found');
	const list = await listEpisodes(stores(locals, platform), { limit: PER_PAGE, page });
	// Past the end of a show's archive there is nothing; a bare home page is still a page.
	if (page > 1 && !list.episodes.length) error(404, 'Page not found');
	return {
		// List mode already leaves transcripts and notes out.
		episodes: list.episodes.map((episode) => ({ episode, playable: toPlayerEpisode(episode, show) })),
		page,
		pages: Math.max(1, Math.ceil(list.totalDocs / PER_PAGE)),
		hasNextPage: list.hasNextPage
	};
};
