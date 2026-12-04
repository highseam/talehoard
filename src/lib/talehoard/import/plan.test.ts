import { describe, expect, it } from 'vitest';
import { parseTranscript } from '../transcript';
import {
	chaptersFromJson,
	chaptersFromNotes,
	checkEpisode,
	checkOptions,
	checkShow,
	creditedPeople,
	DEFAULT_OPTIONS,
	episodeDraft,
	episodeSlug,
	gatherCues,
	mergeSupport,
	pickTranscript,
	shortHash,
	showFields,
	transcriptFromFile
} from './plan';
import type { FeedEpisode, FeedShow } from './rss';

function feedEpisode(overrides: Partial<FeedEpisode> = {}): FeedEpisode {
	return {
		title: 'The first pot',
		guid: 'Oldhost-1001',
		publishedAt: '2026-11-06T13:00:00.000Z',
		audioUrl: 'https://media.oldhost.example/42/1001.mp3',
		audioBytes: 17069613,
		audioType: 'audio/mpeg',
		duration: 1418,
		number: 12,
		season: 2,
		episodeType: 'full',
		explicit: false,
		imageUrl: 'https://img.oldhost.example/1001.jpg',
		link: null,
		notes: '<p>Maya boils a kettle &amp; waits.</p><p>Second paragraph.</p>',
		subtitle: null,
		keywords: ['tea', 'tea', 'clocks'],
		chapters: [],
		chaptersUrl: null,
		transcripts: [],
		people: [],
		...overrides
	};
}

describe('episodeDraft', () => {
	it('keeps the GUID, release date and audio address, and points at the audio where it is', () => {
		const { fields } = episodeDraft(feedEpisode(), DEFAULT_OPTIONS);
		expect(fields).toEqual({
			title: 'The first pot',
			guid: 'Oldhost-1001',
			source: 'hosted',
			audioUrl: 'https://media.oldhost.example/42/1001.mp3',
			audioBytes: 17069613,
			audioType: 'audio/mpeg',
			audioDuration: 1418,
			coverUrl: 'https://img.oldhost.example/1001.jpg',
			episodeType: 'full',
			explicit: false,
			publishedAt: '2026-11-06T13:00:00.000Z',
			number: 12,
			season: 2,
			excerpt: 'Maya boils a kettle & waits.',
			notes: [
				{ type: 'p', html: 'Maya boils a kettle &amp; waits.' },
				{ type: 'p', html: 'Second paragraph.' }
			],
			topics: ['tea', 'clocks']
		});
	});

	it('leaves out what the feed did not say, so defaults and hooks can fill it', () => {
		const { fields } = episodeDraft(
			feedEpisode({ publishedAt: null, duration: null, imageUrl: null, number: null, season: null, notes: null, keywords: [] }),
			DEFAULT_OPTIONS
		);
		for (const key of ['publishedAt', 'audioDuration', 'coverUrl', 'number', 'season', 'notes', 'excerpt', 'chapters', 'topics']) {
			expect(fields).not.toHaveProperty(key);
		}
	});

	it('uses a subtitle written to stand alone, but not one the host cut short', () => {
		expect(episodeDraft(feedEpisode({ subtitle: 'How the <b>first</b> pot went.' }), DEFAULT_OPTIONS).fields.excerpt).toBe(
			'How the first pot went.'
		);
		expect(episodeDraft(feedEpisode({ subtitle: 'Maya boils a kettle and...' }), DEFAULT_OPTIONS).fields.excerpt).toBe(
			'Maya boils a kettle & waits.'
		);
		// With no notes to fall back on, a cut-short subtitle is still better than nothing.
		expect(episodeDraft(feedEpisode({ notes: null, subtitle: 'Maya boils a kettle and...' }), DEFAULT_OPTIONS).fields.excerpt).toBe(
			'Maya boils a kettle and...'
		);
	});

	it('keeps an excerpt inside the field\'s 400 characters', () => {
		const long = `<p>${'Words and more words. '.repeat(40)}</p>`;
		const excerpt = episodeDraft(feedEpisode({ notes: long }), DEFAULT_OPTIONS).fields.excerpt as string;
		expect(excerpt.length).toBeLessThanOrEqual(400);
		expect(excerpt.endsWith('.')).toBe(true);
	});

	it('writes the feed\'s own chapters as clock times the chapter field accepts', () => {
		const { fields, chaptersFromNotes: made } = episodeDraft(
			feedEpisode({
				chapters: [
					{ start: 0, title: 'Cold open', url: null },
					{ start: 3723, title: 'Late', url: 'https://example.com/late' }
				]
			}),
			DEFAULT_OPTIONS
		);
		expect(fields.chapters).toEqual([
			{ start: '0:00', title: 'Cold open' },
			{ start: '1:02:03', title: 'Late', url: 'https://example.com/late' }
		]);
		expect(made).toBe(false);
	});

	const stamped = '<ul><li><strong>00:00</strong> Welcome</li><li>01:11 - The kettle</li><li>A link</li><li>[1:02:03] The clock</li></ul>';

	it('makes chapters from timestamps in the notes when there are none', () => {
		const { fields, chaptersFromNotes: made } = episodeDraft(feedEpisode({ notes: stamped }), DEFAULT_OPTIONS);
		expect(fields.chapters).toEqual([
			{ start: '0:00', title: 'Welcome' },
			{ start: '1:11', title: 'The kettle' },
			{ start: '1:02:03', title: 'The clock' }
		]);
		expect(made).toBe(true);
	});

	it('does not when asked not to, or when a chapters file is linked instead', () => {
		expect(episodeDraft(feedEpisode({ notes: stamped }), { ...DEFAULT_OPTIONS, chaptersFromNotes: false }).fields).not.toHaveProperty('chapters');
		expect(
			episodeDraft(feedEpisode({ notes: stamped, chaptersUrl: 'https://media.oldhost.example/c.json' }), DEFAULT_OPTIONS).fields
		).not.toHaveProperty('chapters');
	});
});

