import { describe, expect, it } from 'vitest';
import { chaptersFromText, chapterAt, comingUp, fadeAt, named, pictureAt } from './chapters';

describe('chaptersFromText', () => {
	it('reads one chapter per line, a time then a title', () => {
		const { chapters, bad } = chaptersFromText('0:00 Cold open\n12:30 The hemlock\n1:02:03 Goodbyes');
		expect(bad).toEqual([]);
		expect(chapters).toEqual([
			{ start: 0, title: 'Cold open', url: null },
			{ start: 750, title: 'The hemlock', url: null },
			{ start: 3723, title: 'Goodbyes', url: null }
		]);
	});

	it('takes the ways people already write them', () => {
		const { chapters, bad } = chaptersFromText('- [00:00] Intro\n(04:10) - A puppet\n• 09:12 — The hand inside it\n12:00: Hemlock\n\n15:45 | Out');
		expect(bad).toEqual([]);
		expect(chapters.map((c) => [c.start, c.title])).toEqual([
			[0, 'Intro'],
			[250, 'A puppet'],
			[552, 'The hand inside it'],
			[720, 'Hemlock'],
			[945, 'Out']
		]);
	});

	it('turns a web address at the end of a line into the link', () => {
		const { chapters } = chaptersFromText('41:05 What the rooster was for https://example.com/rooster');
		expect(chapters[0]).toEqual({ start: 2465, title: 'What the rooster was for', url: 'https://example.com/rooster' });
	});

	it('puts them in order and says which lines it could not read', () => {
		const { chapters, bad } = chaptersFromText('12:30 Second\nChapters:\n0:00 First\nsoon');
		expect(chapters.map((c) => c.title)).toEqual(['First', 'Second']);
		expect(bad).toEqual([2, 4]);
	});

	it('gives nothing for nothing', () => {
		expect(chaptersFromText('')).toEqual({ chapters: [], bad: [] });
		expect(chaptersFromText(null)).toEqual({ chapters: [], bad: [] });
	});
});

describe('pictures', () => {
	const list = [{ start: 0 }, { start: 60, image: 'shore' }, { start: 120 }, { start: 180, image: 'hall' }];

	it('finds the chapter being played', () => {
		expect([0, 59, 60, 500].map((time) => chapterAt(list, time))).toEqual([0, 0, 1, 3]);
		expect(chapterAt([{ start: 5 }], 1)).toBe(-1);
	});

	it('keeps the last picture through a chapter without one, and shows none before the first', () => {
		expect([10, 61, 130, 181].map((time) => pictureAt(list, time))).toEqual([null, 'shore', 'shore', 'hall']);
	});
});

describe('comingUp', () => {
	const list = [{ start: 0, image: 'hall' }, { start: 20, image: 'fire' }, { start: 21 }, { start: 22, image: 'claw' }, { start: 23, image: 'dust' }];

	it('is the next pictures, in order, and never the one being shown', () => {
		expect(comingUp(list, 5, 2)).toEqual(['fire', 'claw']);
		expect(comingUp(list, 21, 2)).toEqual(['claw', 'dust']);
		expect(comingUp(list, 30)).toEqual([]);
	});

	it('starts with the first before there is one', () => {
		expect(comingUp([{ start: 9, image: 'hall' }], 1)).toEqual(['hall']);
	});
});

describe('fadeAt', () => {
	const list = [{ start: 0, image: 'hall' }, { start: 20, image: 'fire' }, { start: 21 }, { start: 22.5, image: 'claw' }, { start: 23, image: 'dust' }];

	it('is slow for a picture that stays, and quick for one that does not', () => {
		expect([5, 20, 22.5, 23, 900].map((time) => fadeAt(list, time))).toEqual([700, 250, 100, 700, 700]);
	});

	it('is the usual fade before there is a picture, and when there are none', () => {
		expect(fadeAt([{ start: 9, image: 'hall' }], 1)).toBe(700);
		expect(fadeAt([], 1)).toBe(700);
	});
});

describe('a change of picture within a chapter', () => {
	it('is not listed as a chapter', () => {
		expect(named([{ title: 'One' }, { title: '' }, { title: 'Two' }]).map((c) => c.title)).toEqual(['One', 'Two']);
	});
});
