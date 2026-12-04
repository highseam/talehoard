/**
 * Read a podcast RSS feed into plain data: what the show says about itself
 * and every episode it lists. Pure, so it can be tested against real feeds.
 *
 * This reads what is there and makes nothing up. A value the feed leaves
 * out stays null and the importer leaves the matching field alone.
 */
import { parseTime } from '../time';
import { child, children, childText, parseXml, type XmlElement } from './xml';

export interface FeedFunding {
	url: string;
	label: string | null;
}

export interface FeedShow {
	title: string | null;
	/** As the feed gives it: may be HTML. */
	description: string | null;
	author: string | null;
	ownerName: string | null;
	ownerEmail: string | null;
	language: string | null;
	copyright: string | null;
	explicit: boolean;
	category: string | null;
	subcategory: string | null;
	artworkUrl: string | null;
	/** The show's own website, as the feed names it. */
	link: string | null;
	/** Where the feed says it lives (atom:link rel="self"). */
	feedUrl: string | null;
	/** The feed says it has moved to this address. */
	newFeedUrl: string | null;
	/** podcast:guid, the show's permanent id across hosts. */
	podcastGuid: string | null;
	/** podcast:locked is "yes": the owner has asked that other platforms not import it. */
	locked: boolean;
	funding: FeedFunding[];
}

export interface FeedPerson {
	name: string;
	/** Lower case, as Podcasting 2.0 names roles: host, guest, producer… */
	role: string;
}

export interface FeedTranscript {
	url: string;
	type: string;
}

export interface FeedChapter {
	start: number;
	title: string;
	url: string | null;
}

export interface FeedEpisode {
	title: string;
	guid: string;
	/** ISO date, or null when the feed's date cannot be read. */
	publishedAt: string | null;
	audioUrl: string;
	/** Bytes, as the feed states them. 0 when it does not say. */
	audioBytes: number;
	audioType: string;
	/** Seconds. */
	duration: number | null;
	number: number | null;
	season: number | null;
	episodeType: 'full' | 'trailer' | 'bonus';
	explicit: boolean;
	imageUrl: string | null;
	/** The episode's page on the show's old site. */
	link: string | null;
	/** Show notes as the feed gives them: HTML or plain text. */
	notes: string | null;
	/** itunes:subtitle: a line written to stand on its own, when the host kept it whole. */
	subtitle: string | null;
	keywords: string[];
	chapters: FeedChapter[];
	/** A Podcasting 2.0 chapters file, when chapters are not inline. */
	chaptersUrl: string | null;
	transcripts: FeedTranscript[];
	people: FeedPerson[];
}

export interface Feed {
	show: FeedShow;
	episodes: FeedEpisode[];
	/** Items left out because they have no audio attached. */
	skipped: number;
}

export class FeedError extends Error {}

