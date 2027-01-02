/**
 * A show told in order: which episode follows which, and how they fall into
 * seasons. Pure functions over a few facts about each episode, so the home
 * page, the season pages and the player's "next" cannot disagree.
 *
 * Bonus episodes and trailers sit outside the line. Somebody following the
 * story is never sent into one at a cliffhanger; somebody who chooses one is
 * led back to where it left off.
 */
import type { EpisodeView, SeasonTab, ShowView } from './types';

export interface StoryEntry {
	id: string;
	slug: string;
	title: string;
	season: number | null;
	number: number | null;
	episodeType: EpisodeView['episodeType'];
	/** The moment it comes out. */
	publishedAt: string | null;
	/** Id of the episode a bonus one is best heard after. */
	after: string | null;
}

export const BONUS = 'bonus';

const seasonOf = (e: StoryEntry) => e.season ?? 1;
const date = (e: StoryEntry) => e.publishedAt ?? '';
const numbered = (a: number | null, b: number | null) => (a === b ? 0 : (a ?? Infinity) - (b ?? Infinity));

/** By season, its trailer first, then by number. Ones without a number go by date, after those with. */
export function inStoryOrder(a: StoryEntry, b: StoryEntry): number {
	const trailer = (e: StoryEntry) => (e.episodeType === 'trailer' ? 0 : 1);
	return seasonOf(a) - seasonOf(b) || trailer(a) - trailer(b) || numbered(a.number, b.number) || date(a).localeCompare(date(b));
}

/** The line itself: every full episode, in order. */
export function mainStory<T extends StoryEntry>(entries: T[]): T[] {
	return entries.filter((e) => e.episodeType === 'full').sort(inStoryOrder);
}

/** Where in the line something outside it belongs: the position it would be put in at. */
function placeOf(entry: StoryEntry, line: StoryEntry[]): number {
	if (entry.episodeType === 'trailer') {
		const at = line.findIndex((e) => seasonOf(e) >= seasonOf(entry));
		return at === -1 ? line.length : at;
	}
	const after = line.findIndex((e) => e.id === entry.after);
	if (after !== -1) return after + 1;
	// Nothing says where: after whatever was out when it came out.
	return line.filter((e) => date(e) <= date(entry)).length;
}

/** What plays before and after an episode. One outside the line is put in where it belongs, and only that one. */
export function playingOrder<T extends StoryEntry>(entries: T[], slug: string): T[] {
	const line = mainStory(entries);
	const here = entries.find((e) => e.slug === slug);
	if (here && here.episodeType !== 'full') line.splice(placeOf(here, line), 0, here);
	return line;
}

/** Bonus episodes in the order they fit the story. */
export function bonusOrder<T extends StoryEntry>(entries: T[]): T[] {
	const line = mainStory(entries);
	return entries
		.filter((e) => e.episodeType === 'bonus')
		.sort((a, b) => placeOf(a, line) - placeOf(b, line) || date(a).localeCompare(date(b)) || a.title.localeCompare(b.title));
}

/** The most recent thing to come out, bonus episodes included. On a shared date, the furthest along. */
export function latestOf<T extends StoryEntry>(entries: T[]): T | null {
	return (
		[...entries]
			.filter((e) => e.episodeType !== 'trailer')
			.sort((a, b) => date(b).localeCompare(date(a)) || inStoryOrder(b, a))[0] ?? null
	);
}

/** The season a visitor lands on: that of the newest full episode. */
export function currentSeason(out: StoryEntry[], coming: StoryEntry[]): string | null {
	const newest = latestOf(out.filter((e) => e.episodeType === 'full'));
	if (newest) return String(seasonOf(newest));
	const first = [...out, ...coming].filter((e) => e.episodeType !== 'bonus').sort(inStoryOrder)[0];
	if (first) return String(seasonOf(first));
	return out.length || coming.length ? BONUS : null;
}

export function inSeason(entry: StoryEntry, key: string): boolean {
	return key === BONUS ? entry.episodeType === 'bonus' : entry.episodeType !== 'bonus' && String(seasonOf(entry)) === key;
}

/** A tab for each season there is something in, then one for bonus episodes if there are any. */
export function seasonTabs(entries: StoryEntry[], show: Pick<ShowView, 'bonusLabel'>): SeasonTab[] {
	const numbers = [...new Set(entries.filter((e) => e.episodeType !== 'bonus').map(seasonOf))].sort((a, b) => a - b);
	const tabs = numbers.map((n) => ({ key: String(n), label: `Season ${n}`, href: `/seasons/${n}` }));
	if (entries.some((e) => e.episodeType === 'bonus')) tabs.push({ key: BONUS, label: show.bonusLabel, href: `/seasons/${BONUS}` });
	return tabs;
}

/** "Season 2, episode 9", or as much of that as is known. */
export function placeText(at: { season: number | null; number: number | null }): string {
	const parts = [at.season === null ? '' : `Season ${at.season}`, at.number === null ? '' : `episode ${at.number}`].filter(Boolean);
	const text = parts.join(', ');
	return text.charAt(0).toUpperCase() + text.slice(1);
}
