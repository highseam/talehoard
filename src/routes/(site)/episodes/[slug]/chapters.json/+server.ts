import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getEpisode, stores } from '$lib/talehoard/load';

/** GET /episodes/:slug/chapters.json — Podcasting 2.0 JSON chapters, linked from the feed. */
export const GET: RequestHandler = async ({ locals, platform, params }) => {
	const episode = await getEpisode(stores(locals, platform), params.slug);
	if (!episode || !episode.chapters.length) error(404, 'No chapters');
	return json(
		{
			version: '1.2.0',
			title: episode.title,
			chapters: episode.chapters.map((chapter) => ({
				startTime: chapter.start,
				title: chapter.title,
				...(chapter.url ? { url: chapter.url } : {})
			}))
		},
		{
			headers: {
				'content-type': 'application/json+chapters',
				'cache-control': 'public, max-age=300',
				'access-control-allow-origin': '*'
			}
		}
	);
};
