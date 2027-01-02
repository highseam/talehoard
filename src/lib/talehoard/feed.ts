/**
 * RSS 2.0 podcast feed with the iTunes and Podcasting 2.0 namespaces.
 * A pure function of its input, so it can be tested without a server.
 */
import type { EpisodeView, ShowView } from './types';
import { absolute } from './url';

export interface FeedInput {
	show: ShowView;
	episodes: EpisodeView[];
	/** Origin of the site, no trailing slash: https://example.com */
	siteUrl: string;
	/** Absolute URL the feed is served from. */
	feedUrl: string;
	/** Build time; passed in so output is deterministic in tests. */
	now?: Date;
}

export function escapeXml(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&apos;')
		// Characters XML 1.0 does not allow at all.
		.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
}

/**
 * Wrap an enclosure URL in analytics prefixes (OP3, Podtrac and the like).
 * The convention is prefix + URL without its scheme, applied right to left
 * so the first prefix in the list is the outermost redirect:
 *
 *   ['https://op3.dev/e/'] + https://example.com/a.mp3
 *     → https://op3.dev/e/example.com/a.mp3
 *
 * A plain-http URL keeps its scheme, since prefix services assume https.
 */
export function applyPrefixes(url: string, prefixes: string[]): string {
	let wrapped = url;
	for (const raw of [...prefixes].reverse()) {
		const prefix = raw.trim();
		if (!/^https?:\/\//i.test(prefix)) continue;
		const base = prefix.endsWith('/') ? prefix : `${prefix}/`;
		wrapped = `${base}${wrapped.replace(/^https:\/\//i, '')}`;
	}
	return wrapped;
}

function tag(name: string, value: string | number | null | undefined, indent = '\t\t'): string {
	if (value === null || value === undefined || value === '') return '';
	return `${indent}<${name}>${escapeXml(String(value))}</${name}>\n`;
}

function personTags(episode: EpisodeView): string {
	const out: string[] = [];
	// A character was not really there, and apps list these as real people.
	for (const person of episode.hosts.filter((person) => !person.fictional))
		out.push(`\t\t\t<podcast:person role="host">${escapeXml(person.name)}</podcast:person>\n`);
	for (const person of episode.guests.filter((person) => !person.fictional))
		out.push(`\t\t\t<podcast:person role="guest">${escapeXml(person.name)}</podcast:person>\n`);
	return out.join('');
}

function item(episode: EpisodeView, input: FeedInput): string {
	const { show, siteUrl } = input;
	const audio = episode.audio!;
	const link = `${siteUrl}/episodes/${episode.slug}`;
	// Audio at another host goes out exactly as it came in. Its address often
	// carries that host's own stats prefixes already, and adding ours on top
	// would count listeners who never touch this site's files.
	const enclosure = audio.remote ? audio.path : applyPrefixes(absolute(siteUrl, audio.path), show.trackingPrefixes);
	const cover = episode.coverUrl ?? show.artworkUrl;
	let xml = '\t\t<item>\n';
	xml += tag('title', episode.title, '\t\t\t');
	xml += tag('link', link, '\t\t\t');
	xml += `\t\t\t<guid isPermaLink="false">${escapeXml(episode.guid)}</guid>\n`;
	if (episode.publishedAt) xml += tag('pubDate', new Date(episode.publishedAt).toUTCString(), '\t\t\t');
	xml += tag('description', episode.excerpt ?? '', '\t\t\t');
	xml += `\t\t\t<enclosure url="${escapeXml(enclosure)}" length="${audio.bytes}" type="${escapeXml(audio.mimeType)}"/>\n`;
	if (audio.duration) xml += tag('itunes:duration', Math.round(audio.duration), '\t\t\t');
	xml += tag('itunes:episode', episode.number, '\t\t\t');
	xml += tag('itunes:season', episode.season, '\t\t\t');
	xml += tag('itunes:episodeType', episode.episodeType, '\t\t\t');
	xml += tag('itunes:explicit', episode.explicit || show.explicit ? 'true' : 'false', '\t\t\t');
	if (cover) xml += `\t\t\t<itunes:image href="${escapeXml(absolute(siteUrl, cover))}"/>\n`;
	if (episode.hasTimedTranscript)
		xml += `\t\t\t<podcast:transcript url="${escapeXml(`${link}/transcript.vtt`)}" type="text/vtt"/>\n`;
	if (episode.chapters.length)
		xml += `\t\t\t<podcast:chapters url="${escapeXml(`${link}/chapters.json`)}" type="application/json+chapters"/>\n`;
	xml += personTags(episode);
	xml += '\t\t</item>\n';
	return xml;
}

export function buildFeed(input: FeedInput): string {
	const { show, siteUrl, feedUrl } = input;
	const now = input.now ?? new Date();

	// Only episodes that are ours to distribute: hosted, with audio, already out.
	const episodes = input.episodes
		.filter((e) => e.source === 'hosted' && e.audio && e.publishedAt && new Date(e.publishedAt) <= now)
		.sort((a, b) => new Date(b.publishedAt!).getTime() - new Date(a.publishedAt!).getTime());

	let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
	xml +=
		'<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:podcast="https://podcastindex.org/namespace/1.0">\n';
	xml += '\t<channel>\n';
	xml += tag('title', show.title);
	xml += tag('link', siteUrl);
	xml += `\t\t<atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml"/>\n`;
	xml += tag('description', show.description);
	xml += tag('language', show.language);
	xml += tag('copyright', show.copyright);
	xml += tag('lastBuildDate', (episodes[0]?.publishedAt ? new Date(episodes[0].publishedAt) : now).toUTCString());
	xml += tag('generator', 'Talehoard');
	// After a move: the old feed redirects here, and this tells Apple Podcasts the same thing from this end.
	if (show.moved) xml += tag('itunes:new-feed-url', feedUrl);
	xml += tag('itunes:author', show.author);
	// A story is offered from its first episode, a show of separate episodes from its latest.
	xml += tag('itunes:type', show.order === 'story' ? 'serial' : 'episodic');
	xml += tag('itunes:explicit', show.explicit ? 'true' : 'false');
	// A hidden show asks Apple Podcasts, and the directories that follow its tags, not to list it.
	if (show.hidden) xml += tag('itunes:block', 'Yes');
	if (show.ownerEmail) {
		xml += '\t\t<itunes:owner>\n';
		xml += tag('itunes:name', show.ownerName ?? show.author, '\t\t\t');
		xml += tag('itunes:email', show.ownerEmail, '\t\t\t');
		xml += '\t\t</itunes:owner>\n';
	}
	if (show.artworkUrl) {
		const artwork = absolute(siteUrl, show.artworkUrl);
		xml += `\t\t<itunes:image href="${escapeXml(artwork)}"/>\n`;
		xml += `\t\t<image>\n${tag('url', artwork, '\t\t\t')}${tag('title', show.title, '\t\t\t')}${tag('link', siteUrl, '\t\t\t')}\t\t</image>\n`;
	}
	if (show.category) {
		const [main, sub] = show.category.split('>').map((part) => part.trim());
		xml += sub
			? `\t\t<itunes:category text="${escapeXml(main)}">\n\t\t\t<itunes:category text="${escapeXml(sub)}"/>\n\t\t</itunes:category>\n`
			: `\t\t<itunes:category text="${escapeXml(main)}"/>\n`;
	}
	// Whether other hosts may import this feed. The owner's address lets a host
	// that honours the lock check who is asking for a move.
	const owner = show.ownerEmail ? ` owner="${escapeXml(show.ownerEmail)}"` : '';
	xml += `\t\t<podcast:locked${owner}>${show.locked ? 'yes' : 'no'}</podcast:locked>\n`;
	if (show.podcastGuid) xml += tag('podcast:guid', show.podcastGuid);
	// Podcasting 2.0 funding links. Apps that know the tag show a support button.
	for (const link of show.support) {
		xml += `\t\t<podcast:funding url="${escapeXml(link.url)}">${escapeXml(link.label)}</podcast:funding>\n`;
	}
	for (const episode of episodes) xml += item(episode, input);
	xml += '\t</channel>\n</rss>\n';
	return xml;
}
