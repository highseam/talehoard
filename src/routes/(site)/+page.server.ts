import type { PageServerLoad } from './$types';
import { listEpisodes, stores, toPlayerEpisode } from '$lib/talehoard/load';

export const load: PageServerLoad = async ({ locals, platform, parent }) => {
	const { show } = await parent();
	const list = await listEpisodes(stores(locals, platform), { limit: 50 });
	return {
		// List mode already leaves transcripts and notes out.
		episodes: list.episodes.map((episode) => ({ episode, playable: toPlayerEpisode(episode, show) }))
	};
};
