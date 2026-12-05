import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireEditor } from '$lib/talehoard/editor';
import { FeedError, readFeed } from '$lib/talehoard/import/rss';
import { existingGuids, FetchProblem, findFeed, FindProblem, MAX_FEED_BYTES } from '$lib/talehoard/import/server';

/**
 * POST /admin/import/read — read a podcast feed and say what is in it.
 *
 * Body: JSON { url } with whatever the person has for their show, or the
 * feed's XML itself (any non-JSON content type) for a file saved from the
 * old host. `url` may be the feed's address, the show's Apple Podcasts link,
 * its website (which names its feed), or just its name. A name, or a page
 * that offers several feeds, is answered with { candidates } to choose from
 * and nothing else; the page asks again with the one chosen.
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
	/** How the feed was found, when it was not given outright. */
	let via: 'apple' | 'page' | null = null;
	if ((request.headers.get('content-type') ?? '').includes('application/json')) {
		const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
		try {
			const found = await findFeed(body.url);
			if ('candidates' in found) return json(found);
			xml = found.xml;
			feedUrl = found.url;
			via = found.via;
		} catch (err) {
			if (err instanceof FindProblem) error(err.status, err.message);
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
		return json({ locked: true, feedUrl, via, show: feed.show, episodes: [], count: feed.episodes.length, skipped: feed.skipped, existing: [] });
	}
	const existing = await existingGuids(event, feed.episodes.map((episode) => episode.guid));
	return json({
		locked: false,
		feedUrl,
		via,
		show: feed.show,
		episodes: feed.episodes,
		count: feed.episodes.length,
		skipped: feed.skipped,
		existing: [...existing]
	});
};
