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
