import { describe, expect, it } from 'vitest';
import { applyPrefixes, buildFeed, escapeXml } from './feed';
import type { EpisodeView, ShowView } from './types';

const show: ShowView = {
	title: 'Nowhere Else to Be',
	order: 'newest',
	seasons: [],
	bonusLabel: 'Bonus',
	description: 'Two people & one question.',
	author: 'Maya and Alex',
	ownerName: 'Maya',
	ownerEmail: 'hello@example.com',
	language: 'en',
	siteAddress: null,
	timeZone: 'UTC',
	timeZoneSet: false,
	category: 'Society & Culture > Philosophy',
	explicit: false,
	copyright: null,
	artworkUrl: '/media/cover.png',
	podcastGuid: null,
	locked: false,
	hidden: false,
	moved: false,
	follows: false,
	feedHref: '/feed.xml',
	hosts: [],
	transcriptLayout: 'below',
	links: [],
	support: [],
	trackingPrefixes: [],
	theme: 'signal',
	scheme: 'auto',
	accent: null
};

function episode(overrides: Partial<EpisodeView> = {}): EpisodeView {
	return {
		id: '1',
		slug: 'the-belt-and-the-gap',
		title: 'The belt and the gap',
		source: 'hosted',
		number: 1,
		season: null,
		episodeType: 'full',
		publishedAt: '2026-11-01T00:00:00.000Z',
		excerpt: 'A <first> episode.',
		explicit: false,
		guid: 'guid-1',
		audio: { path: '/audio/one.mp3', remote: false, bytes: 4519100, mimeType: 'audio/mpeg', duration: 465.6 },
		coverUrl: null,
		embed: null,
		listenLinks: [],
		hosts: [{ id: 'p1', name: 'Maya', slug: 'maya', role: null, bio: null, photoUrl: null, links: [] }],
		guests: [],
		topics: [],
		chapters: [{ start: 0, title: 'Cold open', url: null }],
		transcript: [],
		hasTimedTranscript: true,
		notes: null,
		seoTitle: null,
		seoDescription: null,
		...overrides
	};
}

const base = {
	show,
	siteUrl: 'https://example.com',
	feedUrl: 'https://example.com/feed.xml',
	now: new Date('2026-12-01T00:00:00.000Z')
};

describe('escapeXml', () => {
	it('escapes the five entities and drops control characters', () => {
		expect(escapeXml(`a & b < c > d " e ' f\u0001`)).toBe('a &amp; b &lt; c &gt; d &quot; e &apos; f');
	});
});

describe('applyPrefixes', () => {
	it('leaves the URL alone with no prefixes', () => {
		expect(applyPrefixes('https://example.com/a.mp3', [])).toBe('https://example.com/a.mp3');
	});

	it('drops the https scheme behind a prefix', () => {
		expect(applyPrefixes('https://example.com/a.mp3', ['https://op3.dev/e/'])).toBe(
			'https://op3.dev/e/example.com/a.mp3'
		);
	});

	it('chains prefixes with the first one outermost', () => {
		expect(
			applyPrefixes('https://example.com/a.mp3', ['https://op3.dev/e', 'https://dts.podtrac.com/redirect.mp3/'])
		).toBe('https://op3.dev/e/dts.podtrac.com/redirect.mp3/example.com/a.mp3');
	});

	it('keeps an http scheme and ignores junk prefixes', () => {
		expect(applyPrefixes('http://localhost:5173/a.mp3', ['op3', 'https://op3.dev/e/'])).toBe(
			'https://op3.dev/e/http://localhost:5173/a.mp3'
		);
	});
});

