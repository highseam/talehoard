import { describe, expect, it } from 'vitest';
import { audioTypeFor, feedDuration, FeedError, readFeed } from './rss';

/** A feed in the shape hosts really send: namespaces, CDATA notes, stats prefixes on the audio. */
const FEED = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:atom="http://www.w3.org/2005/Atom"
	xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:podcast="https://podcastindex.org/namespace/1.0"
	xmlns:psc="http://podlove.org/simple-chapters">
<channel>
	<atom:link href="https://feeds.oldhost.example/42.rss" rel="self" type="application/rss+xml"/>
	<atom:link href="https://pubsubhubbub.example/" rel="hub"/>
	<title>Kettle &amp; Clock</title>
	<link>https://kettleandclock.example</link>
	<language>en-au</language>
	<copyright>© 2026 Kettle and Clock</copyright>
	<podcast:locked owner="hello@kettleandclock.example">no</podcast:locked>
	<podcast:guid>9b024349-ccf0-5f69-a609-6b82873eab3c</podcast:guid>
	<podcast:funding url="https://www.patreon.com/kettleandclock">Join the tea fund</podcast:funding>
	<podcast:funding url="not a url">Broken</podcast:funding>
	<itunes:author>Maya Okafor</itunes:author>
	<itunes:explicit>false</itunes:explicit>
	<description><![CDATA[<p>A show about <b>tea</b> &amp; time.</p>]]></description>
	<itunes:owner><itunes:name>Maya</itunes:name><itunes:email>hello@kettleandclock.example</itunes:email></itunes:owner>
	<itunes:image href="https://img.oldhost.example/show.jpg"/>
	<itunes:category text="Society &amp; Culture"><itunes:category text="Documentary"/></itunes:category>
	<itunes:category text="Arts"/>
	<item>
		<title>Older: the first pot</title>
		<guid isPermaLink="false">Oldhost-1001</guid>
		<pubDate>Fri, 06 Nov 2026 13:00:00 +0000</pubDate>
		<enclosure url="https://op3.dev/e/https://media.oldhost.example/42/1001.mp3" length="17069613" type="audio/mpeg"/>
		<itunes:duration>23:38</itunes:duration>
		<itunes:episode>1</itunes:episode>
		<itunes:season>2</itunes:season>
		<itunes:episodeType>trailer</itunes:episodeType>
		<itunes:explicit>yes</itunes:explicit>
		<itunes:keywords>tea, clocks , ,time</itunes:keywords>
		<itunes:subtitle>How the first pot went.</itunes:subtitle>
		<itunes:summary>Plain summary.</itunes:summary>
		<description><![CDATA[<p>Described.</p>]]></description>
		<content:encoded><![CDATA[<p>Full notes.</p>]]></content:encoded>
		<itunes:image href="https://img.oldhost.example/1001.jpg"/>
		<link>https://kettleandclock.example/1</link>
		<podcast:transcript url="https://media.oldhost.example/42/1001/transcript" type="text/html"/>
		<podcast:transcript url="https://media.oldhost.example/42/1001/transcript.vtt" type="text/vtt"/>
		<podcast:chapters url="https://media.oldhost.example/42/1001/chapters.json" type="application/json+chapters"/>
		<psc:chapters version="1.2">
			<psc:chapter start="2:26" title="The kettle"/>
			<psc:chapter start="0:00" title="Cold open" href="https://kettleandclock.example/open"/>
			<psc:chapter start="soon" title="Dropped"/>
		</psc:chapters>
		<podcast:person role="Host" href="https://example.com/maya" img="https://example.com/maya.jpg">Maya Okafor</podcast:person>
		<podcast:person role="guest">Alex  Reyes</podcast:person>
		<podcast:person>Sam Default</podcast:person>
	</item>
	<item>
		<title>Newer: no extras</title>
		<pubDate>Fri, 13 Nov 2026 13:00:00 GMT</pubDate>
		<enclosure url="https://media.oldhost.example/42/1002.m4a?updated=5" length="0"/>
		<itunes:duration>3723</itunes:duration>
		<description>Just words.</description>
	</item>
	<item>
		<title>A blog post, not an episode</title>
		<guid>post-1</guid>
		<description>No audio here.</description>
	</item>
	<item>
		<title>Listed twice</title>
		<guid isPermaLink="false">Oldhost-1001</guid>
		<enclosure url="https://media.oldhost.example/42/1001-again.mp3" length="1" type="audio/mpeg"/>
	</item>
