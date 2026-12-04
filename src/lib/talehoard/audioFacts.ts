/**
 * What an editor wants to know about an audio file before it goes out:
 * how long, how big, and how it was encoded. Read from the file's first
 * few kilobytes, never the whole of it.
 */
import type { Doc } from 'highseam/core/types.js';
import { rangeReader } from './audio';
import { storageKey, type Stores } from './load';
import { probeMp3 } from './mp3';

export interface AudioFacts {
	/** Where the admin plays it from. Not the public audio route, so listening here is never counted as a download. */
	url: string;
	/** The file is at another host (an imported episode that has not been moved). */
	remote: boolean;
	filename: string;
	type: string;
	bytes: number;
	/** Seconds. */
	duration: number | null;
	/** Average over the whole file, from its size and length. */
	bitrateKbps: number | null;
	sampleRate: number | null;
	channels: 1 | 2 | null;
	/** Bytes of ID3v2 tag before the audio; 0 when the file has none. Null when not an MP3. */
	tagBytes: number | null;
}

const text = (value: unknown) => (typeof value === 'string' ? value : '');

/** Average bitrate, to the nearest kbps. */
export function averageBitrate(bytes: number, tagBytes: number, seconds: number | null): number | null {
	if (!seconds || seconds <= 0 || bytes <= tagBytes) return null;
	return Math.round(((bytes - tagBytes) * 8) / seconds / 1000);
}

/** Facts about a file in the audio collection. Null when the document has no file. */
export async function audioFacts(st: Stores, doc: Doc): Promise<AudioFacts | null> {
	const key = storageKey(doc);
	if (!key) return null;
	const bytes = Number(doc.filesize) || 0;
	const facts: AudioFacts = {
		url: `/media/${key}`,
		remote: false,
		filename: text(doc.filename) || key.split('/').pop() || key,
		type: text(doc.mimeType) || 'audio/mpeg',
		bytes,
		duration: typeof doc.duration === 'number' && doc.duration > 0 ? doc.duration : null,
		bitrateKbps: null,
		sampleRate: null,
		channels: null,
		tagBytes: null
	};
	if (!bytes || !/mpeg|mp3/i.test(facts.type)) return facts;
	try {
		const info = await probeMp3(rangeReader({ key, bucket: st.bucket, storage: st.cms.storage }), bytes);
		if (info) {
			facts.duration ??= Math.round(info.durationSeconds * 10) / 10;
			facts.sampleRate = info.sampleRate;
			facts.channels = info.channels;
			facts.tagBytes = info.audioStart;
			facts.bitrateKbps = averageBitrate(bytes, info.audioStart, facts.duration);
		}
	} catch (err) {
		// The facts are a courtesy; the page still loads without them.
		console.warn('[talehoard] could not read audio details', key, err);
	}
	return facts;
}

/** The audio of an episode as its editor sees it: the file stored here, or the address at another host. */
export async function episodeAudioFacts(st: Stores, episode: Doc, user: Doc | null): Promise<AudioFacts | null> {
	const ref = episode.audio;
	const id = typeof ref === 'string' ? ref : ref && typeof ref === 'object' ? String((ref as Doc).id ?? '') : '';
	if (id) {
		const doc = await st.cms.findByID({ user }, 'audio', id, { depth: 0 }).catch(() => null);
		const facts = doc ? await audioFacts(st, doc) : null;
		if (facts) return facts;
	}
	const address = text(episode.audioUrl).trim();
	if (!/^https?:\/\//i.test(address)) return null;
	const duration = typeof episode.audioDuration === 'number' && episode.audioDuration > 0 ? episode.audioDuration : null;
	const bytes = typeof episode.audioBytes === 'number' && episode.audioBytes > 0 ? episode.audioBytes : 0;
	return {
		url: address,
		remote: true,
		filename: address.split(/[?#]/)[0].split('/').pop() || address,
		type: text(episode.audioType) || 'audio/mpeg',
		bytes,
		duration,
		bitrateKbps: averageBitrate(bytes, 0, duration),
		sampleRate: null,
		channels: null,
		tagBytes: null
	};
}
