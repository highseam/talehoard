import { describe, expect, it } from 'vitest';
import { storageKey, toEpisode } from './load';
import type { Doc } from 'highseam/core/types.js';

const doc = {
	id: 'e1',
	slug: 'the-crowd',
	title: "Dad's favourite",
	excerpt: 'She said "define everyone".',
	source: 'hosted',
	number: 4,
	publishedAt: '2026-11-26T19:00:00.000Z',
	guid: 'guid-4',
	audio: { id: 'a1', url: '/media/abc/part-4.mp3', filesize: 2458484, mimeType: 'audio/mpeg', duration: 258.2 },
	hosts: [{ id: 'p1', name: 'Maya', role: 'Host' }, 'unpopulated-id'],
	topics: ['Boxing', 7],
	chapters: [
		{ start: '2:11', title: "The argument's the point" },
		{ start: '0:00', title: 'Ali' },
		{ start: 'soon', title: 'Dropped' }
	],
	listenLinks: [
		{ platform: 'spotify', url: 'https://open.spotify.com/episode/x' },
		{ platform: 'apple', url: 'javascript:alert(1)' }
	],
	transcript: "[0:00] Alex: Ali? You've been against him all night.\nMaya: I've been using him.",
	notes: [{ type: 'p', html: 'Notes' }]
} as unknown as Doc;

describe('toEpisode', () => {
	it('maps a populated document', () => {
		const episode = toEpisode(doc);
		expect(episode.slug).toBe('the-crowd');
		expect(episode.audio).toEqual({ path: '/audio/abc/part-4.mp3', bytes: 2458484, mimeType: 'audio/mpeg', duration: 258.2 });
		expect(episode.hosts.map((p) => p.name)).toEqual(['Maya']);
		expect(episode.topics).toEqual(['Boxing']);
	});

	it('typesets what people read and leaves identifiers alone', () => {
		const episode = toEpisode(doc);
		expect(episode.title).toBe('Dad\u2019s favourite');
		expect(episode.excerpt).toBe('She said \u201cdefine everyone\u201d.');
		expect(episode.transcript[0].text).toBe('Ali? You\u2019ve been against him all night.');
		expect(episode.guid).toBe('guid-4');
	});

	it('sorts chapters and drops ones without a usable time', () => {
		expect(toEpisode(doc).chapters).toEqual([
			{ start: 0, title: 'Ali', url: null },
			{ start: 131, title: 'The argument\u2019s the point', url: null }
		]);
	});

	it('keeps only http links', () => {
		expect(toEpisode(doc).listenLinks).toEqual([{ platform: 'spotify', url: 'https://open.spotify.com/episode/x' }]);
	});

	it('leaves the transcript and notes out in list mode but still knows one exists', () => {
		const light = toEpisode(doc, 'list');
		expect(light.transcript).toEqual([]);
		expect(light.notes).toBeNull();
		expect(light.hasTimedTranscript).toBe(true);
		expect(toEpisode({ ...doc, transcript: 'Maya: no timestamps here.' } as Doc, 'list').hasTimedTranscript).toBe(false);
		expect(toEpisode(doc).hasTimedTranscript).toBe(true);
	});

	it('reads numbers an unsaved form sends as text', () => {
		const typed = toEpisode({ ...doc, number: '12', season: '' } as unknown as Doc);
		expect(typed.number).toBe(12);
		expect(typed.season).toBeNull();
	});

	it('falls back safely on a bare document', () => {
		const bare = toEpisode({ id: 'x' } as Doc);
		expect(bare.title).toBe('Untitled');
		expect(bare.slug).toBe('x');
		expect(bare.source).toBe('hosted');
		expect(bare.audio).toBeNull();
		expect(bare.chapters).toEqual([]);
	});
});

describe('storageKey', () => {
	it('reads the key from an upload URL', () => {
		expect(storageKey({ id: 'a', url: '/media/abc/file.mp3' } as Doc)).toBe('abc/file.mp3');
		expect(storageKey({ id: 'a', url: 'https://elsewhere.example/file.mp3' } as Doc)).toBeNull();
		expect(storageKey(null)).toBeNull();
	});
});
