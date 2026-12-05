import { describe, expect, it } from 'vitest';
import { candidatesFromApple, feedLinks, lead, looksLikeFeed } from './find';
import { findFeed, FindProblem } from './server';

const FEED = '<?xml version="1.0"?><rss version="2.0"><channel><title>Odys Podcast</title></channel></rss>';
// What Apple's directory answered for this show's id on 5 December 2026, trimmed to the fields read.
const APPLE = JSON.stringify({
	resultCount: 1,
	results: [
		{
			kind: 'podcast',
			collectionId: 1865971253,
			artistName: 'Odys Global',
			collectionName: 'Odys Podcast: The High Stakes Growth Show',
			feedUrl: 'https://feed.podbean.com/odyspodcast/feed.xml',
			artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/a/100x100bb.jpg'
		}
	]
});

describe('lead', () => {
	it('knows an Apple Podcasts link by the id in it', () => {
		expect(lead('https://podcasts.apple.com/us/podcast/odys-podcast-the-high-stakes-growth-show/id1865971253')).toEqual({ kind: 'apple', id: '1865971253' });
		expect(lead('podcasts.apple.com/au/podcast/id1865971253?i=1000')).toEqual({ kind: 'apple', id: '1865971253' });
		expect(lead('https://itunes.apple.com/lookup?id=1865971253')).toEqual({ kind: 'apple', id: '1865971253' });
	});

	it('knows a Spotify link, which leads nowhere', () => {
		expect(lead('https://open.spotify.com/show/4rOoJ6Egrf8K2IrywzwOMk')).toEqual({ kind: 'spotify' });
	});

	it('takes any other address as it is, with or without https://', () => {
		expect(lead('https://feed.podbean.com/odyspodcast/feed.xml')).toEqual({ kind: 'url', url: 'https://feed.podbean.com/odyspodcast/feed.xml' });
		expect(lead('odyspodcast.podbean.com')).toEqual({ kind: 'url', url: 'https://odyspodcast.podbean.com/' });
	});

	it('takes anything else as the show\'s name', () => {
		expect(lead('  Odys Podcast ')).toEqual({ kind: 'name', term: 'Odys Podcast' });
		expect(lead('Serial')).toEqual({ kind: 'name', term: 'Serial' });
		expect(lead('The High Stakes Growth Show: iGaming, SEO & crypto')).toEqual({ kind: 'name', term: 'The High Stakes Growth Show: iGaming, SEO & crypto' });
		expect(lead('')).toBeNull();
		expect(lead('x')).toBeNull();
		expect(lead(undefined)).toBeNull();
	});
});

describe('reading what comes back', () => {
	it('tells a feed from a web page', () => {
		expect(looksLikeFeed(FEED)).toBe(true);
		expect(looksLikeFeed('\ufeff<?xml version="1.0"?>\n<feed xmlns="http://www.w3.org/2005/Atom">')).toBe(true);
		expect(looksLikeFeed('<!doctype html><html><head><title>A show</title></head></html>')).toBe(false);
	});

	it('finds the feeds a page names, RSS first, comments left out, addresses made whole', () => {
		const html = `<html><head>
			<link rel="stylesheet" href="/a.css">
			<link rel="alternate" type="application/atom+xml" title="Atom" href="/atom.xml">
			<link href='/feed.xml?a=1&amp;b=2' type='application/rss+xml' rel='alternate' title='The Show &amp; Friends'>
			<link rel="alternate" type="application/rss+xml" title="Comments Feed" href="/comments/feed/">
			<link rel="alternate" type="application/rss+xml" href="/feed.xml?a=1&amp;b=2">
			<link rel="alternate" hreflang="de" href="/de/">
		</head></html>`;
		expect(feedLinks(html, 'https://show.example.com/about')).toEqual([
			{ url: 'https://show.example.com/feed.xml?a=1&b=2', title: 'The Show & Friends' },
			{ url: 'https://show.example.com/atom.xml', title: 'Atom' }
		]);
		expect(feedLinks('<p>No head at all</p>', 'https://show.example.com/')).toEqual([]);
	});

	it('reads the shows in an answer from Apple, skipping any without a feed', () => {
		expect(candidatesFromApple(JSON.parse(APPLE))).toEqual([
			{
				title: 'Odys Podcast: The High Stakes Growth Show',
				author: 'Odys Global',
				artwork: 'https://is1-ssl.mzstatic.com/image/thumb/a/100x100bb.jpg',
				feedUrl: 'https://feed.podbean.com/odyspodcast/feed.xml'
			}
		]);
		expect(candidatesFromApple({ results: [{ collectionName: 'An exclusive', artistName: 'Apple' }] })).toEqual([]);
		expect(candidatesFromApple(null)).toEqual([]);
	});
});

