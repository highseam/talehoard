import { describe, expect, it } from 'vitest';
import {
	appName,
	classifyRequest,
	dayRange,
	isBot,
	isSameSite,
	listenerAddress,
	listenerId,
	minuteBytes,
	shiftDay,
	utcDay
} from './stats';

const APPLE = 'Podcasts/1650.20 CFNetwork/1335.0.3 Darwin/21.6.0';
const CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const request = { method: 'GET', status: 200, bytes: 5_000_000, userAgent: APPLE };

describe('classifyRequest', () => {
	it('accepts a podcast app fetching a file', () => {
		expect(classifyRequest(request)).toEqual({ kind: 'hit', app: 'Apple Podcasts' });
		expect(classifyRequest({ ...request, status: 206 })).toEqual({ kind: 'hit', app: 'Apple Podcasts' });
	});

	it('ignores anything that did not send audio', () => {
		expect(classifyRequest({ ...request, method: 'HEAD' })).toEqual({ kind: 'ignore' });
		expect(classifyRequest({ ...request, status: 304 })).toEqual({ kind: 'ignore' });
		expect(classifyRequest({ ...request, status: 416 })).toEqual({ kind: 'ignore' });
		expect(classifyRequest({ ...request, status: 404 })).toEqual({ kind: 'ignore' });
	});

	it('leaves the site’s own pages and the admin to the player report', () => {
		expect(classifyRequest({ ...request, userAgent: CHROME, sameSite: true })).toEqual({ kind: 'ignore' });
		expect(classifyRequest({ ...request, staff: true })).toEqual({ kind: 'ignore' });
	});

	it('filters bots, probes, data centres and nameless requests', () => {
		expect(classifyRequest({ ...request, userAgent: 'curl/8.4.0' })).toEqual({ kind: 'filtered', reason: 'bot' });
		expect(classifyRequest({ ...request, userAgent: '  ' })).toEqual({ kind: 'filtered', reason: 'no-agent' });
		expect(classifyRequest({ ...request, userAgent: null })).toEqual({ kind: 'filtered', reason: 'no-agent' });
		expect(classifyRequest({ ...request, status: 206, bytes: 2, userAgent: 'AppleCoreMedia/1.0.0.21G93 (iPhone; U; CPU OS 17_6 like Mac OS X)' })).toEqual({
			kind: 'filtered',
			reason: 'probe'
		});
		expect(classifyRequest({ ...request, asn: 16509 })).toEqual({ kind: 'filtered', reason: 'datacentre' });
		// Cloudflare carries iCloud Private Relay, so it is not treated as a data centre.
		expect(classifyRequest({ ...request, asn: 13335 }).kind).toBe('hit');
	});
});

describe('user agents', () => {
	it('names common apps', () => {
		expect(appName(APPLE)).toBe('Apple Podcasts');
		expect(appName('Spotify/8.9.10 iOS/17.2 (iPhone14,5)')).toBe('Spotify');
		expect(appName('Overcast/3.0 (+http://overcast.fm/; iOS podcast app)')).toBe('Overcast');
		expect(appName('Pocket Casts')).toBe('Pocket Casts');
		expect(appName('AntennaPod/3.2.0')).toBe('AntennaPod');
		expect(appName('AppleCoreMedia/1.0.0.21G93 (iPhone; U; CPU OS 17_6 like Mac OS X; en_au)')).toBe('Apple devices (streaming)');
		expect(appName(CHROME)).toBe('Web browser');
		expect(appName('SomethingNew/1.0')).toBe('Other apps');
	});

	it('tells directory and feed fetchers from the apps that share their name', () => {
		expect(isBot('Spotify/1.0')).toBe(true);
		expect(isBot('Spotify/8.9.10 iOS/17.2 (iPhone14,5)')).toBe(false);
		expect(isBot('Overcast/1.0 Podcast Sync (123 subscribers; feed-id=456; +http://overcast.fm/)')).toBe(true);
		expect(isBot('Overcast/3.0 (+http://overcast.fm/; iOS podcast app)')).toBe(false);
		expect(isBot('iTMS')).toBe(true);
		expect(isBot('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)')).toBe(true);
		expect(isBot('python-requests/2.31.0')).toBe(true);
		expect(isBot(APPLE)).toBe(false);
		expect(isBot(CHROME)).toBe(false);
		expect(isBot('CastBox/8.2.1 (Android 13)')).toBe(false);
	});
});

