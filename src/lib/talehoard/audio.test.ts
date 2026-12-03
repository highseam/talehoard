import { describe, expect, it } from 'vitest';
import { parseRange, resolveRange, serveAudio } from './audio';
import type { R2Bucket } from '@cloudflare/workers-types';
import type { FileStorage } from 'highseam/core/types.js';

const bytes = new Uint8Array(1000).map((_, i) => i % 256);
const storage: FileStorage = {
	name: 'test',
	put: async () => {},
	get: async (key) => (key === 'a.mp3' ? { bytes, contentType: 'audio/mpeg' } : null),
	delete: async () => {}
};

function request(range?: string, method = 'GET'): Request {
	return new Request('https://example.com/audio/a.mp3', { method, headers: range ? { range } : {} });
}

describe('parseRange', () => {
	it('parses the three single-range forms', () => {
		expect(parseRange('bytes=0-99')).toEqual({ kind: 'range', offset: 0, length: 100 });
		expect(parseRange('bytes=500-')).toEqual({ kind: 'range', offset: 500 });
		expect(parseRange('bytes=-200')).toEqual({ kind: 'suffix', suffix: 200 });
	});

	it('treats a missing or multi-range header as a full request', () => {
		expect(parseRange(null)).toEqual({ kind: 'none' });
		expect(parseRange('bytes=0-1, 5-9')).toEqual({ kind: 'none' });
	});

	it('rejects malformed and inverted ranges', () => {
		expect(parseRange('bytes=-')).toEqual({ kind: 'invalid' });
		expect(parseRange('bytes=9-5')).toEqual({ kind: 'invalid' });
		expect(parseRange('items=0-5')).toEqual({ kind: 'invalid' });
	});
});

describe('resolveRange', () => {
	it('clamps to the file and rejects ranges past the end', () => {
		expect(resolveRange({ kind: 'range', offset: 900, length: 500 }, 1000)).toEqual({ start: 900, end: 999 });
		expect(resolveRange({ kind: 'suffix', suffix: 5000 }, 1000)).toEqual({ start: 0, end: 999 });
		expect(resolveRange({ kind: 'range', offset: 1000 }, 1000)).toBeNull();
	});
});

describe('serveAudio', () => {
	it('serves the whole file with range support advertised', async () => {
		const response = await serveAudio(request(), { key: 'a.mp3', storage });
		expect(response.status).toBe(200);
		expect(response.headers.get('accept-ranges')).toBe('bytes');
		expect(response.headers.get('content-length')).toBe('1000');
		expect((await response.arrayBuffer()).byteLength).toBe(1000);
	});

	it('serves a partial range with Content-Range', async () => {
		const response = await serveAudio(request('bytes=100-199'), { key: 'a.mp3', storage });
		expect(response.status).toBe(206);
		expect(response.headers.get('content-range')).toBe('bytes 100-199/1000');
		const body = new Uint8Array(await response.arrayBuffer());
		expect(body.byteLength).toBe(100);
		expect(body[0]).toBe(100);
	});

	it('serves a suffix range', async () => {
		const response = await serveAudio(request('bytes=-10'), { key: 'a.mp3', storage });
		expect(response.status).toBe(206);
		expect(response.headers.get('content-range')).toBe('bytes 990-999/1000');
	});

	it('answers HEAD without a body', async () => {
		const response = await serveAudio(request(undefined, 'HEAD'), { key: 'a.mp3', storage });
		expect(response.status).toBe(200);
		expect(response.headers.get('content-length')).toBe('1000');
		expect((await response.arrayBuffer()).byteLength).toBe(0);
	});

	it('returns 416 past the end and 404 for unknown or unsafe keys', async () => {
		const past = await serveAudio(request('bytes=5000-'), { key: 'a.mp3', storage });
		expect(past.status).toBe(416);
		expect(past.headers.get('content-range')).toBe('bytes */1000');
		expect((await serveAudio(request(), { key: 'missing.mp3', storage })).status).toBe(404);
		expect((await serveAudio(request(), { key: '../secret', storage })).status).toBe(404);
	});
});

/** The slice of the R2 API serveAudio uses, over an in-memory file. */
function fakeBucket(calls: Array<{ offset: number; length: number } | undefined> = []): R2Bucket {
	const meta = { size: bytes.byteLength, httpEtag: '"abc123"', httpMetadata: { contentType: 'audio/mpeg' } };
	return {
		head: async (key: string) => (key === 'a.mp3' ? meta : null),
		get: async (key: string, options?: { range?: { offset: number; length: number } }) => {
			if (key !== 'a.mp3') return null;
			calls.push(options?.range);
			const { offset, length } = options?.range ?? { offset: 0, length: bytes.byteLength };
			return { ...meta, body: new Blob([bytes.subarray(offset, offset + length)]).stream() };
		}
	} as unknown as R2Bucket;
}

function conditional(headers: Record<string, string>): Request {
	return new Request('https://example.com/audio/a.mp3', { headers });
}

describe('serveAudio from R2', () => {
	it('streams the whole object with its ETag', async () => {
		const response = await serveAudio(request(), { key: 'a.mp3', bucket: fakeBucket() });
		expect(response.status).toBe(200);
		expect(response.headers.get('etag')).toBe('"abc123"');
		expect(response.headers.get('content-type')).toBe('audio/mpeg');
		expect((await response.arrayBuffer()).byteLength).toBe(1000);
	});

	it('asks R2 for only the requested bytes', async () => {
		const calls: Array<{ offset: number; length: number } | undefined> = [];
		const response = await serveAudio(request('bytes=100-199'), { key: 'a.mp3', bucket: fakeBucket(calls) });
		expect(response.status).toBe(206);
		expect(response.headers.get('content-range')).toBe('bytes 100-199/1000');
		expect(calls).toEqual([{ offset: 100, length: 100 }]);
		expect(new Uint8Array(await response.arrayBuffer())[0]).toBe(100);
	});

	it('answers 304 when the client already has the file', async () => {
		const calls: Array<{ offset: number; length: number } | undefined> = [];
		const response = await serveAudio(conditional({ 'if-none-match': '"abc123"' }), {
			key: 'a.mp3',
			bucket: fakeBucket(calls)
		});
		expect(response.status).toBe(304);
		expect(calls).toEqual([]);
	});

	it('honours If-Range: a matching tag resumes, a stale one restarts', async () => {
		const resume = await serveAudio(conditional({ range: 'bytes=500-', 'if-range': '"abc123"' }), {
			key: 'a.mp3',
			bucket: fakeBucket()
		});
		expect(resume.status).toBe(206);
		expect(resume.headers.get('content-range')).toBe('bytes 500-999/1000');

		const restart = await serveAudio(conditional({ range: 'bytes=500-', 'if-range': '"old"' }), {
			key: 'a.mp3',
			bucket: fakeBucket()
		});
		expect(restart.status).toBe(200);
		expect(restart.headers.get('content-length')).toBe('1000');
	});

	it('returns 404 for a missing object and 416 past the end', async () => {
		expect((await serveAudio(request(), { key: 'missing.mp3', bucket: fakeBucket() })).status).toBe(404);
		expect((await serveAudio(request('bytes=5000-'), { key: 'a.mp3', bucket: fakeBucket() })).status).toBe(416);
	});
});
