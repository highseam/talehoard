import { describe, expect, it } from 'vitest';
import { accentStyle, parseHex, readableOn, schemeName, themeName } from './themes';

describe('theme and scheme names', () => {
	it('falls back to the defaults for unknown values', () => {
		expect(themeName('longform')).toBe('longform');
		expect(themeName('nope')).toBe('signal');
		expect(themeName(undefined)).toBe('signal');
		expect(schemeName('dark')).toBe('dark');
		expect(schemeName('sepia')).toBe('auto');
	});
});

describe('parseHex', () => {
	it('normalises short and long hex, with or without the hash', () => {
		expect(parseHex('#E3120B')).toBe('#e3120b');
		expect(parseHex('e3120b')).toBe('#e3120b');
		expect(parseHex(' #fd0 ')).toBe('#ffdd00');
	});

	it('rejects anything else, including CSS that could escape a style attribute', () => {
		expect(parseHex('red')).toBeNull();
		expect(parseHex('#12345')).toBeNull();
		expect(parseHex('#fff;background:url(x)')).toBeNull();
		expect(parseHex(null)).toBeNull();
	});
});

describe('readableOn', () => {
	it('picks white on dark colours and black on light ones', () => {
		expect(readableOn('#000000')).toBe('#ffffff');
		expect(readableOn('#14357d')).toBe('#ffffff');
		expect(readableOn('#d9100a')).toBe('#ffffff');
		expect(readableOn('#ffd60a')).toBe('#000000');
		expect(readableOn('#ffffff')).toBe('#000000');
	});
});

describe('accentStyle', () => {
	it('sets the accent, its text colour and the player accent', () => {
		expect(accentStyle('#1f3cff')).toBe('--th-accent:#1f3cff;--th-on-accent:#ffffff;--th-player-accent:#1f3cff');
	});

	it('is empty when there is no valid accent', () => {
		expect(accentStyle(null)).toBe('');
		expect(accentStyle('javascript:alert(1)')).toBe('');
	});
});
