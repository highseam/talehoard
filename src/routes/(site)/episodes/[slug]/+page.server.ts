import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getEpisode, stores, toPlayerEpisode } from '$lib/talehoard/load';
import { parseTime } from '$lib/talehoard/time';

export const load: PageServerLoad = async ({ locals, platform, params, parent, url }) => {
	const { show } = await parent();
	const episode = await getEpisode(stores(locals, platform), params.slug);
	if (!episode) error(404, 'Episode not found');
	// ?t=125 or ?t=2:05 links to a moment, as the transcript's timestamps do.
	const requested = parseTime(url.searchParams.get('t'));
	const length = episode.audio?.duration ?? Infinity;
	const startAt = requested !== null && requested > 0 && requested < length ? Math.floor(requested) : null;

	return { episode, playable: toPlayerEpisode(episode, show), startAt };
};
