/**
 * The second half of a move: copying an imported show's audio and covers
 * out of the old host and into this site's own storage, then pointing
 * listeners at the feed here.
 *
 * One episode per request. The Worker fetches the file from where the
 * episode points and passes it to R2 in pieces as it arrives, so a file is
 * never held whole in memory and its size need not be known beforehand
 * (some hosts do not say). When the file is in, the episode is pointed at
 * it; the old address stays on the episode as a record of where it came
 * from, and is used again only if the file here is removed.
 */
import { error, type RequestEvent } from '@sveltejs/kit';
import type { R2Bucket } from '@cloudflare/workers-types';
import { APIError, ValidationError, type Doc } from 'highseam/core/types.js';
import { slugify } from '../preset';
import { MAX_UPLOAD_BYTES, PART_BYTES, safeName } from '../upload';
import { recordUpload, uploadBucket } from '../uploadServer';
import { audioTypeFor } from './rss';
import { fetchBytes, FetchProblem, publicUrl } from './server';

export { saveShow } from './server';

const AGENT = 'Talehoard feed import';
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const IMAGE_EXTENSIONS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
/** The id an upload or relationship field holds, populated or not. */
export const refId = (value: unknown): string | null =>
	typeof value === 'string' && value ? value : value && typeof value === 'object' && 'id' in value ? String((value as Doc).id) : null;

/**
 * Pass a stream into R2 as a multipart upload. R2 wants every piece but the
 * last to be the same size, so bytes are gathered until a piece is full.
 * Returns how many bytes went in. Leaves nothing behind when it fails.
 */
export async function streamToBucket(
	bucket: R2Bucket,
	key: string,
	body: ReadableStream<Uint8Array>,
	contentType: string,
	limits: { partBytes?: number; maxBytes?: number } = {}
): Promise<number> {
	const partBytes = limits.partBytes ?? PART_BYTES;
	const maxBytes = limits.maxBytes ?? MAX_UPLOAD_BYTES;
	const upload = await bucket.createMultipartUpload(key, { httpMetadata: { contentType } });
	const reader = body.getReader();
	try {
		const parts = [];
		let piece = new Uint8Array(partBytes);
		let filled = 0;
		let total = 0;
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			total += value.byteLength;
			if (total > maxBytes) throw new FetchProblem('That file is bigger than this site accepts.');
			let offset = 0;
			while (offset < value.byteLength) {
				const take = Math.min(partBytes - filled, value.byteLength - offset);
				piece.set(value.subarray(offset, offset + take), filled);
				filled += take;
				offset += take;
				if (filled === partBytes) {
					parts.push(await upload.uploadPart(parts.length + 1, piece));
					piece = new Uint8Array(partBytes);
					filled = 0;
				}
			}
		}
		if (total === 0) throw new FetchProblem('The old host sent an empty file.');
		if (filled > 0) parts.push(await upload.uploadPart(parts.length + 1, piece.subarray(0, filled)));
		await upload.complete(parts);
		return total;
	} catch (err) {
		await reader.cancel().catch(() => {});
		await upload.abort().catch(() => {});
		throw err;
	}
}

/** A file name for the copy, from the address the audio finally came from. */
export function audioFileName(url: string, slug: string, type: string): string {
	let name = '';
	try {
		name = decodeURIComponent(new URL(url).pathname.split('/').pop() ?? '');
	} catch {
		// An address that cannot be read still gets a name, below.
	}
	if (/\.(mp3|m4a|m4b|aac|ogg|oga|opus|wav|flac)$/i.test(name)) return safeName(name);
	const extension = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : type.includes('wav') ? 'wav' : 'mp3';
	return safeName(`${slug || 'episode'}.${extension}`);
}

