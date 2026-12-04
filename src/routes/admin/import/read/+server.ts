import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireEditor } from '$lib/talehoard/editor';
import { FeedError, readFeed } from '$lib/talehoard/import/rss';
import { existingGuids, FetchProblem, fetchFeed, MAX_FEED_BYTES, publicUrl } from '$lib/talehoard/import/server';

/**
 * POST /admin/import/read — read a podcast feed and say what is in it.
 *
 * Body: JSON { url } to fetch a feed by address, or the feed's XML itself
 * (any non-JSON content type) for a file saved from the old host.
 *
 * Nothing is saved. The answer is the parsed feed; the import page then
 * sends episodes back a few at a time to /admin/import/episodes.
 *
 * A feed marked <podcast:locked>yes</podcast:locked> is not imported: its
 * owner has asked other platforms not to. The answer says so and carries no
 * episodes.
 */
export const POST: RequestHandler = async (event) => {
	requireEditor(event);
	const { request } = event;

	let xml: string;
	let feedUrl: string | null = null;
	if ((request.headers.get('content-type') ?? '').includes('application/json')) {
		const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
		const address = publicUrl(body.url);
		if (!address) error(400, 'Give the feed’s full address, starting with https://');
		try {
			const fetched = await fetchFeed(address);
			xml = fetched.xml;
			feedUrl = fetched.url;
		} catch (err) {
			if (err instanceof FetchProblem) error(502, `${err.message} If the address is right, save the feed as a file and choose that instead.`);
			throw err;
		}
	} else {
		if (Number(request.headers.get('content-length')) > MAX_FEED_BYTES) error(413, 'That file is too big to be a podcast feed.');
		xml = await request.text();
		if (xml.length > MAX_FEED_BYTES) error(413, 'That file is too big to be a podcast feed.');
	}

	let feed;
	try {
		feed = readFeed(xml);
	} catch (err) {
		if (err instanceof FeedError) error(422, err.message);
		throw err;
	}
	// The feed's own word for where it lives beats the address typed, which may be a redirect or a file.
	feedUrl = feed.show.feedUrl ?? feedUrl;

	if (feed.show.locked) {
		return json({ locked: true, feedUrl, show: feed.show, episodes: [], count: feed.episodes.length, skipped: feed.skipped, existing: [] });
	}
	const existing = await existingGuids(event, feed.episodes.map((episode) => episode.guid));
	return json({
		locked: false,
		feedUrl,
		show: feed.show,
		episodes: feed.episodes,
		count: feed.episodes.length,
		skipped: feed.skipped,
		existing: [...existing]
	});
};
