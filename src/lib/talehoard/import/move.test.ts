import { describe, expect, it } from 'vitest';
import type { R2Bucket } from '@cloudflare/workers-types';
import type { Doc } from 'highseam/core/types.js';
import { audioFileName, audioResponseType, candidate, checkRedirect, redirectState, refId, streamToBucket } from './move';

/** A stand-in for an R2 bucket that keeps what a multipart upload is given. */
function fakeBucket() {
	const state = { parts: [] as number[], bytes: new Uint8Array(), completed: false, aborted: false, contentType: '' };
	const bucket = {
		createMultipartUpload: async (_key: string, options: { httpMetadata: { contentType: string } }) => {
			state.contentType = options.httpMetadata.contentType;
			const pieces: Uint8Array[] = [];
			return {
				uploadPart: async (partNumber: number, data: Uint8Array) => {
					pieces[partNumber - 1] = data.slice();
					state.parts.push(data.byteLength);
					return { partNumber, etag: `etag-${partNumber}` };
				},
				complete: async () => {
					state.completed = true;
					state.bytes = new Uint8Array(pieces.reduce((sum, p) => sum + p.byteLength, 0));
					let offset = 0;
					for (const piece of pieces) {
						state.bytes.set(piece, offset);
						offset += piece.byteLength;
					}
				},
				abort: async () => {
					state.aborted = true;
				}
			};
		}
	} as unknown as R2Bucket;
	return { bucket, state };
}

/** A stream of `total` bytes (each byte its own position, mod 251) handed over in uneven chunks. */
function stream(total: number, chunk: number): ReadableStream<Uint8Array> {
	let sent = 0;
	return new ReadableStream({
		pull(controller) {
			if (sent >= total) return controller.close();
			const size = Math.min(total - sent, chunk + (sent % 7));
			controller.enqueue(Uint8Array.from({ length: size }, (_, i) => (sent + i) % 251));
			sent += size;
		}
	});
}

describe('streamToBucket', () => {
	it('cuts a stream into equal pieces with a shorter last one, in order', async () => {
		const { bucket, state } = fakeBucket();
		const bytes = await streamToBucket(bucket, 'k/a.mp3', stream(2500, 300), 'audio/mpeg', { partBytes: 1000 });
		expect(bytes).toBe(2500);
		expect(state.parts).toEqual([1000, 1000, 500]);
		expect(state.completed).toBe(true);
		expect(state.contentType).toBe('audio/mpeg');
		expect(state.bytes.every((value, i) => value === i % 251)).toBe(true);
	});

	it('sends no empty last piece when the file ends on a boundary, and copes with one small file', async () => {
		const even = fakeBucket();
		await streamToBucket(even.bucket, 'k/a.mp3', stream(2000, 999), 'audio/mpeg', { partBytes: 1000 });
		expect(even.state.parts).toEqual([1000, 1000]);
		const small = fakeBucket();
		expect(await streamToBucket(small.bucket, 'k/a.mp3', stream(10, 4), 'audio/mpeg', { partBytes: 1000 })).toBe(10);
		expect(small.state.parts).toEqual([10]);
	});

	it('abandons the upload when the file is empty, too big, or the stream breaks', async () => {
		const empty = fakeBucket();
		await expect(streamToBucket(empty.bucket, 'k/a.mp3', stream(0, 10), 'audio/mpeg')).rejects.toThrow('empty file');
		expect(empty.state).toMatchObject({ aborted: true, completed: false });

		const big = fakeBucket();
		await expect(streamToBucket(big.bucket, 'k/a.mp3', stream(5000, 500), 'audio/mpeg', { partBytes: 1000, maxBytes: 3000 })).rejects.toThrow('bigger');
		expect(big.state).toMatchObject({ aborted: true, completed: false });

		const broken = fakeBucket();
		let sent = 0;
		const failing = new ReadableStream<Uint8Array>({
			pull(controller) {
				if (sent++ < 2) controller.enqueue(new Uint8Array(600));
				else controller.error(new Error('connection reset'));
			}
		});
		await expect(streamToBucket(broken.bucket, 'k/a.mp3', failing, 'audio/mpeg', { partBytes: 1000 })).rejects.toThrow('connection reset');
		expect(broken.state).toMatchObject({ aborted: true, completed: false });
	});
});

describe('audioFileName', () => {
	it('keeps the old file name when it has one', () => {
		expect(audioFileName('https://media.oldhost.example/42/1001-the%20first%20pot.mp3?updated=1', 'the-first-pot', 'audio/mpeg')).toBe(
			'1001-the_first_pot.mp3'
		);
	});

	it('names the file after the episode when the address has no file name', () => {
		expect(audioFileName('https://media.oldhost.example/play/8f2a', 'the-first-pot', 'audio/mpeg')).toBe('the-first-pot.mp3');
		expect(audioFileName('https://media.oldhost.example/play/8f2a', '', 'audio/mp4')).toBe('episode.m4a');
		expect(audioFileName('not a url', 'x', 'audio/ogg')).toBe('x.ogg');
	});
});

describe('audioResponseType', () => {
	it('takes audio, and treats an unlabelled download as what the feed said it was', () => {
		expect(audioResponseType('audio/mpeg', 'https://e.com/a', '')).toEqual({ type: 'audio/mpeg' });
		expect(audioResponseType('audio/mp3; charset=binary', 'https://e.com/a', '')).toEqual({ type: 'audio/mpeg' });
		expect(audioResponseType('application/octet-stream', 'https://e.com/a.m4a', '')).toEqual({ type: 'audio/mp4' });
		expect(audioResponseType(null, 'https://e.com/a', 'audio/ogg')).toEqual({ type: 'audio/ogg' });
	});

	it('refuses a web page served where the audio should be', () => {
		expect(audioResponseType('text/html; charset=utf-8', 'https://e.com/a.mp3', 'audio/mpeg')).toHaveProperty('problem');
		expect(audioResponseType('application/json', 'https://e.com/a.mp3', 'audio/mpeg')).toHaveProperty('problem');
	});
});