describe('chaptersFromNotes', () => {
	it('reads paragraphs and line breaks as well as lists', () => {
		expect(
			chaptersFromNotes([
				{ type: 'p', html: '07:32 - First step<br>11:03 – Variables<br>(12:56) Restrictions' },
				{ type: 'h3', html: '15:20 | Caching' }
			])
		).toEqual([
			{ start: 452, title: 'First step', url: null },
			{ start: 663, title: 'Variables', url: null },
			{ start: 776, title: 'Restrictions', url: null },
			{ start: 920, title: 'Caching', url: null }
		]);
	});

	it('wants at least three, in order: a time mentioned in passing is not a chapter', () => {
		expect(chaptersFromNotes([{ type: 'ul', items: ['00:00 Start', '05:00 Middle'] }])).toEqual([]);
		expect(chaptersFromNotes([{ type: 'ul', items: ['10:00 Late', '05:00 Earlier', '12:00 End', '13:00 Bye'] }])).toEqual([]);
		expect(chaptersFromNotes([{ type: 'p', html: 'We start at 9:30 sharp and 10:00 is too late and 11:00 later still' }])).toEqual([]);
	});
});

describe('chaptersFromJson', () => {
	it('reads a Podcasting 2.0 chapters file', () => {
		const file = JSON.stringify({
			version: '1.2.0',
			chapters: [
				{ startTime: 146.5, title: 'The kettle', url: 'https://example.com/kettle', img: 'https://example.com/k.jpg' },
				{ startTime: 0, title: 'Cold open' },
				{ startTime: 200, title: 'Artwork only', toc: false },
				{ startTime: 'soon', title: 'Dropped' },
				{ title: 'No time' }
			]
		});
		expect(chaptersFromJson(file)).toEqual([
			{ start: 0, title: 'Cold open', url: null },
			{ start: 146, title: 'The kettle', url: 'https://example.com/kettle' }
		]);
	});

	it('answers nothing for anything else', () => {
		expect(chaptersFromJson('<html>Not found</html>')).toEqual([]);
		expect(chaptersFromJson('{"chapters":"no"}')).toEqual([]);
		expect(chaptersFromJson('null')).toEqual([]);
	});
});