describe('minuteBytes', () => {
	it('is the tag plus a minute at the average bitrate', () => {
		// 10 minutes of audio after a 100 kB tag: a minute is a tenth of the audio.
		expect(minuteBytes({ size: 10_100_000, duration: 600, audioStart: 100_000 })).toBe(1_100_000);
		expect(minuteBytes({ size: 10_000_000, duration: 600 })).toBe(1_000_000);
	});

	it('needs the whole file when it is short or its length is unknown', () => {
		expect(minuteBytes({ size: 400_000, duration: 45 })).toBe(400_000);
		expect(minuteBytes({ size: 400_000, duration: 60 })).toBe(400_000);
		expect(minuteBytes({ size: 400_000, duration: null })).toBe(400_000);
	});

	it('never asks for more than the file holds', () => {
		expect(minuteBytes({ size: 1_000_000, duration: 61, audioStart: 900_000 })).toBeLessThanOrEqual(1_000_000);
		expect(minuteBytes({ size: 1_000_000, duration: 600, audioStart: 5_000_000 })).toBe(1_000_000);
	});
});

describe('listeners', () => {
	it('keeps IPv4 whole and cuts IPv6 to its /64', () => {
		expect(listenerAddress('203.0.113.7')).toBe('203.0.113.7');
		expect(listenerAddress('::ffff:203.0.113.7')).toBe('203.0.113.7');
		expect(listenerAddress('2001:0db8:85a3:0000:1111:2222:3333:4444')).toBe('2001:db8:85a3:0::/64');
		expect(listenerAddress('2001:db8:85a3::8a2e:370:7334')).toBe('2001:db8:85a3:0::/64');
		expect(listenerAddress('2001:db8::1')).toBe('2001:db8:0:0::/64');
		expect(listenerAddress('[::1]')).toBe('0:0:0:0::/64');
	});

	it('gives two devices on one IPv6 network the same address', () => {
		expect(listenerAddress('2001:db8:1:2:aaaa:bbbb:cccc:dddd')).toBe(listenerAddress('2001:db8:1:2::9'));
		expect(listenerAddress('2001:db8:1:2::9')).not.toBe(listenerAddress('2001:db8:1:3::9'));
	});

	it('makes an id that depends on salt, address and app, and shows none of them', async () => {
		const id = await listenerId('salt-a', '203.0.113.7', APPLE);
		expect(id).toMatch(/^[0-9a-f]{32}$/);
		expect(await listenerId('salt-a', '203.0.113.7', APPLE)).toBe(id);
		expect(await listenerId('salt-b', '203.0.113.7', APPLE)).not.toBe(id);
		expect(await listenerId('salt-a', '203.0.113.8', APPLE)).not.toBe(id);
		expect(await listenerId('salt-a', '203.0.113.7', CHROME)).not.toBe(id);
		expect(id).not.toContain('203');
	});
});

describe('days', () => {
	it('uses UTC calendar days', () => {
		expect(utcDay(Date.parse('2026-12-04T23:59:59Z'))).toBe('2026-12-04');
		expect(utcDay(Date.parse('2026-12-05T10:30:00+11:00'))).toBe('2026-12-04');
	});

	it('steps across months and years', () => {
		expect(shiftDay('2026-12-01', -1)).toBe('2026-11-30');
		expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01');
		expect(dayRange('2026-03-02', 4)).toEqual(['2026-02-27', '2026-02-28', '2026-03-01', '2026-03-02']);
	});
});

describe('isSameSite', () => {
	const origin = 'https://show.example';
	it('trusts the browser’s own label first', () => {
		expect(isSameSite(new Headers({ 'sec-fetch-site': 'same-origin' }), origin)).toBe(true);
		expect(isSameSite(new Headers({ 'sec-fetch-site': 'cross-site', referer: `${origin}/` }), origin)).toBe(false);
		expect(isSameSite(new Headers({ 'sec-fetch-site': 'none' }), origin)).toBe(false);
	});

	it('falls back to where the request says it came from', () => {
		expect(isSameSite(new Headers({ referer: `${origin}/episodes/one` }), origin)).toBe(true);
		expect(isSameSite(new Headers({ origin }), origin)).toBe(true);
		expect(isSameSite(new Headers({ referer: 'https://elsewhere.example/' }), origin)).toBe(false);
		expect(isSameSite(new Headers({ referer: 'not a url' }), origin)).toBe(false);
		expect(isSameSite(new Headers(), origin)).toBe(false);
	});
});
