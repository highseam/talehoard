import { describe, expect, it } from 'vitest';
import { absolute, elsewhere, isFreeAddress, isLocalHost, siteOrigin } from './url';

describe('siteOrigin', () => {
	it('takes an address however it was typed and gives one form back', () => {
		expect(siteOrigin('https://podcast.example.com')).toBe('https://podcast.example.com');
		expect(siteOrigin('  podcast.example.com ')).toBe('https://podcast.example.com');
		expect(siteOrigin('https://Podcast.Example.com/')).toBe('https://podcast.example.com');
	});

	it('refuses what is not a bare web address', () => {
		for (const bad of ['', '   ', 'podcast', 'https://example.com/show', 'https://example.com/?a=1', 'ftp://example.com', 'https://me:pw@example.com', 42, null]) {
			expect(siteOrigin(bad)).toBeNull();
		}
	});
});

describe('kinds of address', () => {
	it('knows a developer machine and the free address from a domain of the owner\'s', () => {
		expect(isLocalHost('localhost')).toBe(true);
		expect(isLocalHost('127.0.0.1')).toBe(true);
		expect(isLocalHost('show.test')).toBe(true);
		expect(isLocalHost('podcast.example.com')).toBe(false);
		expect(isFreeAddress('nowhere-else-to-be.someone.workers.dev')).toBe(true);
		expect(isFreeAddress('podcast.example.com')).toBe(false);
	});
});

describe('elsewhere', () => {
	const own = 'https://podcast.example.com';
	const at = (address: string) => new URL(address);

	it('sends public reading at another address to the show\'s own, path and query kept', () => {
		expect(elsewhere(at('https://show.someone.workers.dev/'), 'GET', own)).toBe('https://podcast.example.com/');
		expect(elsewhere(at('https://show.someone.workers.dev/feed.xml'), 'GET', own)).toBe('https://podcast.example.com/feed.xml');
		expect(elsewhere(at('https://show.someone.workers.dev/episodes/one?t=90'), 'HEAD', own)).toBe('https://podcast.example.com/episodes/one?t=90');
		expect(elsewhere(at('https://show.someone.workers.dev/audio/abc/one.mp3'), 'GET', own)).toBe('https://podcast.example.com/audio/abc/one.mp3');
	});

	it('answers here when there is nothing to move to, or the request is already there', () => {
		expect(elsewhere(at('https://show.someone.workers.dev/'), 'GET', null)).toBeNull();
		expect(elsewhere(at('https://podcast.example.com/feed.xml'), 'GET', own)).toBeNull();
	});

	it('never moves the admin, the API, a write, or a developer machine', () => {
		expect(elsewhere(at('https://show.someone.workers.dev/admin'), 'GET', own)).toBeNull();
		expect(elsewhere(at('https://show.someone.workers.dev/admin/globals/show'), 'GET', own)).toBeNull();
		expect(elsewhere(at('https://show.someone.workers.dev/api/episodes'), 'GET', own)).toBeNull();
		expect(elsewhere(at('https://show.someone.workers.dev/episodes/one'), 'POST', own)).toBeNull();
		expect(elsewhere(at('http://localhost:5173/feed.xml'), 'GET', own)).toBeNull();
		// A page whose name merely starts the same way is still a public page.
		expect(elsewhere(at('https://show.someone.workers.dev/administrivia'), 'GET', own)).toBe('https://podcast.example.com/administrivia');
	});
});

describe('absolute', () => {
	it('joins a site path to an address and leaves a full address alone', () => {
		expect(absolute('https://podcast.example.com', '/media/a.png')).toBe('https://podcast.example.com/media/a.png');
		expect(absolute('https://podcast.example.com', 'https://cdn.example.net/a.png')).toBe('https://cdn.example.net/a.png');
	});
});
