import { describe, expect, it } from 'vitest';
import { fetchBytes, fetchFeed, FetchProblem, publicUrl } from './server';

describe('publicUrl', () => {
	it('accepts ordinary web addresses', () => {
		expect(publicUrl('https://feeds.example.com/show.rss')?.toString()).toBe('https://feeds.example.com/show.rss');
		expect(publicUrl('  http://example.org/feed?x=1 ')?.host).toBe('example.org');
	});

	it('refuses anything that is not http, or points at this machine or its network', () => {
		for (const address of [
			'ftp://example.com/feed',
			'file:///etc/passwd',
			'javascript:alert(1)',
			'http://localhost:5173/feed.xml',
			'http://app.localhost/feed',
			'http://127.0.0.1/feed',
			'http://10.0.0.5/feed',
			'http://192.168.1.10/feed',
			'http://172.20.0.1/feed',
			'http://169.254.169.254/latest/meta-data',
			'http://[::1]/feed',
			'http://printer.local/feed',
			'http://intranet/feed',
			'not a url',
			'',
			42
		]) {
			expect(publicUrl(address), String(address)).toBeNull();
		}
	});
});

const respond = (body: string | Uint8Array, init: ResponseInit = {}) =>
	(async () => new Response(body as BodyInit, init)) as unknown as typeof fetch;
const options = { maxBytes: 1000, timeoutMs: 1000, accept: '*/*' };
const address = new URL('https://feeds.example.com/show.rss');

describe('fetchBytes', () => {
	it('returns the bytes and the stated type', async () => {
		const file = await fetchBytes(address, { ...options, fetch: respond('<rss/>', { headers: { 'content-type': 'Application/RSS+XML; charset=utf-8' } }) });
		expect(new TextDecoder().decode(file.bytes)).toBe('<rss/>');
		expect(file.type).toBe('application/rss+xml');
	});

	it('refuses a file that states it is too big, without reading it', async () => {
		const doFetch = respond('x', { headers: { 'content-length': '5000' } });
		await expect(fetchBytes(address, { ...options, fetch: doFetch })).rejects.toThrow('too big');
	});

	it('stops reading a file that turns out too big', async () => {
		await expect(fetchBytes(address, { ...options, fetch: respond('x'.repeat(5000)) })).rejects.toThrow(FetchProblem);
	});

	it('says which host refused or could not be reached', async () => {
		await expect(fetchBytes(address, { ...options, fetch: respond('gone', { status: 404 }) })).rejects.toThrow('feeds.example.com answered 404.');
		const failing = (async () => {
			throw new TypeError('fetch failed');
		}) as unknown as typeof fetch;
		await expect(fetchBytes(address, { ...options, fetch: failing })).rejects.toThrow('Could not reach feeds.example.com.');
	});
});

describe('fetchFeed', () => {
	it('decodes the feed as text', async () => {
		const feed = await fetchFeed(address, respond('<rss><channel><title>Café</title></channel></rss>'));
		expect(feed.xml).toContain('Café');
		expect(feed.url).toBe('https://feeds.example.com/show.rss');
	});
});
