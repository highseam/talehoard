import { describe, expect, it } from 'vitest';
import type { CMS } from 'highseam/core/cms.js';
import { findAll, getEpisode, storageKey, toEpisode, toPlayerEpisode } from './load';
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
		expect(episode.audio).toEqual({ path: '/audio/abc/part-4.mp3', remote: false, bytes: 2458484, mimeType: 'audio/mpeg', duration: 258.2 });
		expect(episode.hosts.map((p) => p.name)).toEqual(['Maya']);
		expect(episode.topics).toEqual(['Boxing']);
	});

	it('uses the pasted chapter list only when no chapters were added one by one', () => {
		const listed = '12:30 The hemlock\n0:00 Cold open';
		expect(toEpisode({ ...doc, chaptersText: listed } as Doc).chapters.map((c) => c.title)).toEqual(['Ali', 'The argument\u2019s the point']);
		expect(toEpisode({ ...doc, chapters: [], chaptersText: listed } as Doc).chapters).toEqual([
			{ start: 0, title: 'Cold open', url: null },
			{ start: 750, title: 'The hemlock', url: null }
		]);
	});

	it('reads the episode\u2019s own people as speakers, and closes up doubled spaces in a title', () => {
		const pasted = toEpisode({ ...doc, title: 'Early Ned  and Plato', transcript: '0:00\nMaya Define everyone I know.\n0:05\nMaya And then some.' } as Doc);
		expect(pasted.title).toBe('Early Ned and Plato');
		expect(pasted.transcript).toEqual([
			{ start: 0, speaker: 'Maya', text: 'Define everyone I know.' },
			{ start: 5, speaker: 'Maya', text: 'And then some.' }
		]);
	});

	it('gives an episode with no hosts of its own the show\u2019s regular hosts', () => {
		const show = { timeZone: 'UTC', hosts: [{ id: 'p9', name: 'Alex', slug: 'alex', role: 'Host', bio: null, photoUrl: null, links: [] }] };
		expect(toEpisode(doc, 'full', show).hosts.map((p) => p.name)).toEqual(['Maya']);
		const bare = toEpisode({ ...doc, hosts: [], transcript: '0:00\nAlex Hello there.\n0:04\nAlex Still me.' } as Doc, 'full', show);
		expect(bare.hosts.map((p) => p.name)).toEqual(['Alex']);
		// And their names are how the transcript's speakers are recognised.
		expect(bare.transcript.map((t) => t.speaker)).toEqual(['Alex', 'Alex']);
		expect(toEpisode({ ...doc, hosts: [] } as Doc).hosts).toEqual([]);
	});

	it('reads a picked release day in the show\u2019s time zone', () => {
		const show = { timeZone: 'Australia/Melbourne', hosts: [] };
		expect(toEpisode({ ...doc, publishedAt: '2026-12-05T00:00:00.000Z' } as Doc, 'list', show).publishedAt).toBe('2026-12-04T13:00:00.000Z');
		expect(toEpisode(doc, 'list', show).publishedAt).toBe('2026-11-26T19:00:00.000Z');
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

describe('audio and covers at another host', () => {
	const imported = {
		id: 'e2',
		title: 'Imported',
		audioUrl: 'https://media.example.com/show/ep-12.mp3?updated=1',
		audioBytes: 31337000,
		audioType: 'audio/mpeg',
		audioDuration: 1418,
		coverUrl: 'https://img.example.com/ep-12.jpg'
	} as unknown as Doc;

	it('plays an imported episode from where its audio already is', () => {
		const episode = toEpisode(imported);
		expect(episode.audio).toEqual({
			path: 'https://media.example.com/show/ep-12.mp3?updated=1',
			remote: true,
			bytes: 31337000,
			mimeType: 'audio/mpeg',
			duration: 1418
		});
		expect(episode.coverUrl).toBe('https://img.example.com/ep-12.jpg');
	});

	it('prefers a file uploaded here, and a cover chosen here', () => {
		const moved = toEpisode({
			...imported,
			audio: { id: 'a1', url: '/media/abc/ep-12.mp3', filesize: 100, mimeType: 'audio/mpeg' },
			cover: { id: 'm1', url: '/media/abc/cover.jpg' }
		} as unknown as Doc);
		expect(moved.audio?.path).toBe('/audio/abc/ep-12.mp3');
		expect(moved.audio?.remote).toBe(false);
		expect(moved.coverUrl).toBe('/media/abc/cover.jpg');
	});

	it('does without a size or length the old feed never stated', () => {
		const sparse = toEpisode({ id: 'e3', audioUrl: 'https://media.example.com/a.mp3' } as unknown as Doc);
		expect(sparse.audio).toMatchObject({ remote: true, bytes: 0, mimeType: 'audio/mpeg', duration: null });
	});

	it('ignores an address that is not a web address', () => {
		expect(toEpisode({ id: 'e4', audioUrl: 'javascript:alert(1)', coverUrl: '/etc/passwd' } as unknown as Doc)).toMatchObject({
			audio: null,
			coverUrl: null
		});
	});
});

describe('storageKey', () => {
	it('reads the key from an upload URL', () => {
		expect(storageKey({ id: 'a', url: '/media/abc/file.mp3' } as Doc)).toBe('abc/file.mp3');
		expect(storageKey({ id: 'a', url: 'https://elsewhere.example/file.mp3' } as Doc)).toBeNull();
		expect(storageKey(null)).toBeNull();
	});
});

describe('findAll', () => {
	/** A stand-in for the CMS that hands out 100 documents a page, as highseam does. */
	function fakeCms(total: number) {
		const calls: { limit?: number; page?: number }[] = [];
		const cms = {
			find: async (_req: unknown, _slug: string, args: { limit?: number; page?: number }) => {
				calls.push(args);
				const size = Math.min(args.limit ?? 10, 100);
				const start = ((args.page ?? 1) - 1) * size;
				const docs = Array.from({ length: Math.max(0, Math.min(size, total - start)) }, (_, i) => ({ id: String(start + i) }));
				return { docs, totalDocs: total, hasNextPage: start + size < total };
			}
		} as unknown as CMS;
		return { cms, calls };
	}

	it('reads past the hundred a single request returns', async () => {
		const { cms, calls } = fakeCms(1060);
		const docs = await findAll(cms, { user: null }, 'episodes', { sort: '-publishedAt' });
		expect(docs).toHaveLength(1060);
		expect(docs[1059].id).toBe('1059');
		expect(calls).toHaveLength(11);
		expect(calls[10]).toMatchObject({ limit: 100, page: 11, sort: '-publishedAt' });
	});

	it('stops at one request when everything fits, and at the ceiling when it does not', async () => {
		const small = fakeCms(4);
		expect(await findAll(small.cms, { user: null }, 'episodes')).toHaveLength(4);
		expect(small.calls).toHaveLength(1);
		const big = fakeCms(5000);
		expect(await findAll(big.cms, { user: null }, 'episodes', {}, { max: 250 })).toHaveLength(250);
		expect(big.calls).toHaveLength(3);
	});

	it('answers an empty list for an empty collection', async () => {
		expect(await findAll(fakeCms(0).cms, { user: null }, 'episodes')).toEqual([]);
	});
});

describe('people and the show', () => {
	it('reads a person\'s links, dropping rows that are not usable', () => {
		const episode = toEpisode({
			id: 'e9',
			hosts: [
				{
					id: 'p1',
					name: 'Maya',
					slug: 'maya',
					photo: { id: 'm1', url: '/media/k/maya.jpg' },
					links: [
						{ label: 'Website', url: 'https://maya.example' },
						{ label: '', url: 'https://nolabel.example' },
						{ label: 'Bad', url: 'javascript:alert(1)' }
					]
				}
			]
		} as unknown as Doc);
		expect(episode.hosts).toEqual([
			{ id: 'p1', name: 'Maya', slug: 'maya', role: null, bio: null, photoUrl: '/media/k/maya.jpg', links: [{ label: 'Website', url: 'https://maya.example' }] }
		]);
	});
});

describe('chapter pictures', () => {
	const pictured = {
		...doc,
		hosts: [],
		chapters: [
			{ start: '0:00', title: 'One', image: 'm1' },
			{ start: '1:00', title: 'Two' },
			{ start: '2:00', title: 'Three', image: 'gone' }
		]
	} as unknown as Doc;

	it('fetches them in one query, and leaves out one that has been deleted', async () => {
		const asked: unknown[] = [];
		const cms = {
			findGlobal: async () => ({ title: 'Show', hosts: [] }),
			find: async (_: unknown, slug: string, args: unknown) => {
				if (slug === 'episodes') return { docs: [pictured] };
				asked.push(args);
				return { docs: [{ id: 'm1', url: '/media/one.jpg', alt: 'A shore' }] };
			}
		} as unknown as CMS;
		const episode = await getEpisode({ cms }, 'the-crowd');
		expect(asked).toEqual([{ where: { id: { in: ['m1', 'gone'] } }, limit: 2 }]);
		expect(episode?.chapters.map((c) => c.image?.url)).toEqual(['/media/one.jpg', undefined, undefined]);
	});

	it('fetches every one of a long list, never more at once than D1 takes', async () => {
		const chapters = Array.from({ length: 200 }, (_, i) => ({ start: String(i), title: '', image: `m${i}` }));
		const sizes: number[] = [];
		const cms = {
			findGlobal: async () => ({ title: 'Show', hosts: [] }),
			find: async (_: unknown, slug: string, args: { where: { id: { in: string[] } } }) => {
				if (slug === 'episodes') return { docs: [{ ...pictured, chapters }] };
				const ids = args.where.id.in;
				sizes.push(ids.length);
				return { docs: ids.map((id) => ({ id, url: `/media/${id}.jpg`, alt: '' })) };
			}
		} as unknown as CMS;
		const episode = await getEpisode({ cms }, 'the-crowd');
		expect(episode?.chapters.map((c) => c.image?.url)).toEqual(chapters.map((c) => `/media/${c.image}.jpg`));
		expect(Math.max(...sizes)).toBeLessThan(100);
	});

	it('tells the player there are some, from a list too', () => {
		const show = { title: 'Show', artworkUrl: null } as never;
		expect(toPlayerEpisode(toEpisode(pictured, 'list'), show)?.pictured).toBe(true);
		expect(toPlayerEpisode(toEpisode(doc, 'list'), show)).not.toHaveProperty('pictured');
	});
});

describe('chapter rows', () => {
	it('keep a picture with no title, and drop a row with neither', () => {
		const rows = [{ start: '0:00', title: 'One' }, { start: '0:30', image: 'm1' }, { start: '0:40' }];
		const { chapters } = toEpisode({ ...doc, chapters: rows } as unknown as Doc, 'full');
		expect(chapters.map((c) => [c.start, c.title, c.imageId])).toEqual([[0, 'One', undefined], [30, '', 'm1']]);
	});
});

describe('audio type', () => {
	it('comes from the file name when the upload was recorded without one', () => {
		const audio = (filename: string, mimeType: string) => ({ id: 'a1', filename, url: `/media/k/${filename}`, mimeType, filesize: 10 });
		const type = (filename: string, mimeType: string) => toEpisode({ ...doc, audio: audio(filename, mimeType) } as unknown as Doc, 'list').audio?.mimeType;
		expect(type('one.mp3', 'application/octet-stream')).toBe('audio/mpeg');
		expect(type('one.m4a', 'application/octet-stream')).toBe('audio/mp4');
		expect(type('one.mp3', 'audio/mpeg')).toBe('audio/mpeg');
	});
});