describe('transcripts', () => {
	it('picks a file it can read, the most detailed first', () => {
		const files = [
			{ url: 'https://e.com/t.html', type: 'text/html' },
			{ url: 'https://e.com/t.json', type: 'application/json' },
			{ url: 'https://e.com/t.srt', type: 'application/x-subrip' },
			{ url: 'https://e.com/t.vtt', type: 'text/vtt' }
		];
		expect(pickTranscript(files)?.url).toBe('https://e.com/t.vtt');
		expect(pickTranscript(files.slice(0, 3))?.url).toBe('https://e.com/t.srt');
		expect(pickTranscript(files.slice(0, 2))).toBeNull();
		expect(pickTranscript([{ url: 'https://e.com/file.vtt?x=1', type: '' }])?.url).toBe('https://e.com/file.vtt?x=1');
	});

	const VTT = `WEBVTT

1
00:00:00.000 --> 00:00:02.500
<v Maya>Define everyone

2
00:00:02.500 --> 00:00:05.000
I know.

3
00:00:05.000 --> 00:00:07.000
<v Alex>That is not a number.
`;

	it('gathers subtitle cues into turns, carrying the speaker forward', () => {
		expect(gatherCues(parseTranscript(VTT))).toEqual([
			{ start: 0, speaker: 'Maya', text: 'Define everyone I know.' },
			{ start: 5, speaker: 'Alex', text: 'That is not a number.' }
		]);
	});

	it('stores a subtitle file in the transcript field\'s own format, and it reads back', () => {
		const stored = transcriptFromFile(VTT);
		expect(stored).toBe('[0:00] Maya: Define everyone I know.\n[0:05] Alex: That is not a number.');
		expect(parseTranscript(stored)).toHaveLength(2);
	});

	it('reads SRT, and breaks a long unbroken speaker into paragraphs', () => {
		const cues = Array.from({ length: 40 }, (_, i) => {
			const at = (n: number) => `00:${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')},000`;
			return `${i + 1}\n${at(i * 3)} --> ${at(i * 3 + 3)}\nThis is sentence number ${i + 1} of the talk.`;
		}).join('\n\n');
		const lines = transcriptFromFile(cues).split('\n');
		expect(lines.length).toBeGreaterThan(3);
		expect(lines[0].startsWith('[0:00] This is sentence number 1 of the talk.')).toBe(true);
		expect(lines.every((line) => line.length < 800)).toBe(true);
	});

	it('answers an empty string for a file with nothing in it', () => {
		expect(transcriptFromFile('')).toBe('');
		expect(transcriptFromFile('WEBVTT\n\n')).toBe('');
	});
});

describe('episodeSlug', () => {
	it('makes the address from the title', () => {
		expect(episodeSlug({ title: '1060: You Can Build Literally Anything (Alchemy)', guid: 'a' }, new Set())).toBe(
			'1060-you-can-build-literally-anything-alchemy'
		);
	});

	it('tells a repeated title apart by its GUID, the same way every time', () => {
		const taken = new Set<string>();
		const first = episodeSlug({ title: 'Potluck', guid: 'guid-1' }, taken);
		const second = episodeSlug({ title: 'Potluck', guid: 'guid-2' }, taken);
		expect(first).toBe('potluck');
		expect(second).toBe(`potluck-${shortHash('guid-2')}`);
		expect(second).toMatch(/^potluck-[0-9a-z]{6}$/);
		expect(episodeSlug({ title: 'Potluck', guid: 'guid-2' }, new Set(['potluck']))).toBe(second);
	});

	it('copes with a title that has no letters, and a very long one', () => {
		expect(episodeSlug({ title: '☃ ☃', guid: 'g' }, new Set())).toBe('episode');
		const long = episodeSlug({ title: 'word '.repeat(60), guid: 'g' }, new Set());
		expect(long.length).toBeLessThanOrEqual(80);
		expect(long).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
	});
});

describe('creditedPeople', () => {
	it('sorts hosts from guests and leaves other roles out', () => {
		expect(
			creditedPeople([
				{ name: 'Maya', role: 'host' },
				{ name: 'Sam', role: 'co-host' },
				{ name: 'Alex', role: 'guest' },
				{ name: 'Maya', role: 'guest' },
				{ name: 'Robin', role: 'producer' }
			])
		).toEqual({ hosts: ['Maya', 'Sam'], guests: ['Alex'] });
	});
});

function feedShow(overrides: Partial<FeedShow> = {}): FeedShow {
	return {
		title: 'Kettle & Clock',
		description: '<p>A show about <b>tea</b> &amp; time.</p><p>Weekly.</p>',
		author: 'Maya Okafor',
		ownerName: 'Maya',
		ownerEmail: 'hello@kettleandclock.example',
		language: 'en-au',
		copyright: '© 2026 Kettle and Clock',
		explicit: false,
		category: 'society & culture',
		subcategory: 'Documentary',
		artworkUrl: 'https://img.oldhost.example/show.jpg',
		link: 'https://kettleandclock.example/',
		feedUrl: 'https://feeds.oldhost.example/42.rss',
		newFeedUrl: null,
		podcastGuid: '9B024349-ccf0-5f69-a609-6b82873eab3c',
		locked: false,
		funding: [],
		...overrides
	};
}

