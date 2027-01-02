/**
 * Long lines, a few sentences at a time.
 *
 * A transcript line can run to a paragraph, and the player has room for about
 * three lines of text. Each line is cut between sentences into pages that fit,
 * and the pages turn in step with the voice. Only the start of a line is known,
 * so the moment each page is spoken is worked out from how fast this recording
 * is usually read.
 */
import type { TranscriptSegment } from './transcript';

export interface Caption {
	start: number;
	speaker: string | null;
	text: string;
}

/** A full stop is a breath. Counted as this many letters of speech. */
const BREATH = 9;
/** Used when there are too few lines to judge the reading speed by. */
const USUAL_PACE = 0.072;

const weigh = (text: string) => text.length + BREATH * (text.match(/[.!?…]+(?=["'”’)]*(\s|$))/g) ?? []).length;

/** Sentences, and for one too long to fit, its clauses, and failing that its words. */
function pieces(text: string, limit: number): string[] {
	const cut = (part: string, by: RegExp[]): string[] => {
		if (part.length <= limit || !by.length) return [part];
		return part.split(by[0]).flatMap((smaller) => cut(smaller, by.slice(1)));
	};
	return text
		.trim()
		.split(/(?<=[.!?…]["'”’)]*)\s+/)
		.flatMap((sentence) => cut(sentence, [/(?<=[,;:–—])\s+/, /\s+/]))
		.filter(Boolean);
}

/** The text in as few pages as will fit, as even as they can be, so no page is a word on its own. */
export function pagesOf(text: string, limit: number): string[] {
	const parts = pieces(text, limit);
	// best[i]: the cheapest way to lay out the first i parts. Fewer pages first, then evenness.
	const best: { pages: number; uneven: number; from: number }[] = [{ pages: 0, uneven: 0, from: 0 }];
	for (let end = 1; end <= parts.length; end++) {
		let length = -1;
		for (let from = end - 1; from >= 0; from--) {
			length += parts[from].length + 1;
			if (length > limit && from < end - 1) break;
			const before = best[from];
			const option = { pages: before.pages + 1, uneven: before.uneven + (limit - length) ** 2, from };
			const now = best[end];
			if (!now || option.pages < now.pages || (option.pages === now.pages && option.uneven < now.uneven)) best[end] = option;
		}
	}
	const pages: string[] = [];
	for (let end = parts.length; end > 0; end = best[end].from) pages.unshift(parts.slice(best[end].from, end).join(' '));
	return pages;
}

/** Seconds for each letter, as this recording is read: the middle of all its lines. */
function paceOf(lines: Caption[]): number {
	const rates = lines
		.slice(0, -1)
		.flatMap((line, i) => (line.text.length >= 30 && lines[i + 1].start > line.start ? [(lines[i + 1].start - line.start) / weigh(line.text)] : []))
		.sort((a, b) => a - b);
	return rates.length >= 8 ? rates[Math.floor(rates.length / 2)] : USUAL_PACE;
}

/** Seconds line `i` is spoken for, when its words weigh `total`. Silence after it, a door, some music: the words do not stretch to fill it. */
function spokenFor(lines: { start: number }[], i: number, total: number, pace: number): number {
	const gap = (lines[i + 1]?.start ?? Infinity) - lines[i].start;
	return gap > 0 ? Math.min(gap, total * pace) : total * pace;
}

/** The moment `words` are reached inside line `i`, reckoned as the pages are. Null when the line does not have them. */
export function saidAt(segments: TranscriptSegment[], i: number, words: string): number | null {
	const lines = segments.filter((line): line is Caption => line.start !== null);
	const before = lines[i]?.text.indexOf(words) ?? -1;
	if (before < 0) return null;
	const { start, text } = lines[i];
	const total = weigh(text);
	return start + (weigh(text.slice(0, before)) / total) * spokenFor(lines, i, total, paceOf(lines));
}

export function captions(segments: TranscriptSegment[], limit: number): Caption[] {
	const lines = segments.filter((line): line is Caption => line.start !== null);
	const pace = paceOf(lines);
	return lines.flatMap((line, i) => {
		const pages = pagesOf(line.text, Math.max(24, limit - (line.speaker ? line.speaker.length + 1 : 0)));
		if (pages.length < 2) return [line];
		const total = pages.reduce((sum, page) => sum + weigh(page), 0);
		const spoken = spokenFor(lines, i, total, pace);
		let said = 0;
		return pages.map((text) => {
			const start = line.start + (said / total) * spoken;
			said += weigh(text);
			return { start, speaker: line.speaker, text };
		});
	});
}

/** How many letters fit in `rows` rows of a box. Cautious: wide letters and ragged ends need room. */
export function roomFor(width: number, fontSize: number, rows: number): number {
	return Math.max(40, Math.floor((width / (fontSize * 0.5)) * rows * 0.82));
}