describe('audio at another host', () => {
	const remote = episode({
		guid: 'Oldhost-20182536',
		audio: {
			path: 'https://op3.dev/e/https://media.oldhost.example/show/ep.mp3?x=1&y=2',
			remote: true,
			bytes: 0,
			mimeType: 'audio/mpeg',
			duration: 1418
		},
		coverUrl: 'https://img.oldhost.example/ep.jpg'
	});

	it('goes out exactly as it came in, without this site\'s stats prefixes', () => {
		const xml = buildFeed({ ...base, show: { ...show, trackingPrefixes: ['https://op3.dev/e/'] }, episodes: [remote] });
		expect(xml).toContain(
			'<enclosure url="https://op3.dev/e/https://media.oldhost.example/show/ep.mp3?x=1&amp;y=2" length="0" type="audio/mpeg"/>'
		);
		expect(xml).toContain('<guid isPermaLink="false">Oldhost-20182536</guid>');
		expect(xml).toContain('<itunes:image href="https://img.oldhost.example/ep.jpg"/>');
	});

	it('still prefixes audio stored here in the same feed', () => {
		const xml = buildFeed({ ...base, show: { ...show, trackingPrefixes: ['https://op3.dev/e/'] }, episodes: [remote, episode()] });
		expect(xml).toContain('<enclosure url="https://op3.dev/e/example.com/audio/one.mp3"');
	});

	it('repeats the show ID an import carried over, and leaves the tag out otherwise', () => {
		const id = '29cdca4a-32d8-56ba-b48b-09a011c5daa9';
		expect(buildFeed({ ...base, show: { ...show, podcastGuid: id }, episodes: [] })).toContain(`<podcast:guid>${id}</podcast:guid>`);
		expect(buildFeed({ ...base, episodes: [] })).not.toContain('podcast:guid');
	});
});

describe('a show that has moved here', () => {
	it('names this feed as its new address, and only when told to', () => {
		expect(buildFeed({ ...base, show: { ...show, moved: true }, episodes: [] })).toContain(
			'<itunes:new-feed-url>https://example.com/feed.xml</itunes:new-feed-url>'
		);
		expect(buildFeed({ ...base, episodes: [] })).not.toContain('new-feed-url');
	});
});

describe('a hidden show', () => {
	it('asks directories not to list it, and says nothing otherwise', () => {
		expect(buildFeed({ ...base, show: { ...show, hidden: true }, episodes: [] })).toContain('<itunes:block>Yes</itunes:block>');
		expect(buildFeed({ ...base, episodes: [] })).not.toContain('itunes:block');
	});
});

describe('the feed lock', () => {
	it('says other hosts may import the show unless the owner locks it', () => {
		expect(buildFeed({ ...base, episodes: [] })).toContain('<podcast:locked owner="hello@example.com">no</podcast:locked>');
		expect(buildFeed({ ...base, show: { ...show, locked: true }, episodes: [] })).toContain(
			'<podcast:locked owner="hello@example.com">yes</podcast:locked>'
		);
	});

	it('leaves the owner out when no address is set', () => {
		expect(buildFeed({ ...base, show: { ...show, ownerEmail: null, locked: true }, episodes: [] })).toContain(
			'<podcast:locked>yes</podcast:locked>'
		);
	});
});

