import type { RequestHandler } from './$types';
import { buildFeed } from '$lib/talehoard/feed';
import { getShow, listEpisodes, stores } from '$lib/talehoard/load';

/** GET /feed.xml — the podcast RSS feed. Submit this URL to Apple Podcasts, Spotify and the rest. */
export const GET: RequestHandler = async ({ locals, platform, url }) => {
	const st = stores(locals, platform);
	const [show, list] = await Promise.all([getShow(st), listEpisodes(st, { limit: 500 })]);
	const xml = buildFeed({
		show,
		episodes: list.episodes,
		siteUrl: url.origin,
		feedUrl: `${url.origin}/feed.xml`
	});
	return new Response(xml, {
		headers: {
			'content-type': 'application/rss+xml; charset=utf-8',
			'cache-control': 'public, max-age=300'
		}
	});
};
