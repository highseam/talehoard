/**
 * Server-side glue for the "Draft from audio" page in the admin: who is
 * asking, which episode, where its audio is. Every route under
 * /admin/assist goes through `requireEditor` first.
 */
import { error, type RequestEvent } from '@sveltejs/kit';
import type { Doc } from 'highseam/core/types.js';
import { rangeReader } from '../audio';
import { storageKey } from '../load';
import { id3v2Size, type RangeReader } from '../mp3';
import { isSameSite } from '../stats';
import { parseTime } from '../time';
import { chunkBytesFor, chunkCount, type AudioFile } from './chunks';
import type { AiEnv } from './providers';

export interface AssistAudio extends AudioFile {
	key: string;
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
}

const asDoc = (value: unknown): Doc | null =>
	value && typeof value === 'object' && 'id' in value ? (value as Doc) : null;
const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/** Only someone logged in to the admin, and only from the admin's own pages. */
export function requireEditor(event: RequestEvent): Doc {
	const user = event.locals.user;
	if (!user) error(401, 'Log in to the admin first.');
	if (event.request.method !== 'GET' && !isSameSite(event.request.headers, event.url.origin)) {
		error(403, 'This can only be done from the admin.');
	}
	return user;
}

/** The AI settings the Worker was started with. */
export function aiEnv(event: RequestEvent): AiEnv | undefined {
	return event.platform?.env;
}

export function audioReader(event: RequestEvent, key: string): RangeReader {
	return rangeReader({ key, bucket: event.platform?.env?.BUCKET, storage: event.locals.cms.storage });
}

/** The episode as its editor sees it: the open draft when there is one. */
export async function loadAssistEpisode(event: RequestEvent, id: string): Promise<AssistEpisode> {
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
		if (audioStart === null && mp3 && size > 0) audioStart = id3v2Size(await audioReader(event, key)(0, 10));
		const file = { size, audioStart: audioStart ?? 0 };
		const duration = typeof upload.duration === 'number' && upload.duration > 0 ? upload.duration : null;
		const chunkBytes = chunkBytesFor(file, duration);
		audio = {
			...file,
			key,
			filename: text(upload.filename) || 'audio',
			duration,
			mp3,
			chunkBytes,
			chunks: mp3 && size > 0 ? chunkCount(file, chunkBytes) : 0
		};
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
		audio
	};
}
