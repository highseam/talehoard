import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getEpisode, getTeaser, stores, toPlayerEpisode } from '$lib/talehoard/load';
import { parseTime } from '$lib/talehoard/time';

export const load: PageServerLoad = async ({ locals, platform, params, parent, url }) => {
	const { show } = await parent();
	const st = stores(locals, platform);
	const episode = await getEpisode(st, params.slug);
	if (!episode) {
		// Announced, and not out: the same address holds its place until it is.
		const teaser = await getTeaser(st, params.slug);
		if (!teaser) error(404, 'Episode not found');
		return { episode: null, teaser, playable: null, startAt: null };
	}
	// ?t=125 or ?t=2:05 links to a moment, as the transcript's timestamps do.
	const requested = parseTime(url.searchParams.get('t'));
	const length = episode.audio?.duration ?? Infinity;
	const startAt = requested !== null && requested > 0 && requested < length ? Math.floor(requested) : null;

	return { episode, teaser: null, playable: toPlayerEpisode(episode, show), startAt };
};
