import type { RequestHandler } from './$types';
import { buildFeed } from '$lib/talehoard/feed';
import { getShow, listFeedEpisodes, stores } from '$lib/talehoard/load';

/** GET /feed.xml — the podcast RSS feed. Submit this URL to Apple Podcasts, Spotify and the rest. */
export const GET: RequestHandler = async ({ locals, platform, url }) => {
	const st = stores(locals, platform);
	// All of them: a podcast app only knows the episodes the feed lists.
	const [show, episodes] = await Promise.all([getShow(st), listFeedEpisodes(st)]);
	const xml = buildFeed({
		show,
		episodes,
		siteUrl: show.siteAddress ?? url.origin,
		feedUrl: `${show.siteAddress ?? url.origin}/feed.xml`
	});
	return new Response(xml, {
		headers: {
			'content-type': 'application/rss+xml; charset=utf-8',
			'cache-control': 'public, max-age=300',
			...(show.hidden ? { 'x-robots-tag': 'noindex' } : {})
		}
	});
};
