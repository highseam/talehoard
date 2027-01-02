/**
 * Server-side reads: CMS documents in, view models out. Everything is read as
 * an anonymous visitor, so highseam's access rules keep drafts out.
 */
import type { R2Bucket } from '@cloudflare/workers-types';
import type { CMS } from 'highseam/core/cms.js';
import type { Doc } from 'highseam/core/types.js';
import { rangeReader } from './audio';
import { probeMp3 } from './mp3';
import { supportLinks } from './support';
import { parseHex, schemeName, themeName } from './themes';
import { daysUntil, parseTime, releaseInstant, validZone } from './time';
import type { SitePreview } from './sitePreview';
import { BONUS, bonusOrder, currentSeason, inSeason, inStoryOrder, latestOf, mainStory, playingOrder, seasonTabs, type StoryEntry } from './seasons';
import { parseTranscript } from './transcript';
import { chaptersFromText } from './chapters';
import { audioType } from './upload';
import { smartQuotes } from './typeset';
import { siteOrigin } from './url';
import type {
	AfterView,
	AudioView,
	ChapterView,
	EmbedView,
	EpisodeView,
	ListenLink,
	PersonView,
	PlacedEpisode,
	PlayerEpisode,
	SeasonInfo,
	SeasonItem,
	ShowView,
	StoryView,
	TeaserView
} from './types';

const anon = { user: null };
const system = { overrideAccess: true };

export interface Stores {
	cms: CMS;
	bucket?: R2Bucket;
	/** The request these belong to (its `locals`), so the show is read once per request. */
	scope?: object;
	/** The site is being previewed: what is out is judged at another time. */
	preview?: SitePreview | null;
}

/** `locals` and `platform` from a SvelteKit event → what the helpers need. */
export function stores(locals: App.Locals, platform: App.Platform | undefined): Stores {
	return { cms: locals.cms, bucket: platform?.env?.BUCKET, scope: locals, preview: locals.preview ?? null };
}

/** The same, for something that must only ever say what is really out: the feed. */
export function publicStores(locals: App.Locals, platform: App.Platform | undefined): Stores {
	return { ...stores(locals, platform), preview: null };
}

/**
 * The time by which to judge what is out. THE rule for the whole site: an
 * episode is out when its release date is not after this. Pages, the player,
 * embeds and lists all ask here, which is what lets a preview be the real
 * site at another moment.
 */
export function clock(st: Pick<Stores, 'preview'>): number {
	return st.preview ? (st.preview.at ?? Infinity) : Date.now();
}

/** A preview of everything takes in drafts as well, which access rules otherwise keep out. */
const everything = (st: Pick<Stores, 'preview'>): boolean => st.preview?.at === null;
const access = (st: Stores) => (everything(st) ? system : {});

function isOut(publishedAt: string | null, now: number): boolean {
	return !publishedAt || Date.parse(publishedAt) <= now;
}

/** The show, read once per request: every episode needs its time zone and its regular hosts. */
const shows = new WeakMap<object, Promise<ShowView>>();

/** Forget the remembered show, after saving it within the same request. */
export function forgetShow(scope: object): void {
	shows.delete(scope);
}

