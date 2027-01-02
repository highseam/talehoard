import { describe, expect, it } from 'vitest';
import { captions, pagesOf, saidAt } from './captions';

const LONG =
	"A farmyard. Twenty hens. Nineteen of them are ordinary. The twentieth is called Hatchet. She's sitting on the only egg, and she has the eyes of a retired soldier.";

describe('pagesOf', () => {
	it('leaves a line that fits alone', () => {
		expect(pagesOf('Afternoon. A jetty, and a boat.', 100)).toEqual(['Afternoon. A jetty, and a boat.']);
	});

	it('cuts between sentences, loses nothing, and every page fits', () => {
		const pages = pagesOf(LONG, 100);
		expect(pages).toHaveLength(2);
		expect(pages.join(' ')).toBe(LONG);
		for (const page of pages) expect(page.length).toBeLessThanOrEqual(100);
		expect(pages[1]).toMatch(/^(The twentieth|She's)/);
	});

	it('cuts one very long sentence at its commas, then its words', () => {
		const text = 'He came, over the hill, along the river, past the mill, and in at the door without once looking behind him to see who was there';
		const pages = pagesOf(text, 50);
		expect(pages.join(' ')).toBe(text);
		for (const page of pages) expect(page.length).toBeLessThanOrEqual(50);
	});

	it('does not leave one short word on its own page', () => {
		const pages = pagesOf('He looks at the gate for a good long while now. He looks at the cow for even longer. Seven.', 60);
		expect(pages.at(-1)!.length).toBeGreaterThan(20);
	});
});

describe('saidAt', () => {
	const lines = [
		{ start: 10, speaker: 'Narrator', text: LONG },
		{ start: 20, speaker: 'Maren', text: 'Right.' }
	];

	it('is the start of the line for its first words, and later for later ones', () => {
		expect(saidAt(lines, 0, 'A farmyard')).toBe(10);
		const hens = saidAt(lines, 0, 'Twenty hens')!;
		const eyes = saidAt(lines, 0, 'the eyes of')!;
		expect(hens).toBeGreaterThan(10);
		expect(eyes).toBeGreaterThan(hens);
		expect(eyes).toBeLessThan(20);
	});

	it('is null for words that are not there', () => {
		expect(saidAt(lines, 0, 'a fox')).toBeNull();
		expect(saidAt(lines, 7, 'Right')).toBeNull();
	});
});

describe('captions', () => {
	it('turns the pages before the next line, and keeps the speaker on each', () => {
		const out = captions(
			[
				{ start: 10, speaker: 'Narrator', text: LONG },
				{ start: 16, speaker: 'Maren', text: 'Right.' }
			],
			100
		);
		expect(out.map((c) => c.speaker)).toEqual(['Narrator', 'Narrator', 'Maren']);
		expect(out[0].start).toBe(10);
		expect(out[1].start).toBeGreaterThan(12);
		expect(out[1].start).toBeLessThan(16);
	});

	it('does not stretch the words over a long silence after them', () => {
		const out = captions(
			[
				{ start: 0, speaker: null, text: LONG },
				{ start: 90, speaker: null, text: 'Later.' }
			],
			100
		);
		expect(out[1].start).toBeLessThan(12);
	});

	it('leaves out lines with no time', () => {
		expect(captions([{ start: null, speaker: null, text: 'Hello.' }], 100)).toEqual([]);
	});
});
