import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getEpisode, getShow, stores } from '$lib/talehoard/load';
import { absolute } from '$lib/talehoard/url';

/** GET /episodes/:slug/chapters.json — Podcasting 2.0 JSON chapters, linked from the feed. */
export const GET: RequestHandler = async ({ locals, platform, params, url }) => {
	const st = stores(locals, platform);
	const episode = await getEpisode(st, params.slug);
	if (!episode || !episode.chapters.length) error(404, 'No chapters');
	const origin = (await getShow(st)).siteAddress ?? url.origin;
	return json(
		{
			version: '1.2.0',
			title: episode.title,
			chapters: episode.chapters.map((chapter) => ({
				startTime: chapter.start,
				// A change of picture within a chapter: apps leave it out of their list of chapters.
				...(chapter.title ? { title: chapter.title } : { toc: false }),
				...(chapter.url ? { url: chapter.url } : {}),
				...(chapter.image ? { img: absolute(origin, chapter.image.url) } : {})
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
