import { describe, expect, it } from 'vitest';
import { bonusOrder, currentSeason, latestOf, mainStory, placeText, playingOrder, seasonTabs, type StoryEntry } from './seasons';

const entry = (slug: string, season: number | null, number: number | null, more: Partial<StoryEntry> = {}): StoryEntry => ({
	id: slug, slug, title: slug, season, number, episodeType: 'full', publishedAt: '2027-01-01T00:00:00.000Z', after: null, ...more
});
const all = [
	entry('s2e1', 2, 1, { publishedAt: '2027-03-01T00:00:00.000Z' }),
	entry('barrows', 1, null, { episodeType: 'bonus', after: 's1e2', publishedAt: '2027-04-01T00:00:00.000Z' }),
	entry('s1e10', 1, 10), entry('s1e2', 1, 2), entry('s1e1', 1, 1),
	entry('trailer2', 2, null, { episodeType: 'trailer', publishedAt: '2027-02-01T00:00:00.000Z' })
];
const slugs = (list: StoryEntry[]) => list.map((e) => e.slug);

describe('a show told in order', () => {
	it('goes by season and number, whatever order things came out in', () => {
		expect(slugs(mainStory(all))).toEqual(['s1e1', 's1e2', 's1e10', 's2e1']);
	});
	it('never plays a bonus episode next unless it was chosen, and then leads back to the story', () => {
		expect(slugs(playingOrder(all, 's1e2'))).toEqual(['s1e1', 's1e2', 's1e10', 's2e1']);
		expect(slugs(playingOrder(all, 'barrows'))).toEqual(['s1e1', 's1e2', 'barrows', 's1e10', 's2e1']);
		expect(slugs(playingOrder(all, 'trailer2'))).toEqual(['s1e1', 's1e2', 's1e10', 'trailer2', 's2e1']);
	});
	it('places a bonus episode that does not say where by when it came out', () => {
		const loose = { ...all[1], after: null, publishedAt: '2027-01-05T00:00:00.000Z' };
		expect(slugs(playingOrder([...all.filter((e) => e.slug !== 'barrows'), loose], 'barrows'))).toEqual(['s1e1', 's1e2', 's1e10', 'barrows', 's2e1']);
	});
	it('counts a new bonus episode as the latest, but not a trailer, and lands on the newest season', () => {
		expect(latestOf(all)?.slug).toBe('barrows');
		expect(latestOf(all.filter((e) => e.season === 1 && e.episodeType === 'full'))?.slug).toBe('s1e10');
		expect(currentSeason(all, [])).toBe('2');
		expect(currentSeason([], [entry('x', 1, 1)])).toBe('1');
		expect(currentSeason([], [])).toBeNull();
	});
	it('has a tab for each season there is, and one for bonus episodes only when there are some', () => {
		expect(seasonTabs(all, { bonusLabel: 'Detours' }).map((t) => [t.label, t.href])).toEqual([
			['Season 1', '/seasons/1'], ['Season 2', '/seasons/2'], ['Detours', '/seasons/bonus']
		]);
		expect(seasonTabs([entry('a', null, 1)], { bonusLabel: 'Bonus' }).map((t) => t.label)).toEqual(['Season 1']);
	});
	it('orders bonus episodes by where they fit', () => {
		const early = entry('early', 1, null, { episodeType: 'bonus', after: 's1e1', publishedAt: '2027-05-01T00:00:00.000Z' });
		expect(slugs(bonusOrder([...all, early]))).toEqual(['early', 'barrows']);
	});
	it('says where in words', () => {
		expect(placeText({ season: 2, number: 9 })).toBe('Season 2, episode 9');
		expect(placeText({ season: null, number: 9 })).toBe('Episode 9');
		expect(placeText({ season: null, number: null })).toBe('');
	});
});
