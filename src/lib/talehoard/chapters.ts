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

/** The chapter being played at `time`, by its place in the list. -1 before the first one starts. */
export function chapterAt(chapters: { start: number }[], time: number): number {
	let index = -1;
	for (let i = 0; i < chapters.length; i++) if (chapters[i].start <= time + 0.25) index = i;
	return index;
}

/** The chapters proper, without the changes of picture between them. */
export function named<T extends { title: string }>(chapters: T[]): T[] {
	return chapters.filter((chapter) => chapter.title);
}

/** The picture to show at `time`. A chapter without one keeps the picture before it. */
export function pictureAt<T>(chapters: { start: number; image?: T }[], time: number): T | null {
	for (let i = chapterAt(chapters, time); i >= 0; i--) if (chapters[i].image) return chapters[i].image!;
	return null;
}

/** The next few pictures after `time`, to be fetched before they are wanted. */
export function comingUp<T>(chapters: { start: number; image?: T }[], time: number, count = 4): T[] {
	const pictures = chapters.filter((chapter) => chapter.image);
	const next = chapterAt(pictures, time) + 1;
	return pictures.slice(next, next + count).map((chapter) => chapter.image!);
}

/**
 * How long the picture at `time` takes to fade in, in milliseconds. Slow as a
 * rule; when the pictures come thick and fast, a fight say, each is there
 * almost at once, or it would be half gone before it was seen.
 */
export function fadeAt(chapters: { start: number; image?: unknown }[], time: number): number {
	const pictures = chapters.filter((chapter) => chapter.image);
	const index = chapterAt(pictures, time);
	const lasts = index >= 0 && pictures[index + 1] ? pictures[index + 1].start - pictures[index].start : Infinity;
	return Math.round(Math.min(700, Math.max(100, lasts * 100)));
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