const httpUrl = (value: string | null | undefined): string | null => {
	const text = value?.trim();
	if (!text || !/^https?:\/\//i.test(text)) return null;
	try {
		return new URL(text).toString();
	} catch {
		return null;
	}
};

const yes = (value: string | null | undefined) => /^(yes|true|explicit)$/i.test(value?.trim() ?? '');

const wholeNumber = (value: string | null | undefined): number | null => {
	const text = value?.trim();
	return text && /^\d{1,6}$/.test(text) ? Number(text) : null;
};

/** itunes:duration is seconds, or a clock: "3723", "1:02:03", "62:03". */
export function feedDuration(value: string | null | undefined): number | null {
	const seconds = parseTime(value ?? null);
	return seconds !== null && seconds > 0 ? Math.round(seconds) : null;
}

function isoDate(value: string | null): string | null {
	if (!value) return null;
	const time = Date.parse(value);
	return Number.isNaN(time) ? null : new Date(time).toISOString();
}

/** The type to serve audio as, from what the feed says or the file name. */
export function audioTypeFor(type: string | null | undefined, url: string): string {
	const stated = type?.trim().toLowerCase();
	if (stated && /^(audio|video)\//.test(stated)) return stated;
	const path = url.split(/[?#]/)[0].toLowerCase();
	if (path.endsWith('.m4a') || path.endsWith('.mp4')) return 'audio/mp4';
	if (path.endsWith('.ogg') || path.endsWith('.opus')) return 'audio/ogg';
	if (path.endsWith('.wav')) return 'audio/wav';
	return 'audio/mpeg';
}

function readShow(channel: XmlElement): FeedShow {
	const owner = child(channel, 'itunes:owner');
	const category = child(channel, 'itunes:category');
	const self = children(channel, 'atom:link').find((link) => link.attrs.rel === 'self');
	const locked = child(channel, 'podcast:locked');
	return {
		title: childText(channel, 'title'),
		description: childText(channel, 'description') ?? childText(channel, 'itunes:summary'),
		author: childText(channel, 'itunes:author'),
		ownerName: childText(owner, 'itunes:name'),
		ownerEmail: childText(owner, 'itunes:email'),
		language: childText(channel, 'language'),
		copyright: childText(channel, 'copyright'),
		explicit: yes(childText(channel, 'itunes:explicit')),
		category: category?.attrs.text?.trim() || null,
		subcategory: child(category, 'itunes:category')?.attrs.text?.trim() || null,
		artworkUrl: httpUrl(child(channel, 'itunes:image')?.attrs.href) ?? httpUrl(childText(child(channel, 'image'), 'url')),
		link: httpUrl(childText(channel, 'link')),
		feedUrl: httpUrl(self?.attrs.href),
		newFeedUrl: httpUrl(childText(channel, 'itunes:new-feed-url')),
		podcastGuid: childText(channel, 'podcast:guid'),
		locked: yes(locked?.text),
		funding: children(channel, 'podcast:funding')
			.map((tag) => ({ url: httpUrl(tag.attrs.url), label: tag.text.replace(/\s+/g, ' ').trim() || null }))
			.filter((link): link is FeedFunding => link.url !== null)
	};
}

function readChapters(item: XmlElement): FeedChapter[] {
	const chapters: FeedChapter[] = [];
	for (const tag of children(child(item, 'psc:chapters'), 'psc:chapter')) {
		const start = parseTime(tag.attrs.start ?? null);
		const title = tag.attrs.title?.replace(/\s+/g, ' ').trim();
		if (start === null || !title) continue;
		chapters.push({ start, title, url: httpUrl(tag.attrs.href) });
	}
	return chapters.sort((a, b) => a.start - b.start);
}

function readEpisode(item: XmlElement): FeedEpisode | null {
	const enclosure = children(item, 'enclosure').find((tag) => httpUrl(tag.attrs.url));
	const audioUrl = httpUrl(enclosure?.attrs.url);
	if (!audioUrl) return null;
	const title = (childText(item, 'title') ?? childText(item, 'itunes:title') ?? '').replace(/\s+/g, ' ').trim();
	const type = childText(item, 'itunes:episodeType')?.toLowerCase();
	const notes = childText(item, 'content:encoded') ?? childText(item, 'description') ?? childText(item, 'itunes:summary');
	const chaptersTag = child(item, 'podcast:chapters');
	const people: FeedPerson[] = [];
	for (const tag of children(item, 'podcast:person')) {
		const name = tag.text.replace(/\s+/g, ' ').trim();
		if (name) people.push({ name, role: (tag.attrs.role ?? 'host').trim().toLowerCase() || 'host' });
	}
	return {
		title: title || 'Untitled episode',
		// RSS lets an item go without a guid; the audio address is the usual stand-in.
		guid: childText(item, 'guid') ?? audioUrl,
		publishedAt: isoDate(childText(item, 'pubDate')),
		audioUrl,
		audioBytes: Number(enclosure?.attrs.length) > 0 ? Math.round(Number(enclosure?.attrs.length)) : 0,
		audioType: audioTypeFor(enclosure?.attrs.type, audioUrl),
		duration: feedDuration(childText(item, 'itunes:duration')),
		number: wholeNumber(childText(item, 'itunes:episode')) ?? wholeNumber(childText(item, 'podcast:episode')),
		season: wholeNumber(childText(item, 'itunes:season')) ?? wholeNumber(childText(item, 'podcast:season')),
		episodeType: type === 'trailer' || type === 'bonus' ? type : 'full',
		explicit: yes(childText(item, 'itunes:explicit')),
		imageUrl:
			httpUrl(child(item, 'itunes:image')?.attrs.href) ??
			httpUrl(child(item, 'podcast:image')?.attrs.href) ??
			httpUrl(child(item, 'media:thumbnail')?.attrs.url),
		link: httpUrl(childText(item, 'link')),
		notes,
		subtitle: childText(item, 'itunes:subtitle'),
		keywords: (childText(item, 'itunes:keywords') ?? '')
			.split(',')
			.map((word) => word.replace(/\s+/g, ' ').trim())
			.filter(Boolean),
		chapters: readChapters(item),
		chaptersUrl: httpUrl(chaptersTag?.attrs.url),
		transcripts: children(item, 'podcast:transcript')
			.map((tag) => ({ url: httpUrl(tag.attrs.url), type: (tag.attrs.type ?? '').trim().toLowerCase() }))
			.filter((t): t is FeedTranscript => t.url !== null),
		people
	};
}

/**
 * Parse feed XML. Throws FeedError, with words fit to show the person who
 * pasted the address, when the text is not a podcast feed.
 */
export function readFeed(xml: string): Feed {
	const root = parseXml(xml);
	if (!root) throw new FeedError('That is not a feed: there is no XML in it.');
	if (root.name === 'feed') {
		throw new FeedError('That is an Atom feed. Podcast feeds are RSS; look for the address podcast apps use.');
	}
	if (root.name === 'html') {
		throw new FeedError('That address is a web page, not a feed. Look for the RSS address in your host’s settings.');
	}
	const channel = child(root, 'channel');
	if (root.name !== 'rss' || !channel) throw new FeedError('That is not a podcast RSS feed.');

	const episodes: FeedEpisode[] = [];
	const seen = new Set<string>();
	let skipped = 0;
	for (const item of children(channel, 'item')) {
		const episode = readEpisode(item);
		// No audio: a blog post in the same feed. A repeated guid: the feed lists it twice.
		if (!episode || seen.has(episode.guid)) {
			skipped++;
			continue;
		}
		seen.add(episode.guid);
		episodes.push(episode);
	}
	// Newest first, whatever order the feed uses. Undated ones go last.
	episodes.sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''));
	return { show: readShow(channel), episodes, skipped };
}
