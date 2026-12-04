import { describe, expect, it } from 'vitest';
import { chaptersFromText } from './chapters';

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