/** What a response's content type says the file is: audio we can take, or the reason it is not. */
export function audioResponseType(header: string | null, url: string, fallback: string): { type: string } | { problem: string } {
	const stated = (header ?? '').split(';')[0].trim().toLowerCase();
	if (/^(audio|video)\//.test(stated)) return { type: stated === 'audio/mp3' ? 'audio/mpeg' : stated };
	// A sign-in page, an error page or a feed: whatever it is, it is not the episode.
	if (/^(text\/|application\/(json|xml|xhtml|rss))/.test(stated)) return { problem: 'The old address answered with a web page, not audio.' };
	return { type: audioTypeFor(fallback, url) };
}

export interface MoveCandidate {
	id: string;
	title: string;
	/** Bytes as the old feed stated them; 0 when it did not say. */
	bytes: number;
	cover: boolean;
}

/** An episode that still plays from another host: an address, and no file here. */
export function candidate(doc: Doc): MoveCandidate | null {
	if (doc.source === 'external' || refId(doc.audio) || !publicUrl(doc.audioUrl)) return null;
	return {
		id: String(doc.id),
		title: text(doc.title) || 'Untitled',
		bytes: typeof doc.audioBytes === 'number' && doc.audioBytes > 0 ? doc.audioBytes : 0,
		cover: !refId(doc.cover) && Boolean(publicUrl(doc.coverUrl))
	};
}

/** Copy an image into this site's media. Null when it cannot be had or is not a kind we keep. */
export async function copyImage(event: RequestEvent, address: unknown, name: string, alt: string): Promise<string | null> {
	const target = publicUrl(address);
	if (!target) return null;
	try {
		const file = await fetchBytes(target, { maxBytes: MAX_IMAGE_BYTES, timeoutMs: 20_000, accept: 'image/*' });
		const extension = IMAGE_EXTENSIONS[file.type];
		if (!extension) return null;
		const { doc } = await event.locals.cms.importMedia({ user: event.locals.user }, 'media', {
			file: new File([file.bytes as BlobPart], `${slugify(name) || 'image'}.${extension}`, { type: file.type }),
			data: { alt }
		});
		return String(doc.id);
	} catch (err) {
		console.warn('[talehoard] could not copy image', String(address), err instanceof Error ? err.message : err);
		return null;
	}
}

export interface MoveResult {
	status: 'moved' | 'skipped' | 'failed';
	/** Bytes of audio copied. */
	bytes?: number;
	cover?: boolean;
	message?: string;
}

/**
 * Point an episode at files that are now stored here.
 *
 * Written straight to the document, not through a publish or a draft save:
 * a move must not publish a draft, bury one that is open, or add a row of
 * history to a thousand episodes. An open draft is a copy of the episode,
 * so it is given the same change, or publishing it later would undo the move.
 */
async function attach(event: RequestEvent, id: string, fields: { audio?: string; cover?: string }): Promise<void> {
	const { cms, user } = event.locals;
	await cms.db.update('episodes', id, fields);
	const draft = await cms.findByID({ user }, 'episodes', id, { draft: true, depth: 0 }).catch(() => null);
	const behind = draft && Object.entries(fields).some(([key, value]) => refId(draft[key]) !== value);
	if (behind) await cms.update({ user }, 'episodes', id, fields, { draft: true, depth: 0 });
}

/** Move one episode's audio (and, if asked, its cover) into this site's storage. */
export async function moveEpisode(event: RequestEvent, id: string, options: { covers: boolean }): Promise<MoveResult> {
	const { cms, user } = event.locals;
	const bucket = uploadBucket(event);
	let doc: Doc;
	try {
		doc = await cms.findByID({ user }, 'episodes', id, { depth: 0 });
	} catch {
		error(404, 'No such episode.');
	}
	const todo = candidate(doc);
	if (!todo) return { status: 'skipped' };

	const address = publicUrl(doc.audioUrl)!;
	let response: Response;
	try {
		response = await fetch(address, {
			headers: { accept: 'audio/*, */*;q=0.5', 'user-agent': AGENT },
			redirect: 'follow',
			signal: AbortSignal.timeout(10 * 60_000)
		});
	} catch {
		return { status: 'failed', message: `Could not reach ${address.host}.` };
	}
	if (!response.ok || !response.body) {
		await response.body?.cancel().catch(() => {});
		return { status: 'failed', message: `${address.host} answered ${response.status}.` };
	}
	const kind = audioResponseType(response.headers.get('content-type'), response.url || address.toString(), text(doc.audioType));
	if ('problem' in kind) {
		await response.body.cancel().catch(() => {});
		return { status: 'failed', message: kind.problem };
	}

	const key = `${crypto.randomUUID()}/${audioFileName(response.url || address.toString(), text(doc.slug), kind.type)}`;
	let bytes: number;
	try {
		bytes = await streamToBucket(bucket, key, response.body as ReadableStream<Uint8Array>, kind.type);
	} catch (err) {
		if (err instanceof FetchProblem) return { status: 'failed', message: err.message };
		console.error('[talehoard] move failed for', id, err);
		return { status: 'failed', message: 'The copy was cut off part way. Try again.' };
	}

	try {
		const audio = await recordUpload(event, { key, size: bytes, type: kind.type });
		const fields: { audio: string; cover?: string } = { audio: audio.id };
		if (options.covers && todo.cover) {
			const cover = await copyImage(event, doc.coverUrl, `${text(doc.slug) || 'episode'}-cover`, `${todo.title} cover art`);
			if (cover) fields.cover = cover;
		}
		await attach(event, id, fields);
		return { status: 'moved', bytes, cover: Boolean(fields.cover) };
	} catch (err) {
		// The file is in storage but the episode does not point at it. Take it out again.
		await bucket.delete(key).catch(() => {});
		if (err instanceof ValidationError || err instanceof APIError) return { status: 'failed', message: err.message };
		console.error('[talehoard] move failed for', id, err);
		return { status: 'failed', message: 'The file was copied but could not be attached. Try again.' };
	}
}

// --- Pointing listeners here ------------------------------------------------

export type RedirectState =
	/** The old address answers with a permanent redirect to the feed here. */
	| 'moved'
	/** It redirects here, but as a temporary one: apps will keep asking the old address. */
	| 'temporary'
	/** It redirects somewhere else. */
	| 'elsewhere'
	/** It still serves the old feed. */
	| 'not-yet'
	| 'unreachable';

export interface Hop {
	status: number;
	location: string | null;
}

const sameFeed = (a: string, b: string) => {
	try {
		const [x, y] = [new URL(a), new URL(b)];
		return x.host === y.host && x.pathname.replace(/\/+$/, '') === y.pathname.replace(/\/+$/, '');
	} catch {
		return false;
	}
};

/** What a chain of answers from the old feed address amounts to. */
export function redirectState(hops: Hop[], feedUrl: string): RedirectState {
	if (!hops.length) return 'unreachable';
	let permanent = true;
	for (const hop of hops) {
		if (hop.status >= 300 && hop.status < 400 && hop.location) {
			if (hop.status !== 301 && hop.status !== 308) permanent = false;
			if (sameFeed(hop.location, feedUrl)) return permanent ? 'moved' : 'temporary';
			continue;
		}
		// Past the first answer we have already been sent away from the old address.
		if (hop !== hops[0]) return 'elsewhere';
		return hop.status >= 200 && hop.status < 300 ? 'not-yet' : 'unreachable';
	}
	return 'elsewhere';
}

/** Ask the old feed address where it sends people now, following up to five redirects by hand. */
export async function checkRedirect(oldFeed: string, feedUrl: string, doFetch: typeof fetch = fetch): Promise<{ state: RedirectState; lands: string | null }> {
	const hops: Hop[] = [];
	let next = publicUrl(oldFeed);
	let lands: string | null = null;
	for (let i = 0; next && i < 5; i++) {
		let response: Response;
		try {
			response = await doFetch(next, { headers: { 'user-agent': AGENT }, redirect: 'manual', signal: AbortSignal.timeout(15_000) });
		} catch {
			break;
		}
		await response.body?.cancel().catch(() => {});
		const location = response.headers.get('location');
		const target = location ? new URL(location, next).toString() : null;
		hops.push({ status: response.status, location: target });
		lands = target ?? next.toString();
		if (!target || response.status < 300 || response.status >= 400 || sameFeed(target, feedUrl)) break;
		next = publicUrl(target);
	}
	return { state: redirectState(hops, feedUrl), lands };
}
