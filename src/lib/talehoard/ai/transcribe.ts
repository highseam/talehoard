/**
 * Turning what a speech model returns into transcript lines.
 *
 * A model hands back short timed segments, a few words to a sentence each.
 * Shown as they come they make a wall of fragments, so they are gathered
 * into paragraphs that break where a speaker pauses or a sentence ends.
 * Times are shifted by where the piece sits in the episode.
 *
 * Speaker names are not part of this: the models used here do not say who is
 * talking. Lines come out as "[1:05] text" and names can be typed in after.
 */
import { parseTranscript, type TranscriptSegment } from '../transcript';
import type { Transcription } from './providers';

/** A paragraph is closed at the first sentence end after this many characters. */
const SOFT_LIMIT = 260;
/** ...and wherever it has reached this many, sentence end or not. */
const HARD_LIMIT = 700;
/** A silence this long, in seconds, starts a new paragraph. */
const PAUSE = 1.5;

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();

/**
 * In the transcript format a line that opens "Name: ..." names its speaker.
 * Speech sometimes opens the same way ("Here's the thing: ..."), and saved
 * as it is that phrase would come back as a speaker called "Here's the
 * thing". Where a paragraph would be misread like that, its first colon
 * becomes a comma.
 */
function unnamed(text: string): string {
	return parseTranscript(`[0:00] ${text}`)[0]?.speaker ? text.replace(':', ',') : text;
}

/**
 * Lines for one piece of audio. `offset` is where the piece starts in the
 * episode, in seconds.
 */
export function toLines(result: Transcription, offset: number): TranscriptSegment[] {
	const segments = (result.segments ?? []).map((s) => ({ ...s, text: tidy(s.text) })).filter((s) => s.text);
	if (!segments.length) {
		// Text without times: one line, stamped with the start of the piece.
		const text = tidy(result.text);
		return text ? [{ start: offset, speaker: null, text: unnamed(text) }] : [];
	}

	const lines: TranscriptSegment[] = [];
	let current: { start: number; end: number; text: string } | null = null;
	for (const segment of segments) {
		if (current) {
			const paused = segment.start - current.end >= PAUSE;
			const sentenceDone = /[.!?…]["')\]]?$/.test(current.text);
			if (paused || current.text.length >= HARD_LIMIT || (sentenceDone && current.text.length >= SOFT_LIMIT)) {
				lines.push({ start: offset + current.start, speaker: null, text: unnamed(current.text) });
				current = null;
			}
		}
		if (current) {
			current.text += ` ${segment.text}`;
			current.end = segment.end;
		} else {
			current = { start: Math.max(0, segment.start), end: segment.end, text: segment.text };
		}
	}
	if (current) lines.push({ start: offset + current.start, speaker: null, text: unnamed(current.text) });
	return lines;
}

/**
 * The last words of what has been transcribed so far. Given to the model as
 * context for the next piece, it keeps names and spellings consistent.
 */
export function carryOver(lines: TranscriptSegment[], maxChars = 220): string {
	const text = lines
		.slice(-3)
		.map((line) => line.text)
		.join(' ');
	if (text.length <= maxChars) return text;
	const tail = text.slice(-maxChars);
	return tail.slice(tail.indexOf(' ') + 1);
}

/**
 * Whether text reads as written prose: it has sentence marks, and capitals
 * where its script has them.
 */
export function written(text: string): boolean {
	if (!/[.!?…。！？،؟]/u.test(text)) return false;
	return !/\p{Ll}/u.test(text) || /\p{Lu}/u.test(text);
}

const closed = (text: string) => (/[.!?…。！？]$/u.test(text) ? text : `${text}.`);

function clip(text: string, max: number): string {
	if (text.length <= max) return text;
	const head = text.slice(0, max);
	const space = head.lastIndexOf(' ');
	return head.slice(0, space > max * 0.5 ? space : max).replace(/[\s,;:|\-–—]+$/u, '');
}

function listed(names: string[]): string {
	if (names.length <= 1) return names[0] ?? '';
	return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/**
 * What the speech model is shown before a piece of audio.
 *
 * A speech model writes in the manner of the text it is given: shown
 * lower-case words without full stops, it answers the same way, and passing
 * each piece the tail of the one before then carries that through a whole
 * episode. So every piece opens with a properly written line made from what
 * is known (the show, the episode, the people in it), which also tells the
 * model how the names are spelt. The tail of the transcript so far follows
 * only when it is itself written properly.
 */
export function primer(about: { show?: string; title?: string; people?: string[] }, context = ''): string {
	const parts: string[] = [];
	const show = tidy(about.show ?? '');
	const title = tidy(about.title ?? '');
	const people = (about.people ?? []).map(tidy).filter(Boolean).slice(0, 6);
	if (show) parts.push(closed(clip(show, 80)));
	if (title) parts.push(closed(clip(title, 140)));
	if (people.length) parts.push(`With ${listed(people)}.`);
	const tail = tidy(context);
	if (tail && written(tail)) parts.push(tail.length > 220 ? tail.slice(tail.indexOf(' ', tail.length - 220) + 1) : tail);
	return parts.join(' ');
}
