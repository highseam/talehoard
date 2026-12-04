/**
 * From what a feed says to what gets saved: the fields of an episode and of
 * the show settings. Pure, like the reader, so the choices made here can be
 * tested without a database.
 *
 * Imported episodes keep three things exactly as the feed has them, because
 * podcast apps go by them: the GUID, the release date and the audio
 * address. Audio stays where it is; the episode points at it.
 */
import type { RichTextNode } from 'highseam/core/richtext.js';
import { CATEGORIES, slugify } from '../preset';
import { SUPPORT_LABEL_MAX, supportUrl } from '../support';
import { formatTime, parseTime } from '../time';
import { formatTranscript, parseTranscript, type TranscriptSegment } from '../transcript';
import { clip, firstParagraph, notesFromHtml, plainText } from './html';
import { audioTypeFor, type FeedChapter, type FeedEpisode, type FeedPerson, type FeedShow, type FeedTranscript } from './rss';

export interface ImportOptions {
	/** Publish what is imported straight away. Off: everything arrives as a draft. */
	publish: boolean;
	/** Where an episode has no chapters, make them from timestamps in its show notes. */
	chaptersFromNotes: boolean;
	/** Fetch transcripts and chapter files the feed links to. One or two requests per episode. */
	fetchExtras: boolean;
}

export const DEFAULT_OPTIONS: ImportOptions = { publish: true, chaptersFromNotes: true, fetchExtras: true };

/** The excerpt field's own limit. */
const EXCERPT_MAX = 400;
const MAX_TOPICS = 12;
const MAX_CHAPTERS = 200;

// --- Reading back what the browser sends ------------------------------------
//
// The import page holds the parsed feed and sends episodes back a few at a
// time, so everything below treats that data as untrusted: types are
// checked, lengths capped, addresses must be http(s).

const str = (value: unknown, max: number): string | null => {
	if (typeof value !== 'string') return null;
	const text = value.trim();
	return text ? text.slice(0, max) : null;
};

const url = (value: unknown): string | null => {
	const text = str(value, 2048);
	if (!text || !/^https?:\/\//i.test(text)) return null;
	try {
		return new URL(text).toString();
	} catch {
		return null;
	}
};

const count = (value: unknown, max: number): number | null =>
	typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max ? Math.round(value) : null;

function list<T>(value: unknown, max: number, read: (item: Record<string, unknown>) => T | null): T[] {
	if (!Array.isArray(value)) return [];
	const out: T[] = [];
	for (const item of value.slice(0, max)) {
		const parsed = item && typeof item === 'object' ? read(item as Record<string, unknown>) : null;
		if (parsed !== null) out.push(parsed);
	}
	return out;
}

/** An episode as the import page sends it back, checked. Null when it is not usable. */
export function checkEpisode(raw: unknown): FeedEpisode | null {
	if (!raw || typeof raw !== 'object') return null;
	const r = raw as Record<string, unknown>;
	const audioUrl = url(r.audioUrl);
	const guid = str(r.guid, 2048);
	if (!audioUrl || !guid) return null;
	const publishedAt = str(r.publishedAt, 40);
	return {
		title: str(r.title, 300) ?? 'Untitled episode',
		guid,
		publishedAt: publishedAt && !Number.isNaN(Date.parse(publishedAt)) ? new Date(publishedAt).toISOString() : null,
		audioUrl,
		audioBytes: count(r.audioBytes, 2 ** 40) ?? 0,
		audioType: audioTypeFor(str(r.audioType, 60), audioUrl),
		duration: count(r.duration, 7 * 24 * 3600) || null,
		number: count(r.number, 999_999),
		season: count(r.season, 999_999),
		episodeType: r.episodeType === 'trailer' || r.episodeType === 'bonus' ? r.episodeType : 'full',
		explicit: r.explicit === true,
		imageUrl: url(r.imageUrl),
		link: url(r.link),
		notes: str(r.notes, 200_000),
		subtitle: str(r.subtitle, 2000),
		keywords: Array.isArray(r.keywords)
			? r.keywords.map((k) => str(k, 60)).filter((k): k is string => k !== null).slice(0, 40)
			: [],
		chapters: list<FeedChapter>(r.chapters, MAX_CHAPTERS, (c) => {
			const start = count(c.start, 7 * 24 * 3600);
			const title = str(c.title, 300);
			return start !== null && title ? { start, title, url: url(c.url) } : null;
		}),
		chaptersUrl: url(r.chaptersUrl),
		transcripts: list<FeedTranscript>(r.transcripts, 12, (t) => {
			const address = url(t.url);
			return address ? { url: address, type: str(t.type, 60)?.toLowerCase() ?? '' } : null;
		}),
		people: list<FeedPerson>(r.people, 40, (p) => {
			const name = str(p.name, 120);
			return name ? { name, role: str(p.role, 40)?.toLowerCase() ?? 'host' } : null;
		})
	};
}

export function checkOptions(raw: unknown): ImportOptions {
	const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
	return {
		publish: r.publish !== false,
		chaptersFromNotes: r.chaptersFromNotes !== false,
		fetchExtras: r.fetchExtras !== false
	};
}

// --- Slugs ------------------------------------------------------------------

/** A short, stable tag from a string: the same GUID always gives the same one. */
export function shortHash(text: string): string {
	let hash = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		hash ^= text.charCodeAt(i);
		hash = Math.imul(hash, 0x01000193);
	}
	return (hash >>> 0).toString(36).padStart(7, '0').slice(-6);
}