describe('showFields', () => {
	it('maps what the feed states onto show settings', () => {
		expect(showFields(feedShow())).toEqual({
			title: 'Kettle & Clock',
			description: 'A show about tea & time.\nWeekly.',
			author: 'Maya Okafor',
			language: 'en-au',
			copyright: '© 2026 Kettle and Clock',
			category: 'Society & Culture',
			subcategory: 'Documentary',
			ownerName: 'Maya',
			ownerEmail: 'hello@kettleandclock.example',
			podcastGuid: '9b024349-ccf0-5f69-a609-6b82873eab3c'
		});
	});

	it('leaves alone what the feed does not say or says wrongly', () => {
		const fields = showFields(
			feedShow({
				title: null,
				description: null,
				language: 'English (Australia)',
				category: 'Podcasts About Tea',
				ownerEmail: 'not an address',
				podcastGuid: 'nope',
				explicit: true
			})
		);
		expect(fields).toEqual({ author: 'Maya Okafor', copyright: '© 2026 Kettle and Clock', ownerName: 'Maya', explicit: true });
	});
});

describe('mergeSupport', () => {
	it('adds the feed\'s funding links to the ones already saved, without repeats', () => {
		expect(
			mergeSupport(
				[{ id: 'row1', url: 'https://www.patreon.com/kettleandclock', label: 'Members' }, { url: 'https://ko-fi.com/kettle' }, 'junk'],
				[
					{ url: 'https://www.patreon.com/kettleandclock', label: 'Join the tea fund' },
					{ url: 'https://opencollective.com/kettle', label: null },
					{ url: 'http://plain.example.com/donate', label: 'Not https' }
				]
			)
		).toEqual([
			{ url: 'https://www.patreon.com/kettleandclock', label: 'Members' },
			{ url: 'https://ko-fi.com/kettle' },
			{ url: 'https://opencollective.com/kettle' }
		]);
	});
});

describe('what the import page sends back is checked', () => {
	it('passes a well-formed episode through unchanged', () => {
		const episode = feedEpisode({
			chapters: [{ start: 5, title: 'One', url: null }],
			transcripts: [{ url: 'https://e.com/t.vtt', type: 'text/vtt' }],
			people: [{ name: 'Maya', role: 'host' }]
		});
		expect(checkEpisode(JSON.parse(JSON.stringify(episode)))).toEqual(episode);
	});

	it('refuses an episode without an audio address or an ID', () => {
		expect(checkEpisode({ ...feedEpisode(), audioUrl: 'file:///etc/passwd' })).toBeNull();
		expect(checkEpisode({ ...feedEpisode(), audioUrl: 'javascript:alert(1)' })).toBeNull();
		expect(checkEpisode({ ...feedEpisode(), guid: '' })).toBeNull();
		expect(checkEpisode('nonsense')).toBeNull();
		expect(checkEpisode(null)).toBeNull();
	});

	it('coerces the rest to something safe', () => {
		const checked = checkEpisode({
			guid: 'g',
			audioUrl: 'https://e.com/a.mp3',
			title: { toString: () => 'x' },
			publishedAt: 'last Tuesday',
			audioBytes: -5,
			duration: 'long',
			number: 1e12,
			episodeType: 'special',
			explicit: 'yes',
			imageUrl: 'data:image/png;base64,AAAA',
			notes: 'x'.repeat(300_000),
			keywords: 'tea',
			chapters: [{ start: -1, title: 'Bad' }, { start: 3, title: 'Good', url: 'javascript:x' }, 7],
			transcripts: [{ url: '/relative.vtt', type: 'text/vtt' }],
			people: [{ name: '', role: 'host' }, { name: 'Maya', role: 'HOST' }]
		});
		expect(checked).toMatchObject({
			title: 'Untitled episode',
			publishedAt: null,
			audioBytes: 0,
			duration: null,
			number: null,
			episodeType: 'full',
			explicit: false,
			imageUrl: null,
			keywords: [],
			chapters: [{ start: 3, title: 'Good', url: null }],
			transcripts: [],
			people: [{ name: 'Maya', role: 'host' }]
		});
		expect(checked?.notes).toHaveLength(200_000);
	});

	it('reads options, defaulting each to on', () => {
		expect(checkOptions(undefined)).toEqual(DEFAULT_OPTIONS);
		expect(checkOptions({ publish: false, chaptersFromNotes: false, fetchExtras: false })).toEqual({
			publish: false,
			chaptersFromNotes: false,
			fetchExtras: false
		});
		expect(checkOptions({ publish: 'no' })).toEqual(DEFAULT_OPTIONS);
	});

	it('checks a show the same way', () => {
		expect(checkShow(JSON.parse(JSON.stringify(feedShow())))).toEqual(feedShow());
		expect(checkShow({ title: 5, artworkUrl: 'ftp://x', locked: 'no', funding: [{ url: 'x' }, { url: 'https://e.com/give', label: '' }] })).toMatchObject({
			title: null,
			artworkUrl: null,
			locked: false,
			funding: [{ url: 'https://e.com/give', label: null }]
		});
	});
});
