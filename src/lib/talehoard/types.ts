/** View models: what the feed and the pages work with, independent of the CMS documents. */
import type { RichTextNode } from 'highseam/core/richtext.js';
import type { SupportLink } from './support';
import type { SchemeName, ThemeName } from './themes';
import type { TranscriptSegment } from './transcript';

export interface PersonView {
	id: string;
	name: string;
	slug: string | null;
	role: string | null;
	bio: string | null;
	photoUrl: string | null;
	links: { label: string; url: string }[];
	/** A character in the story, not somebody who was really there. */
	fictional?: boolean;
}

export interface ChapterView {
	start: number;
	/** Empty for a change of picture part-way through a chapter: it is not a chapter of its own. */
	title: string;
	url: string | null;
	/** Media document of the chapter's picture, when it has one. */
	imageId?: string;
	/** The picture itself. Filled in for a single episode, not in lists. */
	image?: { url: string; alt: string };
}

export interface ListenLink {
	platform: string;
	url: string;
}

export interface EmbedView {
	provider: string;
	embedId: string;
	title: string | null;
	thumbUrl: string | null;
}

export interface AudioView {
	/**
	 * Where the audio is: a site-relative URL of the audio route
	 * (/audio/abc.mp3), or a full address when it is kept at another host.
	 */
	path: string;
	/** True when the audio is at another host: served, counted and paid for there. */
	remote: boolean;
	/** 0 when unknown, which only a remote file can be. */
	bytes: number;
	mimeType: string;
	/** Seconds. Null until the file has been probed. */
	duration: number | null;
}

export interface EpisodeView {
	id: string;
	slug: string;
	title: string;
	/** 'hosted' episodes carry audio and appear in the feed; 'external' ones are embeds of someone else's show. */
	source: 'hosted' | 'external';
	number: number | null;
	season: number | null;
	episodeType: 'full' | 'trailer' | 'bonus';
	publishedAt: string | null;
	excerpt: string | null;
	explicit: boolean;
	guid: string;
	audio: AudioView | null;
	coverUrl: string | null;
	embed: EmbedView | null;
	listenLinks: ListenLink[];
	hosts: PersonView[];
	guests: PersonView[];
	topics: string[];
	chapters: ChapterView[];
	/** Parsed lines. Empty in lists, where only `hasTimedTranscript` is filled in. */
	transcript: TranscriptSegment[];
	/** Whether a transcript with timestamps exists, so the feed can link to it. */
	hasTimedTranscript: boolean;
	/** Structured rich text nodes, rendered with highseam's RichTextRenderer. */
	notes: unknown;
	seoTitle: string | null;
	seoDescription: string | null;
	/** For a bonus episode: the one it is best heard after. */
	after?: AfterView | null;
}

/** Where a bonus episode fits. No title, so it gives nothing away about an episode that is not out. */
export interface AfterView {
	id: string;
	season: number | null;
	number: number | null;
	/** Its page, once it is out. */
	slug: string | null;
}

/**
 * All the public is told about an episode that is announced and not out yet.
 * Built field by field from the document, never by copying it: whatever is
 * added here is public weeks before the episode is.
 */
export interface TeaserView {
	slug: string;
	title: string;
	excerpt: string | null;
	season: number | null;
	number: number | null;
	episodeType: EpisodeView['episodeType'];
	publishedAt: string;
	/** Days until then in the show's time zone. 0 is today. */
	inDays: number;
}

/** What a show says about one of its seasons. All optional. */
export interface SeasonInfo {
	number: number;
	name: string | null;
	intro: string | null;
	imageUrl: string | null;
}

export interface SeasonTab {
	/** "2", or "bonus". */
	key: string;
	label: string;
	href: string;
}

export type SeasonItem =
	| { kind: 'episode'; episode: EpisodeView; playable: PlayerEpisode | null }
	| { kind: 'teaser'; teaser: TeaserView }
	/** A bonus episode that fits here, pointed at from the main story. */
	| { kind: 'detour'; slug: string; title: string };