describe('candidate', () => {
	const doc = (fields: Record<string, unknown>) => ({ id: 'e1', title: 'The first pot', ...fields }) as Doc;

	it('is an episode with an address and no file here', () => {
		expect(candidate(doc({ audioUrl: 'https://media.oldhost.example/a.mp3', audioBytes: 500, coverUrl: 'https://img.example.com/a.jpg' }))).toEqual({
			id: 'e1',
			title: 'The first pot',
			bytes: 500,
			cover: true
		});
	});

	it('is not one that already has a file, has no usable address, or is someone else\'s show', () => {
		expect(candidate(doc({ audioUrl: 'https://media.oldhost.example/a.mp3', audio: 'a1' }))).toBeNull();
		expect(candidate(doc({ audioUrl: 'https://media.oldhost.example/a.mp3', audio: { id: 'a1' } }))).toBeNull();
		expect(candidate(doc({ audioUrl: '' }))).toBeNull();
		expect(candidate(doc({ audioUrl: 'http://127.0.0.1/a.mp3' }))).toBeNull();
		expect(candidate(doc({ audioUrl: 'https://media.oldhost.example/a.mp3', source: 'external' }))).toBeNull();
	});

	it('does not ask for a cover that is already here', () => {
		expect(candidate(doc({ audioUrl: 'https://media.oldhost.example/a.mp3', coverUrl: 'https://img.example.com/a.jpg', cover: 'm1' }))?.cover).toBe(false);
	});
});

describe('refId', () => {
	it('reads an id from a bare id or a populated document', () => {
		expect(refId('a1')).toBe('a1');
		expect(refId({ id: 'a1', url: '/media/x' })).toBe('a1');
		expect(refId('')).toBeNull();
		expect(refId(null)).toBeNull();
	});
});

const FEED = 'https://kettleandclock.example/feed.xml';

describe('redirectState', () => {
	it('is moved when the old address redirects here for good', () => {
		expect(redirectState([{ status: 301, location: FEED }], FEED)).toBe('moved');
		expect(redirectState([{ status: 308, location: `${FEED}/` }], FEED)).toBe('moved');
		expect(
			redirectState(
				[
					{ status: 301, location: 'https://feeds.oldhost.example/v2/42.rss' },
					{ status: 301, location: FEED }
				],
				FEED
			)
		).toBe('moved');
	});

	it('is temporary when any step on the way is', () => {
		expect(redirectState([{ status: 302, location: FEED }], FEED)).toBe('temporary');
		expect(
			redirectState(
				[
					{ status: 307, location: 'https://feeds.oldhost.example/v2/42.rss' },
					{ status: 301, location: FEED }
				],
				FEED
			)
		).toBe('temporary');
	});

	it('is not yet while the old feed is still served', () => {
		expect(redirectState([{ status: 200, location: null }], FEED)).toBe('not-yet');
	});

	it('is elsewhere when it leads to another address', () => {
		expect(
			redirectState(
				[
					{ status: 301, location: 'https://another.example/feed.xml' },
					{ status: 200, location: null }
				],
				FEED
			)
		).toBe('elsewhere');
		expect(redirectState([{ status: 301, location: 'https://kettleandclock.example/other.xml' }], FEED)).toBe('elsewhere');
		expect(
			redirectState(
				[
					{ status: 301, location: 'https://another.example/gone.xml' },
					{ status: 404, location: null }
				],
				FEED
			)
		).toBe('elsewhere');
	});

	it('is unreachable when nothing useful answers', () => {
		expect(redirectState([], FEED)).toBe('unreachable');
		expect(redirectState([{ status: 404, location: null }], FEED)).toBe('unreachable');
		expect(redirectState([{ status: 503, location: null }], FEED)).toBe('unreachable');
	});
});

describe('checkRedirect', () => {
	const answers = (map: Record<string, { status: number; location?: string }>) =>
		(async (input: URL | string) => {
			const answer = map[String(input)];
			if (!answer) throw new TypeError('fetch failed');
			return new Response(null, { status: answer.status, headers: answer.location ? { location: answer.location } : {} });
		}) as unknown as typeof fetch;

	it('follows the chain by hand and reports where it lands', async () => {
		const doFetch = answers({
			'https://feeds.oldhost.example/42.rss': { status: 301, location: '/v2/42.rss' },
			'https://feeds.oldhost.example/v2/42.rss': { status: 301, location: FEED }
		});
		expect(await checkRedirect('https://feeds.oldhost.example/42.rss', FEED, doFetch)).toEqual({ state: 'moved', lands: FEED });
	});

	it('reports a feed that has not been redirected, and one that cannot be reached', async () => {
		const still = answers({ 'https://feeds.oldhost.example/42.rss': { status: 200 } });
		expect((await checkRedirect('https://feeds.oldhost.example/42.rss', FEED, still)).state).toBe('not-yet');
		expect((await checkRedirect('https://feeds.oldhost.example/42.rss', FEED, answers({}))).state).toBe('unreachable');
		expect((await checkRedirect('http://localhost/feed', FEED, answers({}))).state).toBe('unreachable');
	});
});