describe('buildFeed', () => {
	it('writes the channel with owner, artwork and a nested category', () => {
		const xml = buildFeed({ ...base, episodes: [] });
		expect(xml).toContain('<title>Nowhere Else to Be</title>');
		expect(xml).toContain('<description>Two people &amp; one question.</description>');
		expect(xml).toContain('<atom:link href="https://example.com/feed.xml" rel="self" type="application/rss+xml"/>');
		expect(xml).toContain('<itunes:email>hello@example.com</itunes:email>');
		expect(xml).toContain('<itunes:image href="https://example.com/media/cover.png"/>');
		expect(xml).toContain('<itunes:category text="Society &amp; Culture">');
		expect(xml).toContain('<itunes:category text="Philosophy"/>');
	});

	it('writes an item with enclosure, duration, transcript and chapters', () => {
		const xml = buildFeed({ ...base, episodes: [episode()] });
		expect(xml).toContain('<guid isPermaLink="false">guid-1</guid>');
		expect(xml).toContain('<pubDate>Sun, 01 Nov 2026 00:00:00 GMT</pubDate>');
		expect(xml).toContain('<description>A &lt;first&gt; episode.</description>');
		expect(xml).toContain('<enclosure url="https://example.com/audio/one.mp3" length="4519100" type="audio/mpeg"/>');
		expect(xml).toContain('<itunes:duration>466</itunes:duration>');
		expect(xml).toContain('<itunes:episode>1</itunes:episode>');
		expect(xml).toContain(
			'<podcast:transcript url="https://example.com/episodes/the-belt-and-the-gap/transcript.vtt" type="text/vtt"/>'
		);
		expect(xml).toContain(
			'<podcast:chapters url="https://example.com/episodes/the-belt-and-the-gap/chapters.json" type="application/json+chapters"/>'
		);
		expect(xml).toContain('<podcast:person role="host">Maya</podcast:person>');
	});

	it('does not tell podcast apps that a character was a guest', () => {
		const who = (name: string, fictional?: boolean) => ({ id: name, name, slug: null, role: null, bio: null, photoUrl: null, links: [], ...(fictional ? { fictional } : {}) });
		const xml = buildFeed({ ...base, episodes: [{ ...episode(), guests: [who('Brutus', true), who('Sam')] }] });
		expect(xml).not.toContain('Brutus');
		expect(xml).toContain('<podcast:person role="guest">Sam</podcast:person>');
	});

	it('applies tracking prefixes to the enclosure only', () => {
		const xml = buildFeed({
			...base,
			show: { ...show, trackingPrefixes: ['https://op3.dev/e/'] },
			episodes: [episode()]
		});
		expect(xml).toContain('<enclosure url="https://op3.dev/e/example.com/audio/one.mp3"');
		expect(xml).toContain('<link>https://example.com/episodes/the-belt-and-the-gap</link>');
	});

	it('leaves out external, audio-less and future episodes', () => {
		const xml = buildFeed({
			...base,
			episodes: [
				episode({ slug: 'external', title: 'External', source: 'external' }),
				episode({ slug: 'no-audio', title: 'No audio', audio: null }),
				episode({ slug: 'future', title: 'Future', publishedAt: '2027-01-01T00:00:00.000Z' }),
				episode()
			]
		});
		expect(xml.match(/<item>/g)).toHaveLength(1);
		expect(xml).not.toContain('External');
		expect(xml).not.toContain('No audio');
		expect(xml).not.toContain('Future');
	});

	it('lists support links as funding tags on the channel', () => {
		const xml = buildFeed({
			...base,
			show: {
				...show,
				support: [
					{ url: 'https://www.patreon.com/show?a=1&b=2', label: 'Join & support' },
					{ url: 'https://ko-fi.com/show', label: 'Support on Ko-fi' }
				]
			},
			episodes: [episode()]
		});
		expect(xml).toContain('<podcast:funding url="https://www.patreon.com/show?a=1&amp;b=2">Join &amp; support</podcast:funding>');
		expect(xml).toContain('<podcast:funding url="https://ko-fi.com/show">Support on Ko-fi</podcast:funding>');
		expect(xml.indexOf('podcast:funding')).toBeLessThan(xml.indexOf('<item>'));
		expect(buildFeed({ ...base, episodes: [episode()] })).not.toContain('podcast:funding');
	});

	it('orders items newest first', () => {
		const xml = buildFeed({
			...base,
			episodes: [
				episode({ slug: 'old', title: 'Old', guid: 'old', publishedAt: '2026-10-01T00:00:00.000Z' }),
				episode({ slug: 'new', title: 'New', guid: 'new', publishedAt: '2026-11-15T00:00:00.000Z' })
			]
		});
		expect(xml.indexOf('<title>New</title>')).toBeLessThan(xml.indexOf('<title>Old</title>'));
	});
});

describe('a story', () => {
	it('tells podcast apps to start at the beginning', () => {
		const feed = (order: 'newest' | 'story') => buildFeed({ show: { ...show, order }, episodes: [], siteUrl: 'https://x.test', feedUrl: 'https://x.test/feed.xml' });
		expect(feed('story')).toContain('<itunes:type>serial</itunes:type>');
		expect(feed('newest')).toContain('<itunes:type>episodic</itunes:type>');
	});
});
