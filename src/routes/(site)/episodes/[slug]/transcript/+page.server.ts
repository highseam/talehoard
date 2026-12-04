import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getEpisode, stores, toPlayerEpisode } from '$lib/talehoard/load';

/** An episode's transcript on a page of its own. */
export const load: PageServerLoad = async ({ locals, platform, params, parent }) => {
	const { show } = await parent();
	const episode = await getEpisode(stores(locals, platform), params.slug);
	if (!episode || !episode.transcript.length) error(404, 'Transcript not found');
	return { episode, playable: toPlayerEpisode(episode, show) };
};