function text(value: unknown): string | null {
	return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/** Text people read: trimmed, with typographic quotes. Not for slugs, URLs or ids. */
function display(value: unknown): string | null {
	const raw = text(value);
	// Runs of spaces are slips of the keyboard: one is meant. Line breaks are kept.
	return raw === null ? null : smartQuotes(raw.replace(/[ \t]{2,}/g, ' '));
}

/** A number, or a numeric string: an unsaved form sends numbers as text. */
function numeric(value: unknown): number | null {
	if (typeof value === 'number') return Number.isFinite(value) ? value : null;
	if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
	return null;
}

function asDoc(value: unknown): Doc | null {
	return value && typeof value === 'object' && 'id' in value ? (value as Doc) : null;
}

/** Storage key of an upload document: its URL is /media/<key>. */
export function storageKey(upload: Doc | null): string | null {
	const url = text(upload?.url);
	return url?.startsWith('/media/') ? url.slice('/media/'.length) : null;
}

function uploadUrl(value: unknown): string | null {
	return text(asDoc(value)?.url);
}

function links(value: unknown): ListenLink[] {
	if (!Array.isArray(value)) return [];
	return value
		.map((row) => ({ platform: text(row?.platform) ?? 'other', url: text(row?.url) ?? '' }))
		.filter((link) => /^https?:\/\//i.test(link.url));
}

function person(value: unknown): PersonView | null {
	const doc = asDoc(value);
	const name = display(doc?.name);
	if (!doc || !name) return null;
	return {
		id: String(doc.id),
		name,
		slug: text(doc.slug),
		role: display(doc.role),
		bio: display(doc.bio),
		photoUrl: uploadUrl(doc.photo),
		links: (Array.isArray(doc.links) ? doc.links : [])
			.map((row) => ({ label: display((row as Doc)?.label) ?? '', url: remoteUrl((row as Doc)?.url) ?? '' }))
			.filter((link) => link.label && link.url),
		...(doc.fictional === true ? { fictional: true } : {})
	};
}

/** A person as the site shows them. Null for a document with no name. */
export const toPerson = person;

function people(value: unknown): PersonView[] {
	return Array.isArray(value) ? value.map(person).filter((p): p is PersonView => p !== null) : [];
}

/** Chapters added as rows, or, when there are none, the ones written as a list. */
function chapters(value: unknown, listed?: unknown): ChapterView[] {
	const rows = (Array.isArray(value) ? value : [])
		.map((row) => {
			const imageId = typeof row?.image === 'string' ? text(row.image) : (asDoc(row?.image)?.id as string | undefined);
			return { start: parseTime(row?.start), title: display(row?.title) ?? '', url: text(row?.url), ...(imageId ? { imageId } : {}) };
		})
		.filter((c): c is ChapterView => c.start !== null && Boolean(c.title || c.imageId))
		.sort((a, b) => a.start - b.start);
	if (rows.length) return rows;
	return chaptersFromText(text(listed)).chapters.map((c) => ({ start: c.start, title: display(c.title) ?? c.title, url: c.url }));
}

function embed(value: unknown): EmbedView | null {
	if (!value || typeof value !== 'object') return null;
	const raw = value as Record<string, unknown>;
	const provider = text(raw.provider);
	const embedId = text(raw.embedId) ?? text(raw.id);
	if (!provider || !embedId) return null;
	return { provider, embedId, title: text(raw.title), thumbUrl: text(raw.thumbUrl) };
}

/** A full web address typed or imported into a text field. */
function remoteUrl(value: unknown): string | null {
	const raw = text(value);
	return raw && /^https?:\/\/\S+$/i.test(raw) ? raw : null;
}

/** An episode's audio: the uploaded file when there is one, else the address at another host. */
function audio(episode: Doc): AudioView | null {
	const doc = asDoc(episode.audio);
	const key = storageKey(doc);
	// The length an old feed stated. It also serves a file moved here whose own
	// length cannot be read from its header (anything but MP3, for now).
	const stated = numeric(episode.audioDuration);
	const duration = stated !== null && stated > 0 ? stated : null;
	if (doc && key) {
		return {
			path: `/audio/${key}`,
			remote: false,
			bytes: Number(doc.filesize) || 0,
			// Files uploaded before 2 Jan 2027 were recorded with no useful type: their name gives it.
			mimeType: audioType(key, text(doc.mimeType)) ?? text(doc.mimeType) ?? 'audio/mpeg',
			duration: typeof doc.duration === 'number' && doc.duration > 0 ? doc.duration : duration
		};
	}
	const address = remoteUrl(episode.audioUrl);
	if (!address) return null;
	return {
		path: address,
		remote: true,
		bytes: Math.max(0, Math.round(numeric(episode.audioBytes) ?? 0)),
		mimeType: text(episode.audioType) ?? 'audio/mpeg',
		duration
	};
}

/** A line that opens with a clock time, or a WebVTT cue arrow. */
const TIMED_LINE = /^\s*\[?\d{1,2}:\d{2}|-->/m;

/**
 * Map a CMS document to a view model. In `list` mode the transcript and show
 * notes are left out: a home page or a 500-episode feed should not parse and
 * carry every transcript just to print titles.
 */
/** What an episode takes from its show: the zone its release date is read in, and the regular hosts. */
export type ShowContext = Pick<ShowView, 'timeZone' | 'hosts'>;

const episodeType = (value: unknown): EpisodeView['episodeType'] => (value === 'trailer' || value === 'bonus' ? value : 'full');

/** The episode a bonus one follows. Its address, which has its title in it, only once it is out. */
function following(value: unknown, zone: string | undefined, now: number): AfterView | null {
	const doc = asDoc(value);
	if (!doc) return null;
	const out = doc._status !== 'draft' && isOut(releaseInstant(text(doc.publishedAt), zone), now);
	return { id: String(doc.id), season: numeric(doc.season), number: numeric(doc.number), slug: out ? text(doc.slug) : null };
}

export function toEpisode(doc: Doc, mode: 'full' | 'list' = 'full', show?: ShowContext, now = Date.now()): EpisodeView {
	const rawTranscript = text(doc.transcript);
	// An episode that names no hosts has the show's regular ones.
	const named = people(doc.hosts);
	const hosts = named.length ? named : (show?.hosts ?? []);
	// The episode's people, by name, so "Maya Define everyone I know." is read as Maya speaking.
	const speakers = [...hosts, ...people(doc.guests)].map((person) => person.name);
	const transcript =
		mode === 'full'
			? parseTranscript(rawTranscript, { speakers }).map((segment) => ({ ...segment, text: smartQuotes(segment.text) }))
			: [];
	return {
		id: String(doc.id),
		slug: text(doc.slug) ?? String(doc.id),
		title: display(doc.title) ?? 'Untitled',
		source: doc.source === 'external' ? 'external' : 'hosted',
		number: numeric(doc.number),
		season: numeric(doc.season),
		episodeType: episodeType(doc.episodeType),
		publishedAt: releaseInstant(text(doc.publishedAt), show?.timeZone),
		excerpt: display(doc.excerpt),
		explicit: doc.explicit === true,
		guid: text(doc.guid) ?? String(doc.id),
		audio: audio(doc),
		coverUrl: uploadUrl(doc.cover) ?? remoteUrl(doc.coverUrl),
		embed: embed(doc.embed),
		listenLinks: links(doc.listenLinks),
		hosts,
		guests: people(doc.guests),
		topics: Array.isArray(doc.topics) ? doc.topics.filter((t): t is string => typeof t === 'string') : [],
		chapters: chapters(doc.chapters, doc.chaptersText),
		transcript,
		hasTimedTranscript:
			mode === 'full' ? transcript.some((s) => s.start !== null) : rawTranscript !== null && TIMED_LINE.test(rawTranscript),
		notes: mode === 'full' ? (doc.notes ?? null) : null,
		seoTitle: text(doc.seoTitle),
		seoDescription: text(doc.seoDescription),
		...(doc.after ? { after: following(doc.after, show?.timeZone, now) } : {})
	};
}

/** What is said about an episode before it is out. See TeaserView: this list of fields is the whole of it. */
export function toTeaser(doc: Doc, zone: string, now: number): TeaserView | null {
	const publishedAt = releaseInstant(text(doc.publishedAt), zone);
	if (doc.teaser !== true || doc._status !== 'published' || !publishedAt || isOut(publishedAt, now)) return null;
	return {
		slug: text(doc.slug) ?? String(doc.id),
		title: display(doc.title) ?? 'Untitled',
		excerpt: display(doc.excerpt),
		season: numeric(doc.season),
		number: numeric(doc.number),
		episodeType: episodeType(doc.episodeType),
		publishedAt,
		inDays: daysUntil(publishedAt, zone, now)
	};
}

function seasonInfo(value: unknown): SeasonInfo[] {
	return (Array.isArray(value) ? value : []).flatMap((row) => {
		const number = numeric(row?.number);
		return number === null ? [] : [{ number, name: display(row.name), intro: display(row.intro), imageUrl: uploadUrl(row.picture) }];
	});
}

export function getShow(st: Stores): Promise<ShowView> {
	if (!st.scope) return readShow(st);
	let show = shows.get(st.scope);
	if (!show) {
		show = readShow(st);
		shows.set(st.scope, show);
		// A failed read is not remembered.
		show.catch(() => shows.delete(st.scope!));
	}
	return show;
}

/** A picture inside a row is not filled in by the CMS. */
async function seasonPictures(cms: CMS, value: unknown): Promise<unknown> {
	if (!Array.isArray(value) || !value.some((row) => typeof row?.picture === 'string' && row.picture)) return value;
	const found = new Map((await docsById(cms, 'media', value.map((row) => String(row?.picture ?? '')), 0)).map((doc) => [String(doc.id), doc]));
	return value.map((row) => ({ ...row, picture: found.get(String(row?.picture)) ?? null }));
}

async function readShow({ cms }: Stores): Promise<ShowView> {
	// Depth 2: the hosts are people, and their photos are one step further.
	const doc = await cms.findGlobal(anon, 'show', { depth: 2 });
	const zone = text(doc.timeZone);
	const category = text(doc.category);
	const subcategory = text(doc.subcategory);
	const prefixes = Array.isArray(doc.trackingPrefixes) ? doc.trackingPrefixes : [];
	// A show that stays at its host: this site follows that feed, and sends subscribers to it.
	const source = remoteUrl(doc.importedFrom);
	const follows = doc.follows === true && source !== null;
	return {
		title: display(doc.title) ?? 'My podcast',
		description: display(doc.description) ?? '',
		author: display(doc.author) ?? '',
		ownerName: text(doc.ownerName),
		ownerEmail: text(doc.ownerEmail),
		language: text(doc.language) ?? 'en',
		siteAddress: siteOrigin(doc.siteAddress),
		timeZone: validZone(zone) ? zone : 'UTC',
		timeZoneSet: validZone(zone),
		category: category ? (subcategory ? `${category} > ${subcategory}` : category) : null,
		explicit: doc.explicit === true,
		copyright: text(doc.copyright),
		artworkUrl: uploadUrl(doc.artwork) ?? remoteUrl(doc.artworkUrl),
		podcastGuid: text(doc.podcastGuid),
		locked: doc.locked === true,
		hidden: doc.hidden === true,
		moved: doc.moved === true,
		follows,
		feedHref: follows && source ? source : '/feed.xml',
		order: doc.order === 'story' ? 'story' : 'newest',
		seasons: seasonInfo(await seasonPictures(cms, doc.seasons)),
		bonusLabel: display(doc.bonusLabel) ?? 'Bonus',
		hosts: people(doc.hosts),
		transcriptLayout: doc.transcriptLayout === 'tabs' || doc.transcriptLayout === 'page' ? doc.transcriptLayout : 'below',
		links: links(doc.links),
		support: supportLinks(doc.support),
		trackingPrefixes: prefixes.map((row) => text(row?.prefix)).filter((p): p is string => p !== null),
		theme: themeName(doc.theme),
		scheme: schemeName(doc.colorScheme),
		accent: parseHex(doc.accentColor)
	};
}

/**
 * Fill in an audio file's duration the first time it is needed, by reading a
 * few kilobytes of the file, and save it on the audio document.
 */
async function ensureDuration(st: Stores, episodeDoc: Doc, episode: EpisodeView): Promise<void> {
	// A remote file's length comes from the feed it was imported from, or not at all.
	if (!episode.audio || episode.audio.remote || episode.audio.duration !== null) return;
	const audioDoc = asDoc(episodeDoc.audio);
	const key = storageKey(audioDoc);
	if (!audioDoc || !key || !episode.audio.bytes) return;
	try {
		const info = await probeMp3(rangeReader({ key, bucket: st.bucket, storage: st.cms.storage }), episode.audio.bytes);
		if (!info) return;
		const duration = Math.round(info.durationSeconds * 10) / 10;
		episode.audio.duration = duration;
		// audioStart is kept for download counting: it sizes "one minute of audio".
		await st.cms.update(anon, 'audio', String(audioDoc.id), { duration, audioStart: info.audioStart }, system);
	} catch (err) {
		// A missing duration only costs a blank in the UI and the feed; never fail a page for it.
		console.warn('[talehoard] could not read audio duration', key, err);
	}
}

/** highseam returns 100 documents a request at most. */
const PAGE_MAX = 100;

/**
 * Every document a query matches, fetched a page at a time, up to `max`.
 * For the few places that really need the lot (the feed, the stats page).
 */
export async function findAll(
	cms: CMS,
	req: { user: Doc | null },
	slug: string,
	args: { where?: Record<string, Record<string, unknown>>; sort?: string } = {},
	options: { depth?: number; max?: number; overrideAccess?: boolean } = {}
): Promise<Doc[]> {
	const max = options.max ?? 3000;
	const docs: Doc[] = [];
	for (let page = 1; docs.length < max; page++) {
		const result = await cms.find(req, slug, { ...args, limit: PAGE_MAX, page }, { depth: options.depth ?? 0, overrideAccess: options.overrideAccess });
		docs.push(...result.docs);
		if (!result.hasNextPage || !result.docs.length) break;
	}
	return docs.slice(0, max);
}

/** D1 takes 100 values in one query; a few are spent on the query's own conditions. */
const IDS_MAX = 80;

/** Documents by id, in as few queries as D1 allows. */
export async function docsById(cms: CMS, collection: string, ids: string[], depth: number): Promise<Doc[]> {
	const wanted = [...new Set(ids)].filter(Boolean);
	const batches = Array.from({ length: Math.ceil(wanted.length / IDS_MAX) }, (_, i) => wanted.slice(i * IDS_MAX, (i + 1) * IDS_MAX));
	const found = await Promise.all(batches.map((some) => cms.find(anon, collection, { where: { id: { in: some } }, limit: some.length }, { depth })));
	return found.flatMap((result) => result.docs);
}

/** A day is stored as midnight UTC and begins up to 14 hours to either side of it. Used to narrow a query, never to decide. */
const ZONE_SLACK = 15 * 3_600_000;

/** Episodes nobody is to see yet, with the moment each comes out: drafts (never, by themselves) and published ones with a date to come. */
export async function unreleased(cms: CMS, zone: string, now: number): Promise<{ doc: Doc; opens: number }[]> {
	const [drafts, dated] = await Promise.all([
		findAll(cms, anon, 'episodes', { where: { _status: { equals: 'draft' } } }, { overrideAccess: true }),
		findAll(cms, anon, 'episodes', { where: { _status: { equals: 'published' }, publishedAt: { greater_than: new Date(now - ZONE_SLACK).toISOString() } } }, { overrideAccess: true })
	]);
	return [
		...drafts.map((doc) => ({ doc, opens: Infinity })),
		...dated.map((doc) => ({ doc, opens: Date.parse(releaseInstant(text(doc.publishedAt), zone) ?? '') })).filter(({ opens }) => opens > now)
	];
}

/** Milliseconds until the next episode comes out. Infinity when none is waiting. */
export async function untilNextRelease(st: Stores): Promise<number> {
	const now = Date.now();
	const waiting = await unreleased(st.cms, (await getShow(st)).timeZone, now);
	return Math.min(Infinity, ...waiting.map(({ opens }) => opens - now));
}

/** Every episode row this visitor may know of, as it is stored. Ones to come are among them: check before showing. */
async function rows(st: Stores, sort = 'publishedAt'): Promise<Doc[]> {
	const docs = await findAll(st.cms, anon, 'episodes', { sort }, { max: FEED_MAX, overrideAccess: everything(st) });
	if (!everything(st)) return docs;
	// A draft's own row is how it was first saved; the writing since then is in its latest version.
	return Promise.all(
		docs.map((doc) => (doc._status === 'draft' ? st.cms.findByID(anon, 'episodes', String(doc.id), { draft: true, overrideAccess: true, depth: 0 }).catch(() => doc) : doc))
	);
}

const refs = (value: unknown): string[] => (Array.isArray(value) ? value : [value]).map((v) => (typeof v === 'string' ? v : String((v as Doc | null)?.id ?? ''))).filter(Boolean);

/**
 * Put the audio, cover and people of many episodes in place at once. Asking
 * the CMS to do it takes a query for each of them, and a long-running show
 * would meet Cloudflare's limit on queries in one visit.
 */
async function fill(st: Stores, docs: Doc[], people = false): Promise<Doc[]> {
	const [audio, covers, persons] = await Promise.all([
		docsById(st.cms, 'audio', docs.flatMap((doc) => refs(doc.audio)), 0),
		docsById(st.cms, 'media', docs.flatMap((doc) => refs(doc.cover)), 0),
		people ? docsById(st.cms, 'people', docs.flatMap((doc) => [...refs(doc.hosts), ...refs(doc.guests)]), 0) : []
	]);
	const at = new Map([...audio, ...covers, ...persons].map((doc) => [String(doc.id), doc]));
	const one = (value: unknown) => at.get(refs(value)[0] ?? '') ?? null;
	const many = (value: unknown) => refs(value).map((id) => at.get(id) ?? id);
	return docs.map((doc) => ({ ...doc, audio: one(doc.audio), cover: one(doc.cover), ...(people ? { hosts: many(doc.hosts), guests: many(doc.guests) } : {}) }));
}

async function toList(st: Stores, docs: Doc[], people = false): Promise<EpisodeView[]> {
	const show = await getShow(st);
	const episodes: EpisodeView[] = [];
	for (const doc of await fill(st, docs, people)) {
		const episode = toEpisode(doc, 'list', show, clock(st));
		await ensureDuration(st, doc, episode);
		episodes.push(episode);
	}
	return episodes;
}

export interface EpisodeList {
	episodes: EpisodeView[];
	totalDocs: number;
	page: number;
	hasNextPage: boolean;
}

export async function listEpisodes(st: Stores, args: { limit?: number; page?: number } = {}): Promise<EpisodeList> {
	const result = await st.cms.find(
		anon,
		'episodes',
		{ sort: '-publishedAt', limit: args.limit ?? 20, page: args.page ?? 1 },
		{ depth: 1, ...access(st) }
	);
	const show = await getShow(st);
	const now = clock(st);
	const episodes: EpisodeView[] = [];
	for (const doc of result.docs) {
		const episode = toEpisode(doc, 'list', show, now);
		// A published document with a future release date is not out yet.
		if (!isOut(episode.publishedAt, now)) continue;
		await ensureDuration(st, doc, episode);
		episodes.push(episode);
	}
	return { episodes, totalDocs: result.totalDocs, page: result.page ?? 1, hasNextPage: Boolean(result.hasNextPage) };
}

/**
 * The most episodes a feed carries. A weekly show takes fifty years to get
 * here; the ceiling is there so one request cannot grow without end.
 */
export const FEED_MAX = 3000;

/** Every episode that is out, newest first, for the feed. */
export async function listFeedEpisodes(st: Stores): Promise<EpisodeView[]> {
	const [docs, show] = await Promise.all([rows(st, '-publishedAt'), getShow(st)]);
	return toList(st, docs.filter((doc) => isOut(releaseInstant(text(doc.publishedAt), show.timeZone), clock(st))), true);
}

/** The newest episode that is out. Looks past any number of scheduled ones, which sort before it. */
export async function latestEpisode(st: Stores): Promise<EpisodeView | null> {
	for (let page = 1; page <= 20; page++) {
		const list = await listEpisodes(st, { limit: 20, page });
		if (list.episodes.length || !list.hasNextPage) return list.episodes[0] ?? null;
	}
	return null;
}

/** Episodes announced and not out, soonest first. */
export async function listTeasers(st: Stores): Promise<TeaserView[]> {
	const now = clock(st);
	if (now === Infinity) return [];
	const [show, found] = await Promise.all([
		getShow(st),
		findAll(st.cms, anon, 'episodes', { where: { teaser: { equals: true }, publishedAt: { greater_than: new Date(now - ZONE_SLACK).toISOString() } }, sort: 'publishedAt' })
	]);
	return found.map((doc) => toTeaser(doc, show.timeZone, now)).filter((teaser): teaser is TeaserView => teaser !== null);
}

/** The announcement at an episode's address, until the episode takes its place. */
export async function getTeaser(st: Stores, slug: string): Promise<TeaserView | null> {
	const [show, found] = await Promise.all([getShow(st), st.cms.find(anon, 'episodes', { where: { slug: { equals: slug } }, limit: 1 }, { depth: 0 })]);
	return found.docs[0] ? toTeaser(found.docs[0], show.timeZone, clock(st)) : null;
}

interface StoryRow extends StoryEntry {
	doc: Doc;
}

/** Every episode as the story's order sees it, parted into what is out and what has been announced. */
async function storyRows(st: Stores): Promise<{ show: ShowView; out: StoryRow[]; coming: (StoryRow & { teaser: TeaserView })[] }> {
	const [docs, show] = await Promise.all([rows(st), getShow(st)]);
	const now = clock(st);
	const out: StoryRow[] = [];
	const coming: (StoryRow & { teaser: TeaserView })[] = [];
	for (const doc of docs) {
		const row: StoryRow = {
			doc,
			id: String(doc.id),
			slug: text(doc.slug) ?? String(doc.id),
			title: display(doc.title) ?? 'Untitled',
			season: numeric(doc.season),
			number: numeric(doc.number),
			episodeType: episodeType(doc.episodeType),
			publishedAt: releaseInstant(text(doc.publishedAt), show.timeZone),
			after: refs(doc.after)[0] ?? null
		};
		if (isOut(row.publishedAt, now)) out.push(row);
		else {
			const teaser = toTeaser(doc, show.timeZone, now);
			if (teaser) coming.push({ ...row, teaser });
		}
	}
	return { show, out, coming };
}

/** Every episode that is out, in story order, with the bonus ones at the end. */
export async function listStory(st: Stores): Promise<EpisodeView[]> {
	const { out } = await storyRows(st);
	return toList(st, [...out.filter((e) => e.episodeType !== 'bonus').sort(inStoryOrder), ...bonusOrder(out)].map((row) => row.doc));
}

/** One season of a show told in order, with the ways in to the rest. Without a key, the season it is up to. Null if there is no such season. */
export async function getStory(st: Stores, key?: string): Promise<StoryView | null> {
	const { show, out, coming } = await storyRows(st);
	const all = [...out, ...coming];
	const tabs = seasonTabs(all, show);
	const at = key ?? currentSeason(out, coming);
	if (key !== undefined && !tabs.some((tab) => tab.key === key)) return null;

	const first = mainStory(out.filter((e) => e.doc.source !== 'external'))[0] ?? null;
	const latest = latestOf(out.filter((e) => e.doc.source !== 'external'));
	const here = at === null ? [] : all.filter((e) => inSeason(e, at));
	// Bonus episodes are placed by where they fit the whole story, not only their own list.
	const order = at === BONUS ? bonusOrder(all) : here.sort(inStoryOrder);

	const shown = [...out.filter((e) => order.some((o) => o.id === e.id)), first, latest].filter((e): e is StoryRow => e !== null);
	const views = new Map((await toList(st, [...new Map(shown.map((e) => [e.id, e.doc])).values()])).map((episode) => [episode.id, episode]));
	const placed = (row: StoryRow | null): PlacedEpisode | null => {
		const episode = row && views.get(row.id);
		return episode ? { episode, playable: toPlayerEpisode(episode, show) } : null;
	};

	const detours = at === BONUS ? [] : bonusOrder(out);
	const numbers = new Map(all.map((e) => [e.id, e]));
	const items = order.flatMap((row): SeasonItem[] => {
		const found = placed(row);
		const teaser = coming.find((e) => e.id === row.id)?.teaser;
		const own: SeasonItem[] = found ? [{ kind: 'episode', ...found }] : teaser ? [{ kind: 'teaser', teaser }] : [];
		// The list's rows hold only ids, so say here where a bonus episode fits.
		if (found && row.episodeType === 'bonus' && row.after) {
			const after = numbers.get(row.after);
			if (after) found.episode.after = { id: after.id, season: after.season, number: after.number, slug: isOut(after.publishedAt, clock(st)) ? after.slug : null };
		}
		return [...own, ...detours.filter((e) => e.after === row.id).map((e): SeasonItem => ({ kind: 'detour', slug: e.slug, title: e.title }))];
	});

	const info = show.seasons.find((season) => String(season.number) === at);
	const tab = tabs.find((t) => t.key === at);
	return {
		tabs,
		current: tab ? { key: tab.key, label: tab.label, name: info?.name ?? null, intro: info?.intro ?? null, imageUrl: info?.imageUrl ?? null } : null,
		items,
		first: placed(first),
		latest: placed(latest),
		next: coming.map((e) => e.teaser).sort((a, b) => a.publishedAt.localeCompare(b.publishedAt) || (a.number ?? 0) - (b.number ?? 0))[0] ?? null
	};
}

/** These episodes, where they are out. For a page that shows particular ones. */
export async function episodesById(st: Stores, ids: string[]): Promise<EpisodeView[]> {
	const wanted = [...new Set(ids)].slice(0, 80);
	if (!wanted.length) return [];
	const result = await st.cms.find(anon, 'episodes', { where: { id: { in: wanted } }, limit: wanted.length }, { depth: 1, ...access(st) });
	return out(st, result.docs);
}

/** Where a new listener starts: the earliest full episode. Ones released together go by season and number. */
export async function firstEpisode(st: Stores): Promise<EpisodeView | null> {
	if ((await getShow(st)).order === 'story') {
		const first = mainStory((await storyRows(st)).out.filter((e) => e.doc.source !== 'external'))[0];
		return first ? ((await toList(st, [first.doc]))[0] ?? null) : null;
	}
	const result = await st.cms.find(anon, 'episodes', { sort: 'publishedAt', limit: 30 }, { depth: 1, ...access(st) });
	const episodes = (await out(st, result.docs)).sort(
		(a, b) =>
			(a.publishedAt ?? '').localeCompare(b.publishedAt ?? '') || (a.season ?? 0) - (b.season ?? 0) || (a.number ?? Infinity) - (b.number ?? Infinity)
	);
	return episodes.find((e) => e.episodeType === 'full' && e.source === 'hosted') ?? episodes[0] ?? null;
}

/** Episodes each side of this one that the player can step to. */
const NEARBY = 12;

/**
 * The episodes around one, for the player's next, previous and list: oldest
 * first, or in story order for a show told that way. Put in order from a
 * single plain read; only those near it are then read in full.
 */
export async function nearbyEpisodes(st: Stores, slug: string): Promise<PlayerEpisode[]> {
	const { show, out } = await storyRows(st);
	const playable = out.filter(({ doc }) => doc.source !== 'external' && (doc.audio || remoteUrl(doc.audioUrl)));
	const order =
		show.order === 'story'
			? playingOrder(playable, slug)
			: playable.sort(
					(a, b) =>
						(a.publishedAt ?? '').localeCompare(b.publishedAt ?? '') ||
						(a.season ?? 0) - (b.season ?? 0) ||
						(a.number === b.number ? 0 : (a.number ?? Infinity) - (b.number ?? Infinity))
				);
	const here = order.findIndex((e) => e.slug === slug);
	if (here === -1) return [];
	const near = order.slice(Math.max(0, here - NEARBY), here + NEARBY + 1);
	return (await toList(st, near.map((e) => e.doc))).flatMap((episode) => toPlayerEpisode(episode, show) ?? []);
}

/** Published documents as episodes, leaving out those whose release date is still to come. */
async function out(st: Stores, docs: Doc[]): Promise<EpisodeView[]> {
	const show = await getShow(st);
	const episodes: EpisodeView[] = [];
	for (const doc of docs) {
		const episode = toEpisode(doc, 'list', show, clock(st));
		if (!isOut(episode.publishedAt, clock(st))) continue;
		await ensureDuration(st, doc, episode);
		episodes.push(episode);
	}
	return episodes;
}

/** Chapter pictures, in as few queries as D1 allows: a reference inside a row is not filled in by the CMS. */
async function addPictures(st: Stores, episode: EpisodeView): Promise<void> {
	const wanted = episode.chapters.flatMap((c) => c.imageId ?? []);
	if (!wanted.length) return;
	const found = await docsById(st.cms, 'media', wanted, 0);
	const images = new Map(found.map((doc) => [String(doc.id), { url: text(doc.url), alt: text(doc.alt) ?? '' }]));
	for (const chapter of episode.chapters) {
		const image = chapter.imageId ? images.get(chapter.imageId) : null;
		if (image?.url) chapter.image = { url: image.url, alt: image.alt };
	}
}

export async function getEpisode(st: Stores, slug: string): Promise<EpisodeView | null> {
	// Depth 2, so the photos of the people credited come with them.
	const result = await st.cms.find(anon, 'episodes', { where: { slug: { equals: slug } }, limit: 1 }, { depth: 2, ...access(st) });
	let doc = result.docs[0];
	if (!doc) return null;
	// A preview of everything shows what is being worked on, as the admin has it.
	if (everything(st)) doc = await st.cms.findByID(anon, 'episodes', String(doc.id), { draft: true, overrideAccess: true, depth: 2 }).catch(() => doc);
	const show = await getShow(st);
	const episode = toEpisode(doc, 'full', show, clock(st));
	if (!isOut(episode.publishedAt, clock(st))) return null;
	await Promise.all([ensureDuration(st, doc, episode), addPictures(st, episode)]);
	return episode;
}

/**
 * The latest draft of an episode, for the admin's preview pane. Skips access
 * rules, so only call it once a preview token has been verified. Returns the
 * raw document too: the preview overlays unsaved edits on it.
 */
export async function previewEpisode(st: Stores, id: string): Promise<{ doc: Doc; episode: EpisodeView } | null> {
	const doc = await st.cms.findByID(anon, 'episodes', id, { draft: true, overrideAccess: true, depth: 2 }).catch(() => null);
	if (!doc) return null;
	const show = await getShow(st);
	const episode = toEpisode(doc, 'full', show);
	await Promise.all([ensureDuration(st, doc, episode), addPictures(st, episode)]);
	return { doc, episode };
}

export function toPlayerEpisode(episode: EpisodeView, show: ShowView): PlayerEpisode | null {
	if (!episode.audio) return null;
	return {
		slug: episode.slug,
		title: episode.title,
		showTitle: show.title,
		audioUrl: episode.audio.path,
		duration: episode.audio.duration,
		coverUrl: episode.coverUrl ?? show.artworkUrl,
		number: episode.number,
		...(episode.chapters.some((c) => c.imageId) ? { pictured: true } : {})
	};
}

/**
 * People only credited on episodes that are not out. A guest still to be
 * announced, or a character nobody has met, would otherwise have a page here
 * weeks early.
 */
export async function withheldPeople(st: Stores): Promise<Set<string>> {
	if (everything(st)) return new Set();
	const show = await getShow(st);
	const names = (doc: Doc) => [...refs(doc.hosts), ...refs(doc.guests)];
	const waiting = new Set((await unreleased(st.cms, show.timeZone, clock(st))).flatMap(({ doc }) => names(doc)));
	if (!waiting.size) return waiting;
	for (const host of show.hosts) waiting.delete(host.id);
	for (const { doc } of (await storyRows(st)).out) for (const id of names(doc)) waiting.delete(id);
	return waiting;
}

/** A person by the slug in their page's address. */
export async function getPerson(st: Stores, slug: string): Promise<PersonView | null> {
	const result = await st.cms.find(anon, 'people', { where: { slug: { equals: slug } }, limit: 1 }, { depth: 1 });
	const doc = result.docs[0];
	return doc && !(await withheldPeople(st)).has(String(doc.id)) ? person(doc) : null;
}

/**
 * The episodes a person is on, newest first, and how they were credited.
 * Relationship fields hold lists of ids, which the database cannot be asked
 * to look inside, so this reads the published episodes without their
 * related documents and keeps the ones that name the person.
 */
export async function listPersonEpisodes(st: Stores, personId: string): Promise<{ episode: EpisodeView; as: 'host' | 'guest' }[]> {
	const docs = await rows(st, '-publishedAt');
	const show = await getShow(st);
	// One of the show's regular hosts is on every episode that names no hosts of its own.
	const regular = show.hosts.some((host) => host.id === personId);
	const now = clock(st);
	const ids = (value: unknown) => (Array.isArray(value) ? value.map((v) => (typeof v === 'string' ? v : String((v as Doc)?.id ?? ''))) : []);
	const out: { episode: EpisodeView; as: 'host' | 'guest' }[] = [];
	for (const doc of docs) {
		const hosts = ids(doc.hosts);
		const as = hosts.includes(personId) || (regular && !hosts.length) ? 'host' : ids(doc.guests).includes(personId) ? 'guest' : null;
		if (!as) continue;
		const episode = toEpisode(doc, 'list', show, now);
		if (!isOut(episode.publishedAt, now)) continue;
		out.push({ episode, as });
	}
	return out;
}
