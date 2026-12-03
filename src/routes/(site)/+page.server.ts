import type { PageServerLoad } from './$types';
import { listEpisodes, stores, toPlayerEpisode } from '$lib/talehoard/load';

export const load: PageServerLoad = async ({ locals, platform, parent }) => {
	const { show } = await parent();
	const list = await listEpisodes(stores(locals, platform), { limit: 50 });
	return {
		episodes: list.episodes.map((episode) => ({
			// Transcripts and notes are for the episode page; keep the list light.
			episode: { ...episode, transcript: [], notes: null },
			playable: toPlayerEpisode(episode, show)
		}))
	};
};
