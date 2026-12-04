/**
 * Chapters typed or pasted as a list, the way people already write them in
 * show notes and video descriptions:
 *
 *   0:00 Cold open
 *   12:30 - The hemlock
 *   [41:05] What the rooster was for https://example.com/rooster
 *
 * One chapter per line: a time, then a title. A web address at the end of a
 * line becomes the chapter's link.
 */
import { parseTime } from './time';

export interface ListedChapter {
	start: number;
	title: string;
	url: string | null;
}

const LINE = /^(?:[-*•]\s*)?[([]?((?:\d{1,2}:)?\d{1,2}:\d{2})[)\]]?\s*(?:[-–—:|]\s*)?(\S.*)$/;
const TRAILING_URL = /\s+(https?:\/\/\S+)$/;

/**
 * Read a pasted list. `bad` holds the numbers (from 1) of lines that have
 * words on them and do not open with a time, so a form can point at them.
 */
export function chaptersFromText(text: string | null | undefined): { chapters: ListedChapter[]; bad: number[] } {
	const chapters: ListedChapter[] = [];
	const bad: number[] = [];
	if (!text) return { chapters, bad };
	text
		.replace(/\r/g, '')
		.split('\n')
		.forEach((raw, index) => {
			const line = raw.replace(/\s+/g, ' ').trim();
			if (!line) return;
			const match = LINE.exec(line);
			const start = match ? parseTime(match[1]) : null;
			if (!match || start === null) {
				bad.push(index + 1);
				return;
			}
			let title = match[2].trim();
			let url: string | null = null;
			const link = TRAILING_URL.exec(title);
			if (link && link.index > 0) {
				url = link[1];
				title = title.slice(0, link.index).trim();
			}
			chapters.push({ start, title, url });
		});
	chapters.sort((a, b) => a.start - b.start);
	return { chapters, bad };
}
