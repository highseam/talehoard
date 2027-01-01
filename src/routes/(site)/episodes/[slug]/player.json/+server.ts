import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getEpisode, nearbyEpisodes, stores } from '$lib/talehoard/load';
import type { PlayerDetails } from '$lib/talehoard/types';

/** GET /episodes/:slug/player.json: what the player shows beyond the title. Asked for when an episode starts. */
export const GET: RequestHandler = async ({ locals, platform, params }) => {
	const st = stores(locals, platform);
	const [episode, nearby] = await Promise.all([getEpisode(st, params.slug), nearbyEpisodes(st, params.slug)]);
	if (!episode) error(404, 'Episode not found');
	const details: PlayerDetails = {
		chapters: episode.chapters,
		lines: episode.transcript.filter((line) => line.start !== null),
		nearby
	};
	return json(details, { headers: { 'cache-control': 'public, max-age=120' } });
};
