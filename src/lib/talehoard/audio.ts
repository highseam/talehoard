/**
 * Serve audio from R2 with HTTP range support, streaming and unbuffered.
 *
 * highseam's /media route reads a whole file into memory, which suits images
 * but not a 60 MB episode, and it ignores Range. Podcast apps seek and resume
 * with range requests, so audio gets its own route built on this.
 */
import type { R2Bucket, R2Range } from '@cloudflare/workers-types';
import type { FileStorage } from 'highseam/core/types.js';

export type ParsedRange =
	| { kind: 'none' }
	| { kind: 'invalid' }
	| { kind: 'range'; offset: number; length?: number }
	| { kind: 'suffix'; suffix: number };

/** Parse a single-range `Range: bytes=…` header. Multi-range requests are served in full. */
export function parseRange(header: string | null): ParsedRange {
	if (!header) return { kind: 'none' };
	const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
	if (!match) return header.includes(',') ? { kind: 'none' } : { kind: 'invalid' };
	const [, startText, endText] = match;
	if (startText === '' && endText === '') return { kind: 'invalid' };
	if (startText === '') {
		const suffix = Number(endText);
		return suffix > 0 ? { kind: 'suffix', suffix } : { kind: 'invalid' };
	}
	const offset = Number(startText);
	if (endText === '') return { kind: 'range', offset };
	const end = Number(endText);
	if (end < offset) return { kind: 'invalid' };
	return { kind: 'range', offset, length: end - offset + 1 };
}

/** Resolve a parsed range against a known size. Null means unsatisfiable. */
export function resolveRange(range: ParsedRange, size: number): { start: number; end: number } | null {
	if (range.kind === 'suffix') {
		const length = Math.min(range.suffix, size);
		return length > 0 ? { start: size - length, end: size - 1 } : null;
	}
	if (range.kind === 'range') {
		if (range.offset >= size) return null;
		const end = range.length === undefined ? size - 1 : Math.min(range.offset + range.length - 1, size - 1);
		return { start: range.offset, end };
	}
	return { start: 0, end: size - 1 };
}

function baseHeaders(contentType: string, etag?: string): Headers {
	const headers = new Headers({
		'content-type': contentType,
		'accept-ranges': 'bytes',
		// Keys are unique per upload and never change in place, so apps and
		// browsers may keep a file for good. `private` keeps shared caches out
		// of it, and one in particular: the Cloudflare adapter stores any
		// publicly cacheable GET response in the Cache API and answers repeats
		// from there without running this route. Every request has to reach
		// the route for downloads to be counted.
		'cache-control': 'private, max-age=31536000, immutable'
	});
	if (etag) headers.set('etag', etag);
	return headers;
}

export interface ServeAudioOptions {
	key: string;
	/** R2 binding. Present on Workers and in `vite dev` via the platform proxy. */
	bucket?: R2Bucket;
	/** highseam storage, used only when there is no R2 binding (plain Node dev). */
	storage?: FileStorage;
}

export async function serveAudio(request: Request, options: ServeAudioOptions): Promise<Response> {
	const { key, bucket, storage } = options;
	if (!key || key.includes('..')) return new Response('Not found', { status: 404 });
	const isHead = request.method === 'HEAD';
	const parsed = parseRange(request.headers.get('range'));
	if (parsed.kind === 'invalid') return new Response('Invalid range', { status: 416 });

	if (bucket) {
		const head = await bucket.head(key);
		if (!head) return new Response('Not found', { status: 404 });
		const contentType = head.httpMetadata?.contentType ?? 'application/octet-stream';
		const headers = baseHeaders(contentType, head.httpEtag);

		// The file a client already has: nothing to send.
		if (request.headers.get('if-none-match') === head.httpEtag) {
			return new Response(null, { status: 304, headers });
		}
		// A resume that names a different version of the file gets the whole
		// file, not a slice that would not join up with what it holds.
		const ifRange = request.headers.get('if-range');
		const range: ParsedRange = ifRange && ifRange !== head.httpEtag ? { kind: 'none' } : parsed;

		const resolved = resolveRange(range, head.size);
		if (!resolved) {
			headers.set('content-range', `bytes */${head.size}`);
			return new Response('Range not satisfiable', { status: 416, headers });
		}
		const length = resolved.end - resolved.start + 1;
		headers.set('content-length', String(length));
		const partial = range.kind !== 'none';
		if (partial) headers.set('content-range', `bytes ${resolved.start}-${resolved.end}/${head.size}`);
		if (isHead) return new Response(null, { status: partial ? 206 : 200, headers });

		const slice: R2Range = { offset: resolved.start, length };
		const object = await bucket.get(key, partial ? { range: slice } : undefined);
		if (!object) return new Response('Not found', { status: 404 });
		return new Response(object.body as unknown as BodyInit, { status: partial ? 206 : 200, headers });
	}

	if (storage) {
		const file = await storage.get(key);
		if (!file) return new Response('Not found', { status: 404 });
		const size = file.bytes.byteLength;
		const headers = baseHeaders(file.contentType);
		const resolved = resolveRange(parsed, size);
		if (!resolved) {
			headers.set('content-range', `bytes */${size}`);
			return new Response('Range not satisfiable', { status: 416, headers });
		}
		const partial = parsed.kind !== 'none';
		const body = file.bytes.subarray(resolved.start, resolved.end + 1);
		headers.set('content-length', String(body.byteLength));
		if (partial) headers.set('content-range', `bytes ${resolved.start}-${resolved.end}/${size}`);
		return new Response(isHead ? null : (body as unknown as BodyInit), { status: partial ? 206 : 200, headers });
	}

	return new Response('No file storage configured', { status: 404 });
}

/** A range reader over R2 or highseam storage, for probing file headers. */
export function rangeReader(options: ServeAudioOptions): (start: number, length: number) => Promise<Uint8Array> {
	const { key, bucket, storage } = options;
	return async (start, length) => {
		if (bucket) {
			const object = await bucket.get(key, { range: { offset: start, length } });
			return object ? new Uint8Array(await object.arrayBuffer()) : new Uint8Array();
		}
		const file = await storage?.get(key);
		return file ? file.bytes.subarray(start, start + length) : new Uint8Array();
	};
}
