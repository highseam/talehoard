import { describe, expect, it } from 'vitest';
import { smartQuotes } from './typeset';

describe('smartQuotes', () => {
	it('turns apostrophes curly', () => {
		expect(smartQuotes("Alex can't get past Dad's story")).toBe('Alex can’t get past Dad’s story');
	});

	it('pairs double quotes', () => {
		expect(smartQuotes('She said "define everyone," and waited.')).toBe(
			'She said “define everyone,” and waited.'
		);
		expect(smartQuotes('"Start" and (\"bracketed\")')).toBe('“Start” and (“bracketed”)');
	});

	it('pairs single quotes, including inside double quotes', () => {
		expect(smartQuotes("the 'small' fire")).toBe('the ‘small’ fire');
		expect(smartQuotes(`"'Quiet,' she said"`)).toBe('“‘Quiet,’ she said”');
	});

	it('treats a clipped decade as an apostrophe, not an opening quote', () => {
		expect(smartQuotes("back in the '90s, in '96")).toBe('back in the ’90s, in ’96');
	});

	it('leaves text without quotes, and text already typeset, alone', () => {
		expect(smartQuotes('No quotes here: 4:18')).toBe('No quotes here: 4:18');
		expect(smartQuotes('Alex can’t')).toBe('Alex can’t');
		expect(smartQuotes('')).toBe('');
	});
});
