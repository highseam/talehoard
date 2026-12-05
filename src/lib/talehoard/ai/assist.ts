/**
 * Server-side glue for the "Draft from audio" page in the admin: who is
 * asking, which episode, where its audio is. Every route under
 * /admin/assist goes through `requireEditor` (in editor.ts) first.
 */
import { error, type RequestEvent } from '@sveltejs/kit';
import type { Doc } from 'highseam/core/types.js';
import { rangeReader } from '../audio';
import { requireEditor } from '../editor';
import { publicUrl } from '../import/server';
import { storageKey } from '../load';
import { id3v2Size, type RangeReader } from '../mp3';
import { parseTime } from '../time';
import { chunkBytesFor, chunkCount, type AudioFile } from './chunks';
import type { AiEnv } from './providers';
import { readConnection, withConnection } from './connection';
import { RemoteProblem, remoteReader, remoteStart } from './remote';

export interface AssistAudio extends AudioFile {
	/** Where the file is in this site's storage. Null when it is read from another host. */
	key: string | null;
	/** The address the file is read from at another host. Null when it is stored here. */
	url: string | null;
	filename: string;
	duration: number | null;
	/** Transcription reads MP3 frames, so only MP3 can be cut into pieces. */
	mp3: boolean;
	/** Size of the pieces the file is transcribed in, and how many there are. */
	chunkBytes: number;
	chunks: number;
}

export interface AssistEpisode {
	id: string;
	title: string;
	excerpt: string;
	transcript: string;
	chapters: { start: number; title: string }[];
	people: string[];
	audio: AssistAudio | null;
	/** The audio is at another host (an imported episode), and could not be read from there. */
	remoteAudio: boolean;
	/** Why it could not be read, in words fit to show. */
	remoteProblem: string;
}

/**
 * What a first look at a file at another host found. The page hands it back
 * with each piece it asks for, so the host is asked once, not once a piece.
 */
export interface KnownFile {
	size: number;
	audioStart: number;
}

/** A `KnownFile` from a request body, or null when it is not one. */
export function knownFile(value: unknown): KnownFile | null {
	if (!value || typeof value !== 'object') return null;
	const { size, audioStart } = value as Record<string, unknown>;
	if (!Number.isSafeInteger(size) || !Number.isSafeInteger(audioStart)) return null;
	if ((size as number) <= 0 || (audioStart as number) < 0 || (audioStart as number) >= (size as number)) return null;
	return { size: size as number, audioStart: audioStart as number };
}

const asDoc = (value: unknown): Doc | null =>
	value && typeof value === 'object' && 'id' in value ? (value as Doc) : null;
const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/**
 * The AI settings this request works with: the Worker's environment, with
 * the connection made in the admin filling what the environment leaves unset.
 */
export async function aiEnv(event: RequestEvent): Promise<AiEnv | undefined> {
	const env = event.platform?.env;
	if (!env) return undefined;
	if (!env.DB) return withConnection(env, null);
	return withConnection(env, await readConnection(env.DB, env.CMS_SECRET));
}

/** Reads the episode's audio from wherever it is: this site's storage, or the host it still plays from. */
export function audioReader(event: RequestEvent, audio: Pick<AssistAudio, 'key' | 'url'>): RangeReader {
	const address = audio.key ? null : publicUrl(audio.url);
	if (address) return remoteReader(address);
	return rangeReader({ key: audio.key ?? '', bucket: event.platform?.env?.BUCKET, storage: event.locals.cms.storage });
}

/** The last part of an address's path, as a file name to show. */
function nameFrom(address: URL): string {
	const last = address.pathname.split('/').filter(Boolean).pop() ?? '';
	try {
		return decodeURIComponent(last) || 'audio';
	} catch {
		return last || 'audio';
	}
}

/**
 * The episode as its editor sees it: the open draft when there is one.
 * `known` spares a second look at a file at another host.
 */
export async function loadAssistEpisode(event: RequestEvent, id: string, known: KnownFile | null = null): Promise<AssistEpisode> {
	const user = requireEditor(event);
	const { cms } = event.locals;
	let doc: Doc;
	try {
		doc = await cms.findByID({ user }, 'episodes', id, { draft: true, depth: 1 });
	} catch {
		error(404, 'No such episode.');
	}

	let audio: AssistAudio | null = null;
	const upload = doc.source === 'external' ? null : asDoc(doc.audio);
	const key = storageKey(upload);
	if (upload && key) {
		const size = Number(upload.filesize) || 0;
		const mp3 = /mpeg|mp3/i.test(text(upload.mimeType)) || /\.mp3$/i.test(text(upload.filename));
		let audioStart = typeof upload.audioStart === 'number' ? upload.audioStart : null;
		if (audioStart === null && mp3 && size > 0) audioStart = id3v2Size(await audioReader(event, { key, url: null })(0, 10));
		const file = { size, audioStart: audioStart ?? 0 };
		const duration = typeof upload.duration === 'number' && upload.duration > 0 ? upload.duration : null;
		const chunkBytes = chunkBytesFor(file, duration);
		audio = {
			...file,
			key,
			url: null,
			filename: text(upload.filename) || 'audio',
			duration,
			mp3,
			chunkBytes,
			chunks: mp3 && size > 0 ? chunkCount(file, chunkBytes) : 0
		};
	}

	// An imported episode whose audio has not been moved here: read it where it is.
	const address = !audio && doc.source !== 'external' ? publicUrl(doc.audioUrl) : null;
	let remoteProblem = '';
	if (address) {
		try {
			const stated = text(doc.audioType);
			let mp3 = /mpeg|mp3/i.test(stated) || /\.mp3$/i.test(address.pathname);
			let file: AudioFile | null = known;
			if (!file) {
				const start = await remoteStart(address);
				// A host that leaves the size out of its answer: the old feed stated one.
				const size = start.size ?? Math.round(Number(doc.audioBytes) || 0);
				if (size <= 0) throw new RemoteProblem(`${address.host} does not say how big the file is.`);
				file = { size, audioStart: Math.min(id3v2Size(start.head), size - 1) };
				mp3 ||= /mpeg|mp3/i.test(start.type);
			}
			const length = Number(doc.audioDuration);
			const duration = Number.isFinite(length) && length > 0 ? length : null;
			const chunkBytes = chunkBytesFor(file, duration);
			audio = {
				...file,
				key: null,
				url: address.toString(),
				filename: nameFrom(address),
				duration,
				mp3,
				chunkBytes,
				chunks: mp3 ? chunkCount(file, chunkBytes) : 0
			};
		} catch (err) {
			if (!(err instanceof RemoteProblem)) throw err;
			remoteProblem = err.message;
		}
	}

	const chapters: AssistEpisode['chapters'] = [];
	for (const row of Array.isArray(doc.chapters) ? doc.chapters : []) {
		const start = parseTime(text((row as Doc)?.start));
		const title = text((row as Doc)?.title).trim();
		if (start !== null && title) chapters.push({ start, title });
	}
	const people = [doc.hosts, doc.guests]
		.flatMap((list) => (Array.isArray(list) ? list : []))
		.map((person) => text(asDoc(person)?.name).trim())
		.filter(Boolean);

	return {
		id: String(doc.id),
		title: text(doc.title),
		excerpt: text(doc.excerpt),
		transcript: text(doc.transcript),
		chapters,
		people: [...new Set(people)],
		audio,
		remoteAudio: !audio && Boolean(address),
		remoteProblem
	};
}
