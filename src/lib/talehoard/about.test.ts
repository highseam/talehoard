import { describe, expect, it } from 'vitest';
import { about, paragraphs, summary } from './about';

const long = [
	'In hard markets, growth is a plan.',
	'The show looks at how online businesses are built, grown, bought and sold in the most crowded fields there are.',
	'Hosted by Ann Example, with founders, operators and investors talking about what they rarely say in public.',
	'Expect practical notes on:',
	'• traffic and revenue\n• buying and selling\n• new markets',
	'Made by Example Global, a marketing partner for companies that are growing fast.'
].join('\n\n');

describe('paragraphs', () => {
	it('splits at blank lines and keeps single breaks', () => {
		expect(paragraphs('One.\r\n\r\nTwo\n  three  \n\n\n\nFour')).toEqual(['One.', 'Two\nthree', 'Four']);
	});
	it('gives nothing for nothing', () => {
		expect(paragraphs(null)).toEqual([]);
		expect(paragraphs('  \n \n')).toEqual([]);
	});
});

describe('about', () => {
	it('shows a short description whole', () => {
		expect(about('A show about one thing.\n\nNew every Friday.')).toEqual({
			lede: ['A show about one thing.', 'New every Friday.'],
			more: []
		});
	});

	it('opens with the first paragraphs and keeps the rest back', () => {
		const parts = about(long);
		expect(parts.lede).toEqual(paragraphs(long).slice(0, 3));
		expect(parts.more).toEqual(paragraphs(long).slice(3));
		expect(parts.more[1]).toBe('• traffic and revenue\n• buying and selling\n• new markets');
	});

	it('always shows the first paragraph, however long', () => {
		const wall = 'word '.repeat(200).trim();
		expect(about(`${wall}\n\nSecond paragraph that is also long enough to be worth hiding away. ${wall}`).lede).toEqual([wall]);
	});

	it('does not hide a single short last line', () => {
		const text = `${'word '.repeat(70).trim()}\n\nNew every Friday.`;
		expect(about(text).more).toEqual([]);
		expect(about(text).lede.length).toBe(2);
	});

	it('copes with no description', () => {
		expect(about('')).toEqual({ lede: [], more: [] });
	});
});

describe('summary', () => {
	it('leaves a short text alone, on one line', () => {
		expect(summary('A show\nabout  one thing.')).toBe('A show about one thing.');
	});
	it('stops at the end of a sentence when one is in reach', () => {
		const line = summary(long);
		expect(line.length).toBeLessThanOrEqual(200);
		expect(line).toBe(
			'In hard markets, growth is a plan. The show looks at how online businesses are built, grown, bought and sold in the most crowded fields there are.'
		);
	});
	it('stops at a word otherwise', () => {
		const line = summary('word '.repeat(100), 50);
		expect(line.length).toBeLessThanOrEqual(50);
		expect(line.endsWith('word…')).toBe(true);
	});
});
