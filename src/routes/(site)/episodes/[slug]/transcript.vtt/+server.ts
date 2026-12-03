import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getEpisode, stores } from '$lib/talehoard/load';
import { toVtt } from '$lib/talehoard/transcript';

/** GET /episodes/:slug/transcript.vtt — the transcript as WebVTT, linked from the feed. */
export const GET: RequestHandler = async ({ locals, platform, params }) => {
	const episode = await getEpisode(stores(locals, platform), params.slug);
	if (!episode || !episode.transcript.some((segment) => segment.start !== null)) error(404, 'No transcript');
	return new Response(toVtt(episode.transcript, episode.audio?.duration), {
		headers: {
			'content-type': 'text/vtt; charset=utf-8',
			'cache-control': 'public, max-age=300',
			'access-control-allow-origin': '*'
		}
	});
};
