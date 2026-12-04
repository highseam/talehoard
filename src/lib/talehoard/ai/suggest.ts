/**
 * Asking a model for a title, a description and chapters, and checking what
 * comes back before anyone sees it.
 *
 * The model is given the transcript and nothing else to draw on, and told to
 * stay inside it. Its reply is treated as untrusted text: parsed leniently,
 * trimmed to sane lengths, and chapters are only kept when they point at a
 * moment that exists in the transcript.
 */
import { formatTime, parseTime } from '../time';
import type { TranscriptSegment } from '../transcript';
import type { ChatMessage } from './providers';

export interface Suggestions {
	titles: string[];
	description: string;
	chapters: { start: number; title: string }[];
}

/** Roughly 75,000 tokens of transcript: about five hours of talk. */
const MAX_TRANSCRIPT_CHARS = 300_000;
/** A chapter time may be this far, in seconds, from a transcript line and still be matched to it. */
const SNAP_SECONDS = 20;
const MIN_CHAPTER_GAP = 60;

export const SUGGESTION_SCHEMA = {
	type: 'object',
	properties: {
		titles: { type: 'array', items: { type: 'string' } },
		description: { type: 'string' },
		chapters: {
			type: 'array',
			items: {
				type: 'object',
				properties: { start: { type: 'string' }, title: { type: 'string' } },
				required: ['start', 'title']
			}
		}
	},
	required: ['titles', 'description', 'chapters']
} as const;

export interface SuggestContext {
	showTitle: string | null;
	/** Names of hosts and guests on the episode, for spelling. */
	people: string[];
	/** Length of the audio in seconds, when known. */
	duration: number | null;
}

/** The transcript as the model sees it: one line per paragraph, times as m:ss. */
function promptTranscript(lines: TranscriptSegment[]): { text: string; cut: boolean } {
	let text = '';
	for (const line of lines) {
		const stamp = line.start === null ? '' : `[${formatTime(line.start)}] `;
		const next = `${stamp}${line.speaker ? `${line.speaker}: ` : ''}${line.text}\n`;
		if (text.length + next.length > MAX_TRANSCRIPT_CHARS) return { text, cut: true };
		text += next;
	}
	return { text, cut: false };
}

export function buildMessages(lines: TranscriptSegment[], context: SuggestContext): { messages: ChatMessage[]; cut: boolean } {
	const timed = lines.some((line) => line.start !== null);
	const { text, cut } = promptTranscript(lines);
	const facts = [
		context.showTitle ? `Podcast: ${context.showTitle}` : null,
		context.people.length ? `People on this episode (use these spellings): ${context.people.join(', ')}` : null,
		context.duration ? `Length: ${formatTime(context.duration)}` : null
	].filter(Boolean);

	const system = [
		'You write the listing for one podcast episode from its transcript.',
		'Use only what is said in the transcript. Do not add facts, names, numbers or claims that are not in it. If something is unclear in the transcript, leave it out.',
		'Write in the language of the transcript, in plain words, the way a careful editor would. No hype, no clickbait, no emoji, no hashtags, no questions as titles unless the episode itself is built around one.',
		'Reply with one JSON object and nothing else, in this shape:',
		'{"titles": [string, string, string], "description": string, "chapters": [{"start": "m:ss", "title": string}]}',
		'titles: three different options, each under 70 characters, each saying what this episode is about. Do not include the podcast name or an episode number.',
		'description: one or two sentences, under 300 characters in total, that tell a listener what they will hear.',
		timed
			? 'chapters: between 3 and 10, in order, marking where the conversation moves to a new subject. "start" must be copied exactly from a [m:ss] stamp in the transcript, and the first chapter must use the first stamp. Keep chapters at least two minutes apart. Titles are short labels under 50 characters, not sentences.'
			: 'chapters: an empty array, because this transcript has no times.'
	].join('\n');

	const user = `${facts.length ? `${facts.join('\n')}\n\n` : ''}Transcript${cut ? ' (the end was cut for length)' : ''}:\n\n${text}`;
	return {
		messages: [
			{ role: 'system', content: system },
			{ role: 'user', content: user }
		],
		cut
	};
}

/** The JSON object inside a reply, tolerating code fences and stray words around it. */
function extractObject(reply: string): Record<string, unknown> | null {
	const candidates = [reply.trim()];
	const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(reply);
	if (fenced) candidates.push(fenced[1].trim());
	const first = reply.indexOf('{');
	const last = reply.lastIndexOf('}');
	if (first !== -1 && last > first) candidates.push(reply.slice(first, last + 1));
	for (const candidate of candidates) {
		try {
			const value: unknown = JSON.parse(candidate);
			if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
		} catch {
			// try the next reading
		}
	}
	return null;
}

function line(value: unknown, max: number): string {
	if (typeof value !== 'string') return '';
	const text = value
		.replace(/\s+/g, ' ')
		.trim()
		.replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
		.trim();
	if (text.length <= max) return text;
	// Cut at a word, not through one.
	const short = text.slice(0, max);
	return short.slice(0, Math.max(short.lastIndexOf(' '), Math.floor(max * 0.6))).trim();
}

/**
 * Read a model's reply. Returns null when it holds nothing usable, so the
 * caller can say so instead of showing rubbish.
 */
export function parseSuggestions(
	reply: string,
	lines: TranscriptSegment[],
	duration: number | null
): Suggestions | null {
	const object = extractObject(reply);
	if (!object) return null;

	const titles: string[] = [];
	for (const item of Array.isArray(object.titles) ? object.titles : []) {
		const title = line(item, 120);
		if (title && !titles.some((seen) => seen.toLowerCase() === title.toLowerCase())) titles.push(title);
		if (titles.length === 5) break;
	}
	const description = line(object.description, 600);

	// Chapters must land on a moment the transcript has.
	const stamps = lines.map((entry) => entry.start).filter((start): start is number => start !== null);
	const limit = duration ?? (stamps.length ? stamps[stamps.length - 1] : 0);
	const chapters: Suggestions['chapters'] = [];
	if (stamps.length) {
		const raw: Suggestions['chapters'] = [];
		for (const item of Array.isArray(object.chapters) ? object.chapters : []) {
			if (!item || typeof item !== 'object') continue;
			const { start, title } = item as Record<string, unknown>;
			const asked = typeof start === 'number' ? start : parseTime(typeof start === 'string' ? start.replace(/[[\]]/g, '') : null);
			const label = line(title, 80);
			if (asked === null || asked < 0 || asked > limit + SNAP_SECONDS || !label) continue;
			const nearest = stamps.reduce((best, stamp) => (Math.abs(stamp - asked) < Math.abs(best - asked) ? stamp : best));
			if (Math.abs(nearest - asked) > SNAP_SECONDS) continue;
			raw.push({ start: Math.floor(nearest), title: label });
		}
		raw.sort((a, b) => a.start - b.start);
		for (const chapter of raw) {
			const previous = chapters[chapters.length - 1];
			if (previous && chapter.start - previous.start < MIN_CHAPTER_GAP) continue;
			chapters.push(chapter);
		}
		// An episode opens with its first chapter.
		if (chapters.length && chapters[0].start <= 30) chapters[0].start = 0;
	}

	if (!titles.length && !description && chapters.length < 2) return null;
	return { titles, description, chapters: chapters.length >= 2 ? chapters : [] };
}