/**
 * A web address for an episode, from its title. Two episodes called
 * "Potluck" cannot share one, so a repeat is told apart by a tag made from
 * its GUID, which stays the same if the import is run again.
 */
export function episodeSlug(episode: Pick<FeedEpisode, 'title' | 'guid'>, taken: Set<string>): string {
	const base = slugify(episode.title).slice(0, 80).replace(/-+$/, '') || 'episode';
	const slug = taken.has(base) ? `${base}-${shortHash(episode.guid)}` : base;
	taken.add(slug);
	return slug;
}

// --- Chapters ---------------------------------------------------------------

const STAMPED = /^[([]?((?:\d{1,2}:)?\d{1,2}:\d{2})[)\]]?\s*(?:[-–—:|]\s*)?(\S.*)$/;

/**
 * Chapters from timestamps written into show notes, a habit of many shows:
 *
 *   01:11 What is it and why did you make it?
 *
 * Only a run of at least three lines that open with a time, each later than
 * the one before, is taken as chapters. Anything less is just a time
 * mentioned in passing.
 */
export function chaptersFromNotes(nodes: RichTextNode[]): FeedChapter[] {
	const lines: string[] = [];
	for (const node of nodes) {
		if (node.type === 'ul' || node.type === 'ol') lines.push(...node.items.map((item) => plainText(item)));
		else if (node.type === 'p' || node.type === 'h3' || node.type === 'h2') lines.push(...plainText(node.html).split('\n'));
	}
	const chapters: FeedChapter[] = [];
	for (const line of lines) {
		const match = STAMPED.exec(line.replace(/\s+/g, ' ').trim());
		if (!match) continue;
		const start = parseTime(match[1]);
		if (start === null) continue;
		// Out of order: these are not a running list of chapters.
		if (chapters.length && start <= chapters[chapters.length - 1].start) return [];
		chapters.push({ start, title: clip(match[2], 160), url: null });
	}
	return chapters.length >= 3 ? chapters.slice(0, MAX_CHAPTERS) : [];
}

/** A Podcasting 2.0 chapters file (JSON) as chapters. Unreadable input gives none. */
export function chaptersFromJson(text: string): FeedChapter[] {
	let data: unknown;
	try {
		data = JSON.parse(text);
	} catch {
		return [];
	}
	const rows = (data as { chapters?: unknown })?.chapters;
	if (!Array.isArray(rows)) return [];
	const chapters: FeedChapter[] = [];
	for (const row of rows.slice(0, MAX_CHAPTERS)) {
		if (!row || typeof row !== 'object') continue;
		const r = row as Record<string, unknown>;
		const start = typeof r.startTime === 'number' ? r.startTime : parseTime(typeof r.startTime === 'string' ? r.startTime : null);
		const title = str(r.title, 300);
		// "toc: false" marks a chapter that only changes the artwork.
		if (start === null || start < 0 || !title || r.toc === false) continue;
		chapters.push({ start: Math.floor(start), title, url: url(r.url) });
	}
	return chapters.sort((a, b) => a.start - b.start);
}

// --- Transcripts ------------------------------------------------------------

