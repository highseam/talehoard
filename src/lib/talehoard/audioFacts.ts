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

/**
 * A draft whose audio is not the audio listeners are getting.
 *
 * Swapping the file on a published episode changes nothing in public until
 * the change is published, and the form gives no sign of that on its own:
 * the old file keeps playing from the feed while the editor listens to the
 * new one. This is what the editor needs to be told.
 */
export interface AudioChange {
	/** What listeners still hear: the published file's name and length. Null when the published episode had no audio. */
	live: { filename: string; duration: number | null } | null;
	/** Parts of the episode written for the old recording, whose times may no longer fit. */
	check: ('chapters' | 'transcript')[];
}

/** The audio an episode document points at, as one comparable value. */
function audioOf(doc: Doc): string {
	const ref = doc.audio;
	const id = typeof ref === 'string' ? ref : ref && typeof ref === 'object' ? String((ref as Doc).id ?? '') : '';
	return id ? `file:${id}` : text(doc.audioUrl).trim() ? `url:${text(doc.audioUrl).trim()}` : '';
}

/**
 * How the draft's audio differs from the published episode's, or null when
 * it does not (or nothing is published yet, so there is nobody to tell apart).
 */
export async function audioChange(st: Stores, live: Doc, draft: Doc, user: Doc | null): Promise<AudioChange | null> {
	if (live._status !== 'published' || audioOf(live) === audioOf(draft)) return null;
	const was = await episodeAudioFacts(st, live, user);
	const check: AudioChange['check'] = [];
	const hasChapters = text(draft.chaptersText).trim() !== '' || (Array.isArray(draft.chapters) && draft.chapters.length > 0);
	if (hasChapters) check.push('chapters');
	if (text(draft.transcript).trim() !== '') check.push('transcript');
	// Nothing to check when the draft has no audio at all: there are no times to be wrong.
	return { live: was ? { filename: was.remote ? new URL(was.url).host : was.filename, duration: was.duration } : null, check: audioOf(draft) ? check : [] };
}
