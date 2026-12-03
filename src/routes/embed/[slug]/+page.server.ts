import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getEpisode, getShow, stores } from '$lib/talehoard/load';

export const load: PageServerLoad = async ({ locals, platform, params, url }) => {
	const st = stores(locals, platform);
	const [show, episode] = await Promise.all([getShow(st), getEpisode(st, params.slug)]);
	if (!episode?.audio) error(404, 'Episode not found');
	return {
		origin: url.origin,
		showTitle: show.title,
		theme: show.theme,
		scheme: show.scheme,
		accent: show.accent,
		coverUrl: episode.coverUrl ?? show.artworkUrl,
		episode: { slug: episode.slug, title: episode.title, audio: episode.audio }
	};
};