/** Which of an episode's transcript files to fetch: one we can read, most detailed first. */
export function pickTranscript(transcripts: FeedTranscript[]): FeedTranscript | null {
	const order = ['text/vtt', 'application/x-subrip', 'application/srt', 'text/srt', 'text/plain'];
	for (const type of order) {
		const found = transcripts.find((t) => t.type === type);
		if (found) return found;
	}
	return transcripts.find((t) => /\.(vtt|srt)(\?|$)/i.test(t.url)) ?? null;
}

const SOFT_LIMIT = 260;
const HARD_LIMIT = 700;

/**
 * A subtitle file is cut for reading on screen, a few words at a time.
 * As a transcript that is a wall of fragments, so cues are gathered into
 * paragraphs: a new one where the speaker changes or a sentence ends after
 * a fair run of text.
 */
export function gatherCues(cues: TranscriptSegment[]): TranscriptSegment[] {
	const out: TranscriptSegment[] = [];
	let current: TranscriptSegment | null = null;
	let speaker: string | null = null;
	for (const cue of cues) {
		// A file names the speaker on the first cue of a turn and not again.
		if (cue.speaker) speaker = cue.speaker;
		if (current) {
			const changed = cue.speaker !== null && cue.speaker !== current.speaker;
			const sentenceDone = /[.!?…]["')\]]?$/.test(current.text);
			if (changed || current.text.length >= HARD_LIMIT || (sentenceDone && current.text.length >= SOFT_LIMIT)) {
				out.push(current);
				current = null;
			}
		}
		if (current) current.text += ` ${cue.text}`;
		else current = { start: cue.start, speaker, text: cue.text };
	}
	if (current) out.push(current);
	return out;
}

/** A fetched transcript file (WebVTT, SRT or plain text) in the form the transcript field keeps. */
export function transcriptFromFile(text: string): string {
	const segments = parseTranscript(text);
	if (!segments.length) return '';
	const timed = segments.some((s) => s.start !== null);
	return formatTranscript(timed ? gatherCues(segments) : segments).slice(0, 1_500_000);
}

// --- Episode fields ---------------------------------------------------------

export interface EpisodeDraft {
	/** Fields for cms.create, apart from slug and people, which need the database. */
	fields: Record<string, unknown>;
	/** True when the chapters were read out of the show notes. */
	chaptersFromNotes: boolean;
}

function excerptFor(episode: FeedEpisode, notes: RichTextNode[]): string | null {
	// A subtitle the host cut short ("...") is a worse opening than the notes' own.
	const subtitle = episode.subtitle ? plainText(episode.subtitle).replace(/\s+/g, ' ') : '';
	if (subtitle && !/(\.\.\.|…)$/.test(subtitle)) return clip(subtitle, EXCERPT_MAX);
	const opening = firstParagraph(notes);
	if (opening) return clip(opening, EXCERPT_MAX);
	return subtitle ? clip(subtitle, EXCERPT_MAX) : null;
}

const chapterRows = (chapters: FeedChapter[]) =>
	chapters.map((c) => ({ start: formatTime(c.start), title: c.title, ...(c.url ? { url: c.url } : {}) }));

export function episodeDraft(episode: FeedEpisode, options: ImportOptions): EpisodeDraft {
	const notes = notesFromHtml(episode.notes);
	let chapters = episode.chapters;
	let fromNotes = false;
	if (!chapters.length && !episode.chaptersUrl && options.chaptersFromNotes) {
		chapters = chaptersFromNotes(notes);
		fromNotes = chapters.length > 0;
	}
	const topics = [...new Set(episode.keywords)].slice(0, MAX_TOPICS);
	const fields: Record<string, unknown> = {
		title: episode.title,
		guid: episode.guid,
		source: 'hosted',
		audioUrl: episode.audioUrl,
		audioBytes: episode.audioBytes,
		audioType: episode.audioType,
		episodeType: episode.episodeType,
		explicit: episode.explicit
	};
	if (episode.publishedAt) fields.publishedAt = episode.publishedAt;
	if (episode.duration) fields.audioDuration = episode.duration;
	if (episode.imageUrl) fields.coverUrl = episode.imageUrl;
	if (episode.number !== null) fields.number = episode.number;
	if (episode.season !== null) fields.season = episode.season;
	const excerpt = excerptFor(episode, notes);
	if (excerpt) fields.excerpt = excerpt;
	if (notes.length) fields.notes = notes;
	if (chapters.length) fields.chapters = chapterRows(chapters);
	if (topics.length) fields.topics = topics;
	return { fields, chaptersFromNotes: fromNotes };
}

export { chapterRows };

/** Hosts and guests named on an episode. Other roles (producer, editor…) have nowhere to go yet. */
export function creditedPeople(people: FeedPerson[]): { hosts: string[]; guests: string[] } {
	const hosts: string[] = [];
	const guests: string[] = [];
	for (const person of people) {
		const target = person.role === 'guest' ? guests : /^(host|co-?host)$/.test(person.role) ? hosts : null;
		if (target && !hosts.includes(person.name) && !guests.includes(person.name)) target.push(person.name);
	}
	return { hosts, guests };
}

// --- Show settings ----------------------------------------------------------

const LANGUAGE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * The show settings a feed can fill in. Only what the feed states is
 * returned; the caller lays this over the settings already saved.
 */
export function showFields(show: FeedShow): Record<string, unknown> {
	const fields: Record<string, unknown> = {};
	const title = str(show.title, 200);
	if (title) fields.title = title;
	const description = plainText(show.description ?? '');
	if (description) fields.description = description.slice(0, 4000);
	const author = str(show.author, 200);
	if (author) fields.author = author;
	const language = str(show.language, 20);
	if (language && LANGUAGE.test(language)) fields.language = language;
	const copyright = str(show.copyright, 300);
	if (copyright) fields.copyright = copyright;
	if (show.explicit) fields.explicit = true;
	// Apple's list is the only one the directories accept; anything else is left for the editor.
	const category = CATEGORIES.find((c) => c.toLowerCase() === show.category?.trim().toLowerCase());
	if (category) {
		fields.category = category;
		const sub = str(show.subcategory, 80);
		fields.subcategory = sub ?? '';
	}
	const ownerName = str(show.ownerName, 200);
	if (ownerName) fields.ownerName = ownerName;
	const ownerEmail = str(show.ownerEmail, 200);
	if (ownerEmail && EMAIL.test(ownerEmail)) fields.ownerEmail = ownerEmail;
	const guid = str(show.podcastGuid, 80);
	if (guid && /^[0-9a-f-]{32,40}$/i.test(guid)) fields.podcastGuid = guid.toLowerCase();
	return fields;
}

/** Support links from the feed, added to the ones already saved. Existing rows are never changed. */
export function mergeSupport(existing: unknown, funding: FeedShow['funding']): { url: string; label?: string }[] {
	const rows: { url: string; label?: string }[] = [];
	for (const row of Array.isArray(existing) ? existing : []) {
		if (row && typeof row === 'object' && typeof (row as { url?: unknown }).url === 'string') {
			const { url: address, label } = row as { url: string; label?: unknown };
			rows.push({ url: address, ...(typeof label === 'string' && label ? { label } : {}) });
		}
	}
	for (const link of funding) {
		const address = supportUrl(link.url);
		if (!address || rows.some((row) => supportUrl(row.url) === address)) continue;
		const label = link.label?.slice(0, SUPPORT_LABEL_MAX);
		rows.push({ url: address, ...(label ? { label } : {}) });
	}
	return rows;
}

/** A show as the import page sends it back, checked. */
export function checkShow(raw: unknown): FeedShow {
	const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
	return {
		title: str(r.title, 200),
		description: str(r.description, 20_000),
		author: str(r.author, 200),
		ownerName: str(r.ownerName, 200),
		ownerEmail: str(r.ownerEmail, 200),
		language: str(r.language, 20),
		copyright: str(r.copyright, 300),
		explicit: r.explicit === true,
		category: str(r.category, 80),
		subcategory: str(r.subcategory, 80),
		artworkUrl: url(r.artworkUrl),
		link: url(r.link),
		feedUrl: url(r.feedUrl),
		newFeedUrl: url(r.newFeedUrl),
		podcastGuid: str(r.podcastGuid, 80),
		locked: r.locked === true,
		funding: list(r.funding, 10, (f) => {
			const address = url(f.url);
			return address ? { url: address, label: str(f.label, SUPPORT_LABEL_MAX) } : null;
		})
	};
}
