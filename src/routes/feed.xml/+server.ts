import type { RequestHandler } from './$types';
import { buildFeed } from '$lib/talehoard/feed';
import { getShow, listFeedEpisodes, publicStores, untilNextRelease } from '$lib/talehoard/load';

/** GET /feed.xml — the podcast RSS feed. Submit this URL to Apple Podcasts, Spotify and the rest. */
export const GET: RequestHandler = async ({ locals, platform, url }) => {
	// Always as the public has it, even for somebody previewing: an app that read a preview would announce it.
	const st = publicStores(locals, platform);
	const show = await getShow(st);
	// A site that follows a show at its host has no feed of its own to offer: the show's feed is the
	// host's, and a second one here would split its listeners. Anyone who asks is sent there. A
	// temporary redirect, because the day the show moves here this address becomes its real feed.
	if (show.follows) {
		return new Response(null, { status: 302, headers: { location: show.feedHref, 'cache-control': 'public, max-age=300' } });
	}
	// All of them: a podcast app only knows the episodes the feed lists.
	const [episodes, wait] = await Promise.all([listFeedEpisodes(st), untilNextRelease(st)]);
	const xml = buildFeed({
		show,
		episodes,
		siteUrl: show.siteAddress ?? url.origin,
		feedUrl: `${show.siteAddress ?? url.origin}/feed.xml`
	});
	return new Response(xml, {
		headers: {
			'content-type': 'application/rss+xml; charset=utf-8',
			// Kept for five minutes, or until the next episode is due if that is sooner: it is in the feed on time.
			'cache-control': `public, max-age=${Math.max(1, Math.min(300, Math.ceil(wait / 1000)))}`,
			...(show.hidden ? { 'x-robots-tag': 'noindex' } : {})
		}
	});
};
