import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getEpisode, stores, toPlayerEpisode } from '$lib/talehoard/load';

export const load: PageServerLoad = async ({ locals, platform, params, parent }) => {
	const { show } = await parent();
	const episode = await getEpisode(stores(locals, platform), params.slug);
	if (!episode) error(404, 'Episode not found');
	return { episode, playable: toPlayerEpisode(episode, show) };
};