/** One season of a story, and the way in to the rest. */
export interface StoryView {
	tabs: SeasonTab[];
	/** Null before anything is out or announced. */
	current: { key: string; label: string; name: string | null; intro: string | null; imageUrl: string | null } | null;
	items: SeasonItem[];
	/** For somebody new. */
	first: PlacedEpisode | null;
	/** For somebody who is up to date. */
	latest: PlacedEpisode | null;
	/** The next one to come out, where it has been announced. */
	next: TeaserView | null;
}

export interface ShowView {
	title: string;
	description: string;
	author: string;
	ownerName: string | null;
	ownerEmail: string | null;
	language: string;
	/** The show's own address ("https://podcast.example.com"), once it has one; null means wherever it is reached. */
	siteAddress: string | null;
	/** IANA zone that decides which day a release date means; UTC until one is known. */
	timeZone: string;
	/** False until a zone has been saved, so the admin can offer the browser's. */
	timeZoneSet: boolean;
	category: string | null;
	explicit: boolean;
	copyright: string | null;
	artworkUrl: string | null;
	/** podcast:guid, kept from the host a show was imported from. */
	podcastGuid: string | null;
	/** The owner asks other hosts not to import this feed. */
	locked: boolean;
	/** Live but not for the public yet: search engines and directories are asked to stay away. */
	hidden: boolean;
	/** The show moved here from another host: the feed names itself as the new address. */
	moved: boolean;
	/**
	 * The show stays at its host, and this site is its website: episodes are
	 * published there and picked up here from the host's feed.
	 */
	follows: boolean;
	/** The feed to send subscribers to: the host's when the site follows one, otherwise this site's own. */
	feedHref: string;
	/** 'newest' lists the latest first. 'story' is told in order: seasons, oldest first, with a place to start. */
	order: 'newest' | 'story';
	/** What the show says about its seasons, by number. */
	seasons: SeasonInfo[];
	/** What this show calls its bonus episodes. */
	bonusLabel: string;
	/** The regular voices, introduced on the home page. */
	hosts: PersonView[];
	/** Where an episode's transcript is shown: under the notes, in a tab, or on its own page. */
	transcriptLayout: 'below' | 'tabs' | 'page';
	links: ListenLink[];
	/** Where listeners can back the show. The first is the main one. */
	support: SupportLink[];
	/** Analytics prefixes applied to enclosure URLs in the feed, in order. */
	trackingPrefixes: string[];
	theme: ThemeName;
	scheme: SchemeName;
	/** The show's own accent as #rrggbb, or null to use the theme's. */
	accent: string | null;
}

export interface ImageView {
	url: string;
	alt: string;
	caption: string | null;
	credit: string | null;
	/** CSS object-position: the part to keep when the picture is cropped. */
	position: string;
}

export interface PageView {
	id: string;
	slug: string;
	title: string;
	intro: string | null;
	image: ImageView | null;
	/** Rich text nodes, with Talehoard's blocks among them. See `sections` in pages.ts. */
	body: RichTextNode[];
	seoTitle: string | null;
	seoDescription: string | null;
}

export interface PlacedEpisode {
	episode: EpisodeView;
	playable: PlayerEpisode | null;
}

/** What the pictures and blocks on a page point at, by id. */
export interface PageRefs {
	images: Record<string, ImageView>;
	people: Record<string, PersonView>;
	episodes: Record<string, PlacedEpisode>;
	latest: PlacedEpisode | null;
	first: PlacedEpisode | null;
	everyone: PersonView[];
}

/** The subset the player needs; small enough to hand between pages. */
export interface PlayerEpisode {
	slug: string;
	title: string;
	showTitle: string;
	audioUrl: string;
	duration: number | null;
	coverUrl: string | null;
	/** Its chapters have pictures. */
	pictured?: boolean;
	number?: number | null;
}

/** What the player fetches about an episode once it starts. */
export interface PlayerDetails {
	chapters: ChapterView[];
	lines: TranscriptSegment[];
	/** The episodes around this one in the order they came out, this one among them. */
	nearby: PlayerEpisode[];
}