describe('findFeed', () => {
	/** A stand-in for the network: each address answers with a fixed body. */
	function net(pages: Record<string, string>) {
		const asked: string[] = [];
		const doFetch = (async (input: RequestInfo | URL) => {
			const url = String(input);
			asked.push(url);
			const body = pages[url];
			return body === undefined ? new Response('gone', { status: 404 }) : new Response(body, { status: 200 });
		}) as typeof fetch;
		return { doFetch, asked };
	}
	const lookup = 'https://itunes.apple.com/lookup?id=1865971253&entity=podcast';
	const feedUrl = 'https://feed.podbean.com/odyspodcast/feed.xml';

	it('goes from an Apple Podcasts link to the feed', async () => {
		const { doFetch, asked } = net({ [lookup]: APPLE, [feedUrl]: FEED });
		const found = await findFeed('https://podcasts.apple.com/us/podcast/odys-podcast-the-high-stakes-growth-show/id1865971253', doFetch);
		expect(found).toEqual({ xml: FEED, url: feedUrl, via: 'apple' });
		expect(asked).toEqual([lookup, feedUrl]);
	});

	it('reads a feed address directly, and says nothing of how it was found', async () => {
		const { doFetch } = net({ [feedUrl]: FEED });
		expect(await findFeed(feedUrl, doFetch)).toEqual({ xml: FEED, url: feedUrl, via: null });
	});

	it('follows a show\'s website to the feed it names', async () => {
		const site = 'https://odyspodcast.podbean.com/';
		const { doFetch } = net({ [site]: `<html><head><link rel="alternate" type="application/rss+xml" href="${feedUrl}"></head></html>`, [feedUrl]: FEED });
		expect(await findFeed('odyspodcast.podbean.com', doFetch)).toEqual({ xml: FEED, url: feedUrl, via: 'page' });
	});

	it('offers a choice when a name is typed, or a page names several feeds', async () => {
		const search = 'https://itunes.apple.com/search?media=podcast&entity=podcast&limit=8&term=Odys%20Podcast';
		const byName = await findFeed('Odys Podcast', net({ [search]: APPLE }).doFetch);
		expect(byName).toMatchObject({ from: 'apple', candidates: [{ title: 'Odys Podcast: The High Stakes Growth Show', feedUrl }] });

		const site = 'https://network.example.com/';
		const page = '<link rel="alternate" type="application/rss+xml" title="Show one" href="/one.xml"><link rel="alternate" type="application/rss+xml" title="Show two" href="/two.xml">';
		expect(await findFeed(site, net({ [site]: page }).doFetch)).toEqual({
			from: 'page',
			candidates: [
				{ title: 'Show one', author: null, artwork: null, feedUrl: 'https://network.example.com/one.xml' },
				{ title: 'Show two', author: null, artwork: null, feedUrl: 'https://network.example.com/two.xml' }
			]
		});
	});

	it('says plainly when there is no way through', async () => {
		const problem = async (typed: unknown, pages: Record<string, string> = {}) => {
			try {
				await findFeed(typed, net(pages).doFetch);
				return null;
			} catch (err) {
				return err instanceof FindProblem ? [err.status, err.message] : ['other', String(err)];
			}
		};
		expect((await problem('https://open.spotify.com/show/abc'))?.[1]).toContain('Spotify does not say');
		expect((await problem(''))?.[0]).toBe(400);
		expect((await problem('https://show.example.com/', { 'https://show.example.com/': '<html><head></head></html>' }))?.[1]).toContain('does not point to one');
		const search = 'https://itunes.apple.com/search?media=podcast&entity=podcast&limit=8&term=Nobody%20at%20all';
		expect((await problem('Nobody at all', { [search]: '{"resultCount":0,"results":[]}' }))?.[0]).toBe(404);
		expect((await problem('https://podcasts.apple.com/us/podcast/x/id1865971253', { [lookup]: '{"resultCount":0,"results":[]}' }))?.[1]).toContain('without a feed address');
		// Apple turning the server away (it does: 403 to a Worker) is said plainly, with what to try.
		expect(await problem('https://podcasts.apple.com/us/podcast/x/id1865971253')).toEqual([502, 'Apple’s directory would not answer this site. Paste the show’s website or its feed address instead.']);
		// A page that names a feed on a private address is not followed there.
		expect((await problem('https://show.example.com/', { 'https://show.example.com/': '<link rel="alternate" type="application/rss+xml" href="http://127.0.0.1/feed">' }))?.[1]).toContain('does not point to one');
	});
});
