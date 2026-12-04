import { describe, expect, it } from 'vitest';
import { supportLabel, supportLinks, supportUrl } from './support';

describe('supportUrl', () => {
	it('accepts https addresses only', () => {
		expect(supportUrl(' https://www.patreon.com/show ')).toBe('https://www.patreon.com/show');
		expect(supportUrl('http://www.patreon.com/show')).toBeNull();
		expect(supportUrl('javascript:alert(1)')).toBeNull();
		expect(supportUrl('patreon.com/show')).toBeNull();
		expect(supportUrl('https://localhost/pay')).toBeNull();
		expect(supportUrl(null)).toBeNull();
	});
});

describe('supportLabel', () => {
	it('uses what the editor typed, tidied and capped for the feed', () => {
		expect(supportLabel('https://example.com/join', '  Become   a member ')).toBe('Become a member');
		expect(supportLabel('https://example.com/join', 'x'.repeat(300))).toHaveLength(128);
	});

	it('names well-known places when nothing was typed', () => {
		expect(supportLabel('https://www.patreon.com/show')).toBe('Support on Patreon');
		expect(supportLabel('https://ko-fi.com/show', '')).toBe('Support on Ko-fi');
		expect(supportLabel('https://opencollective.com/show')).toBe('Support on Open Collective');
		expect(supportLabel('https://liberapay.com/show')).toBe('Support on Liberapay');
		expect(supportLabel('https://github.com/sponsors/someone')).toBe('Sponsor on GitHub');
		expect(supportLabel('https://github.com/someone/repo')).toBe('Support the show');
	});

	it('does not mistake a look-alike host for a known one', () => {
		expect(supportLabel('https://notpatreon.com/show')).toBe('Support the show');
		expect(supportLabel('https://patreon.com.example.net/show')).toBe('Support the show');
	});

	it('falls back to plain words for anywhere else, such as a show’s own members page', () => {
		expect(supportLabel('https://members.myshow.fm/')).toBe('Support the show');
	});
});

describe('supportLinks', () => {
	it('keeps usable rows in order and drops the rest', () => {
		expect(
			supportLinks([
				{ url: 'https://www.patreon.com/show', label: 'Join the club' },
				{ url: 'http://insecure.example/pay' },
				{ url: 'https://ko-fi.com/show' },
				{ url: 'https://www.patreon.com/show', label: 'A repeat' },
				{ label: 'No address' },
				null
			])
		).toEqual([
			{ url: 'https://www.patreon.com/show', label: 'Join the club' },
			{ url: 'https://ko-fi.com/show', label: 'Support on Ko-fi' }
		]);
		expect(supportLinks(undefined)).toEqual([]);
	});
});
