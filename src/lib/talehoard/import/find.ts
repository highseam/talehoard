/**
 * Working out where a show's feed is from whatever its owner has to hand.
 *
 * Most people do not know their feed's address. They know their show's page
 * on Apple Podcasts, their website, or just its name. Each of those leads to
 * the feed: Apple's directory gives the feed for a show id or a name, and a
 * podcast's own web page names its feed in a <link rel="alternate"> tag.
 *
 * Everything here is plain reading and is tested; the fetching is in server.ts.
 */

export type Lead =
	/** An Apple Podcasts link: the number after "id" looks the show up in Apple's directory. */
	| { kind: 'apple'; id: string }
	/** A Spotify link. Spotify does not say where a show's feed lives. */
	| { kind: 'spotify' }
	/** Any other address: the feed itself, or a page that points to it. */
	| { kind: 'url'; url: string }
	/** Not an address at all: a show's name, to search for. */
	| { kind: 'name'; term: string };

/** A show that might be the one meant, and where its feed is. */
export interface Candidate {
	title: string;
	author: string | null;
	artwork: string | null;
	feedUrl: string;
}

const LOOKS_LIKE_ADDRESS = /^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?(\/\S*)?$/i;

/** What kind of thing was typed or pasted. Null when there is nothing to go on. */
export function lead(input: unknown): Lead | null {
	if (typeof input !== 'string') return null;
	const typed = input.trim();
	if (!typed) return null;
	if (!LOOKS_LIKE_ADDRESS.test(typed)) return typed.length >= 2 ? { kind: 'name', term: typed.slice(0, 120) } : null;

	let address: URL;
	try {
		address = new URL(/^https?:\/\//i.test(typed) ? typed : `https://${typed}`);
	} catch {
		return null;
	}
	const host = address.hostname.toLowerCase();
	if (host === 'podcasts.apple.com' || host === 'itunes.apple.com') {
		const id = /\/id(\d{4,})(?:[/?#]|$)/.exec(address.pathname + address.search)?.[1] ?? address.searchParams.get('id');
		if (id && /^\d{4,}$/.test(id)) return { kind: 'apple', id };
	}
	if (host === 'open.spotify.com' || host === 'spotify.link' || host === 'podcasters.spotify.com' || host === 'creators.spotify.com') {
		return { kind: 'spotify' };
	}
	return { kind: 'url', url: address.href };
}

/** Whether a fetched file is a feed (as opposed to a web page that may point to one). */
export function looksLikeFeed(text: string): boolean {
	const start = text.slice(0, 4096).replace(/^﻿/, '');
	return /<(rss|feed|rdf:RDF)[\s>]/i.test(start);
}

const attribute = (tag: string, name: string) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag)?.slice(1).find((v) => v !== undefined) ?? null;
const unescape = (value: string) => value.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0*39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

/**
 * The feeds a web page says it has: <link rel="alternate" type="application/rss+xml" href="…">.
 * RSS before Atom, and feeds of comments left out; each address once.
 */
export function feedLinks(html: string, base: string): { url: string; title: string | null }[] {
	const found: { url: string; title: string | null; rank: number }[] = [];
	for (const match of html.slice(0, 600_000).matchAll(/<link\b[^>]*>/gi)) {
		const tag = match[0];
		const rel = (attribute(tag, 'rel') ?? '').toLowerCase();
		const type = (attribute(tag, 'type') ?? '').toLowerCase();
		const href = attribute(tag, 'href');
		if (!href || !rel.split(/\s+/).includes('alternate')) continue;
		const rank = type === 'application/rss+xml' ? 0 : type === 'application/atom+xml' ? 1 : -1;
		if (rank < 0) continue;
		const title = attribute(tag, 'title');
		if (/comment/i.test(`${title ?? ''} ${href}`)) continue;
		let url: string;
		try {
			url = new URL(unescape(href), base).href;
		} catch {
			continue;
		}
		if (!/^https?:/.test(url) || found.some((f) => f.url === url)) continue;
		found.push({ url, title: title ? unescape(title).trim() || null : null, rank });
	}
	return found.sort((a, b) => a.rank - b.rank).map(({ url, title }) => ({ url, title }));
}

/** Shows in an answer from Apple's directory (a lookup by id and a search by name share one shape). */
export function candidatesFromApple(answer: unknown): Candidate[] {
	const results = (answer as { results?: unknown })?.results;
	if (!Array.isArray(results)) return [];
	const out: Candidate[] = [];
	for (const row of results as Record<string, unknown>[]) {
		const feedUrl = typeof row?.feedUrl === 'string' ? row.feedUrl : '';
		const title = typeof row?.collectionName === 'string' ? row.collectionName : typeof row?.trackName === 'string' ? row.trackName : '';
		// Shows that Apple lists without a feed address (its own exclusives, say) cannot be imported.
		if (!/^https?:\/\//i.test(feedUrl) || !title) continue;
		if (out.some((c) => c.feedUrl === feedUrl)) continue;
		out.push({
			title,
			author: typeof row.artistName === 'string' && row.artistName ? row.artistName : null,
			artwork: typeof row.artworkUrl100 === 'string' ? row.artworkUrl100 : typeof row.artworkUrl60 === 'string' ? row.artworkUrl60 : null,
			feedUrl
		});
	}
	return out;
}