</channel>
</rss>`;

describe('readFeed', () => {
	const feed = readFeed(FEED);

	it('reads what the show says about itself', () => {
		expect(feed.show).toEqual({
			title: 'Kettle & Clock',
			description: '<p>A show about <b>tea</b> &amp; time.</p>',
			author: 'Maya Okafor',
			ownerName: 'Maya',
			ownerEmail: 'hello@kettleandclock.example',
			language: 'en-au',
			copyright: '© 2026 Kettle and Clock',
			explicit: false,
			category: 'Society & Culture',
			subcategory: 'Documentary',
			artworkUrl: 'https://img.oldhost.example/show.jpg',
			link: 'https://kettleandclock.example/',
			feedUrl: 'https://feeds.oldhost.example/42.rss',
			newFeedUrl: null,
			podcastGuid: '9b024349-ccf0-5f69-a609-6b82873eab3c',
			locked: false,
			funding: [{ url: 'https://www.patreon.com/kettleandclock', label: 'Join the tea fund' }]
		});
	});

	it('lists episodes newest first, leaving out items without audio and repeats', () => {
		expect(feed.episodes.map((e) => e.title)).toEqual(['Newer: no extras', 'Older: the first pot']);
		expect(feed.skipped).toBe(2);
	});

	it('keeps the GUID, date and audio address exactly as the feed has them', () => {
		const older = feed.episodes[1];
		expect(older.guid).toBe('Oldhost-1001');
		expect(older.publishedAt).toBe('2026-11-06T13:00:00.000Z');
		expect(older.audioUrl).toBe('https://op3.dev/e/https://media.oldhost.example/42/1001.mp3');
		expect(older.audioBytes).toBe(17069613);
		expect(older.audioType).toBe('audio/mpeg');
	});

	it('reads the iTunes and Podcasting 2.0 details of an episode', () => {
		const older = feed.episodes[1];
		expect(older).toMatchObject({
			duration: 1418,
			number: 1,
			season: 2,
			episodeType: 'trailer',
			explicit: true,
			imageUrl: 'https://img.oldhost.example/1001.jpg',
			link: 'https://kettleandclock.example/1',
			notes: '<p>Full notes.</p>',
			subtitle: 'How the first pot went.',
			keywords: ['tea', 'clocks', 'time'],
			chaptersUrl: 'https://media.oldhost.example/42/1001/chapters.json'
		});
		expect(older.chapters).toEqual([
			{ start: 0, title: 'Cold open', url: 'https://kettleandclock.example/open' },
			{ start: 146, title: 'The kettle', url: null }
		]);
		expect(older.transcripts).toEqual([
			{ url: 'https://media.oldhost.example/42/1001/transcript', type: 'text/html' },
			{ url: 'https://media.oldhost.example/42/1001/transcript.vtt', type: 'text/vtt' }
		]);
		expect(older.people).toEqual([
			{ name: 'Maya Okafor', role: 'host' },
			{ name: 'Alex Reyes', role: 'guest' },
			{ name: 'Sam Default', role: 'host' }
		]);
	});

	it('copes with an item that states almost nothing', () => {
		const newer = feed.episodes[0];
		expect(newer).toMatchObject({
			// No guid: the audio address stands in, as RSS readers do.
			guid: 'https://media.oldhost.example/42/1002.m4a?updated=5',
			audioBytes: 0,
			audioType: 'audio/mp4',
			duration: 3723,
			number: null,
			season: null,
			episodeType: 'full',
			explicit: false,
			imageUrl: null,
			notes: 'Just words.',
			subtitle: null,
			keywords: [],
			chapters: [],
			chaptersUrl: null,
			transcripts: [],
			people: []
		});
	});

	it('sees a lock', () => {
		expect(readFeed(FEED.replace('>no</podcast:locked>', '>yes</podcast:locked>')).show.locked).toBe(true);
		expect(readFeed(FEED.replace('>no</podcast:locked>', '> Yes </podcast:locked>')).show.locked).toBe(true);
	});

	it('reads the plain RSS image when there is no iTunes one, and a moved feed', () => {
		const plain = readFeed(`<rss><channel><title>T</title>
			<image><url>https://img.example.com/a.png</url></image>
			<itunes:new-feed-url>https://new.example.com/feed.xml</itunes:new-feed-url>
			</channel></rss>`);
		expect(plain.show.artworkUrl).toBe('https://img.example.com/a.png');
		expect(plain.show.newFeedUrl).toBe('https://new.example.com/feed.xml');
		expect(plain.episodes).toEqual([]);
	});

	it('says what is wrong when the text is not a podcast feed', () => {
		expect(() => readFeed('')).toThrow(FeedError);
		expect(() => readFeed('<!doctype html><html><body>Sign in</body></html>')).toThrow(/web page/);
		expect(() => readFeed('<feed xmlns="http://www.w3.org/2005/Atom"></feed>')).toThrow(/Atom/);
		expect(() => readFeed('<rss></rss>')).toThrow(/not a podcast RSS feed/);
	});
});

describe('feedDuration', () => {
	it('reads seconds and clock times', () => {
		expect(feedDuration('3723')).toBe(3723);
		expect(feedDuration('1:02:03')).toBe(3723);
		expect(feedDuration('62:03')).toBe(3723);
		expect(feedDuration(' 23:38 ')).toBe(1418);
	});

	it('answers null for nothing useful', () => {
		expect(feedDuration('0')).toBeNull();
		expect(feedDuration('about an hour')).toBeNull();
		expect(feedDuration(null)).toBeNull();
	});
});

describe('audioTypeFor', () => {
	it('trusts a stated audio type, else goes by the file name', () => {
		expect(audioTypeFor('audio/x-m4a', 'https://e.com/a.mp3')).toBe('audio/x-m4a');
		expect(audioTypeFor('application/octet-stream', 'https://e.com/a.m4a?x=1')).toBe('audio/mp4');
		expect(audioTypeFor(null, 'https://e.com/a.ogg')).toBe('audio/ogg');
		expect(audioTypeFor(undefined, 'https://e.com/redirect/a')).toBe('audio/mpeg');
	});
});
