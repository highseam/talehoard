/**
 * Server side of feed import: fetching the feed and the files it links to,
 * and saving the show settings and episodes it describes.
 *
 * Nothing here moves audio. An imported episode points at the file where it
 * already is, so the site works the moment the import ends and the old
 * host goes on serving (and counting) the audio until it is moved.
 */
import { forgetShow } from '../load';
import { candidatesFromApple, feedLinks, lead, looksLikeFeed, type Candidate } from './find';
import { error, type RequestEvent } from '@sveltejs/kit';
import { APIError, ValidationError, type Doc } from 'highseam/core/types.js';
import { slugify } from '../preset';
import {
	chapterRows,
	chaptersFromJson,
	creditedPeople,
	episodeDraft,
	episodeSlug,
	mergeSupport,
	pickTranscript,
	showFields,
	transcriptFromFile,
	type ImportOptions
} from './plan';
import type { FeedEpisode, FeedShow } from './rss';
import { readStates, writeStates } from './state';
import { namesOf, planSync, settle, stateAfterCreate, type FeedField, type SyncState } from './sync';
import type { D1Database } from '@cloudflare/workers-types';

/** Feeds of long-running daily shows reach tens of megabytes; past this something is wrong. */
export const MAX_FEED_BYTES = 48 * 1024 * 1024;
const MAX_EXTRA_BYTES = 3 * 1024 * 1024;
const MAX_ARTWORK_BYTES = 10 * 1024 * 1024;
/** D1 allows 100 bound values in a query; stay well inside it. */
const LOOKUP = 40;

const AGENT = 'Talehoard feed import';

export class FetchProblem extends Error {}

/**
 * A web address a server may be asked to fetch: http(s), and not plainly
 * this machine or its own network. A first check, not a wall: a redirect
 * can still lead anywhere. Only a logged-in editor can name an address to
 * fetch (the site's own hourly look at a feed it follows uses the address an
 * editor imported from), and on Workers there is no private network behind
 * the request to reach.
 */
export function publicUrl(value: unknown): URL | null {
	if (typeof value !== 'string') return null;
	let address: URL;
	try {
		address = new URL(value.trim());
	} catch {
		return null;
	}
	if (address.protocol !== 'https:' && address.protocol !== 'http:') return null;
	const host = address.hostname.toLowerCase().replace(/^\[|\]$/g, '');
	if (!host.includes('.') && !host.includes(':')) return null;
	if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return null;
	if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) return null;
	if (host === '::1' || /^f[cd][0-9a-f]{2}:/.test(host) || host.startsWith('fe80:')) return null;
	return address;
}

/**
 * Fetch a file, reading no more than `maxBytes` of it. Throws FetchProblem
 * with words fit to show.
 */
export async function fetchBytes(
	address: URL,
	options: { maxBytes: number; timeoutMs: number; accept: string; fetch?: typeof fetch }
): Promise<{ bytes: Uint8Array; type: string; url: string }> {
	let response: Response;
	try {
		response = await (options.fetch ?? fetch)(address, {
			headers: { accept: options.accept, 'user-agent': AGENT },
			redirect: 'follow',
			signal: AbortSignal.timeout(options.timeoutMs)
		});
	} catch (err) {
		const timedOut = err instanceof Error && err.name === 'TimeoutError';
		throw new FetchProblem(timedOut ? `${address.host} took too long to answer.` : `Could not reach ${address.host}.`);
	}
	if (!response.ok) {
		await response.body?.cancel().catch(() => {});
		throw new FetchProblem(`${address.host} answered ${response.status}.`);
	}
	const stated = Number(response.headers.get('content-length'));
	if (stated > options.maxBytes) {
		await response.body?.cancel().catch(() => {});
		throw new FetchProblem('That file is too big to import.');
	}
	const reader = response.body?.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	while (reader) {
		const { done, value } = await reader.read();
		if (done) break;
		total += value.byteLength;
		if (total > options.maxBytes) {
			await reader.cancel().catch(() => {});
			throw new FetchProblem('That file is too big to import.');
		}
		chunks.push(value);
	}
	const bytes = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return { bytes, type: (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase(), url: response.url || address.toString() };
}

/** Fetch a feed by address. Returns its text and where it ended up after redirects. */
export async function fetchFeed(address: URL, doFetch?: typeof fetch): Promise<{ xml: string; url: string }> {
	const file = await fetchBytes(address, {
		maxBytes: MAX_FEED_BYTES,
		timeoutMs: 30_000,
		accept: 'application/rss+xml, application/xml, text/xml, */*;q=0.5',
		fetch: doFetch
	});
	return { xml: new TextDecoder('utf-8').decode(file.bytes), url: file.url };
}

/** Why a feed could not be found, in words fit to show, with the status to answer with. */
export class FindProblem extends Error {
	constructor(
		public status: number,
		message: string
	) {
		super(message);
	}
}

/**
 * Apple's podcast directory, asked where a show's feed is: by the show's id
 * (from its Apple Podcasts link) or by name. No key is needed. Returns the
 * shows found that have a feed address; throws FetchProblem if Apple cannot
 * be reached, FindProblem (with what to try instead) if Apple will not answer.
 */
export async function askApple(by: { id: string } | { term: string }, doFetch?: typeof fetch): Promise<Candidate[]> {
	const address =
		'id' in by
			? new URL(`https://itunes.apple.com/lookup?id=${encodeURIComponent(by.id)}&entity=podcast`)
			: new URL(`https://itunes.apple.com/search?media=podcast&entity=podcast&limit=8&term=${encodeURIComponent(by.term)}`);
	let file;
	try {
		file = await fetchBytes(address, { maxBytes: 512 * 1024, timeoutMs: 10_000, accept: 'application/json, text/javascript, */*;q=0.5', fetch: doFetch });
	} catch (err) {
		// Apple answers a person's browser and often not a server (403 from a Worker). The import page asks from the browser first; this is the fallback.
		if (err instanceof FetchProblem) throw new FindProblem(502, 'Apple’s directory would not answer this site. Paste the show’s website or its feed address instead.');
		throw err;
	}
	try {
		return candidatesFromApple(JSON.parse(new TextDecoder('utf-8').decode(file.bytes)));
	} catch {
		throw new FetchProblem('Apple’s directory sent back something unreadable.');
	}
}

export type Found =
	/** Several shows it could be: the person picks one, and that one's feed address is sent back here. */
	| { candidates: Candidate[]; from: 'apple' | 'page' }
	/** The feed itself, and how it was reached when what was typed was not its address. */
	| { xml: string; url: string; via: 'apple' | 'page' | null };

/**
 * From whatever the person has for their show (its feed address, its Apple
 * Podcasts link, its website, or its name) to the feed. Throws FindProblem
 * when there is no way through, FetchProblem when a host cannot be reached.
 */
export async function findFeed(typed: unknown, doFetch?: typeof fetch): Promise<Found> {
	const found = lead(typed);
	if (!found) throw new FindProblem(400, 'Paste the show’s feed address, its Apple Podcasts link or its website, or type its name.');
	if (found.kind === 'spotify') {
		throw new FindProblem(400, 'Spotify does not say where a show’s feed lives. Paste the show’s Apple Podcasts link or its website instead, or type its name.');
	}
	if (found.kind === 'name') {
		const shows = await askApple({ term: found.term }, doFetch);
		if (!shows.length) {
			throw new FindProblem(404, `Nothing called “${found.term}” turned up in Apple’s directory. Paste the show’s feed address or its website instead.`);
		}
		return { candidates: shows, from: 'apple' };
	}

	let target = found.kind === 'url' ? found.url : '';
	let via: 'apple' | 'page' | null = null;
	if (found.kind === 'apple') {
		const [show] = await askApple({ id: found.id }, doFetch);
		if (!show) {
			throw new FindProblem(404, 'Apple lists that show without a feed address, so it cannot be read from there. Paste the feed address from your current host instead.');
		}
		target = show.feedUrl;
		via = 'apple';
	}
	const address = publicUrl(target);
	if (!address) throw new FindProblem(400, 'That address cannot be reached from here.');
	let fetched = await fetchFeed(address, doFetch);
	if (!looksLikeFeed(fetched.xml)) {
		// A web page: a podcast's own site names its feed in the page.
		const links = feedLinks(fetched.xml, fetched.url).filter((link) => publicUrl(link.url));
		if (!links.length) {
			throw new FindProblem(422, 'That page is not a podcast feed and does not point to one. Paste the show’s Apple Podcasts link, or the feed address from your current host.');
		}
		if (links.length > 1) {
			return { candidates: links.map((link) => ({ title: link.title ?? link.url, author: null, artwork: null, feedUrl: link.url })), from: 'page' };
		}
		fetched = await fetchFeed(publicUrl(links[0].url)!, doFetch);
		via = 'page';
	}
	return { xml: fetched.xml, url: fetched.url, via };
}

/** A small text file an episode links to. Null when it cannot be had; an import never fails for one. */
async function fetchExtra(address: string, accept: string): Promise<string | null> {
	const target = publicUrl(address);
	if (!target) return null;
	try {
		const file = await fetchBytes(target, { maxBytes: MAX_EXTRA_BYTES, timeoutMs: 8_000, accept });
		return new TextDecoder('utf-8').decode(file.bytes);
	} catch {
		return null;
	}
}

function chunked<T>(items: T[], size: number): T[][] {
	const out: T[][] = [];
	for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
	return out;
}

/**
 * Who is saving. An editor pressing a button acts as themselves, with the
 * CMS's access rules. The site checking its feed by itself has no user: it
 * acts as the system, which may only ever do what this file does.
 */
export interface Actor {
	cms: App.Locals['cms'];
	user: Doc | null;
	/** Where the refresh keeps what it remembers. Absent off Cloudflare, where nothing is remembered. */
	db?: D1Database | null;
	system?: boolean;
}

export const actorOf = (event: RequestEvent): Actor => ({
	cms: event.locals.cms,
	user: event.locals.user as Doc | null,
	db: event.platform?.env?.DB ?? null
});

const as = <T extends object>(actor: Actor, options: T): T => (actor.system ? { ...options, overrideAccess: true } : options);

/** The episodes here that carry these GUIDs, published or draft, by GUID. */
async function existingEpisodes(actor: Actor, guids: string[]): Promise<Map<string, Doc>> {
	const { cms, user } = actor;
	const found = new Map<string, Doc>();
	for (const group of chunked([...new Set(guids)], LOOKUP)) {
		const result = await cms.find({ user }, 'episodes', { where: { guid: { in: group } }, limit: group.length }, as(actor, { depth: 0 }));
		for (const doc of result.docs) if (typeof doc.guid === 'string') found.set(doc.guid, doc);
	}
	return found;
}

/** Which of these GUIDs already belong to an episode here, published or draft. */
export async function existingGuids(event: RequestEvent, guids: string[]): Promise<Set<string>> {
	return new Set((await existingEpisodes(actorOf(event), guids)).keys());
}

// --- Show settings ----------------------------------------------------------

const EXTENSIONS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** Copy the show's artwork into this site's media. Null when it cannot be fetched or is not an image we take. */
async function copyArtwork(event: RequestEvent, address: string, title: string): Promise<string | null> {
	const target = publicUrl(address);
	if (!target) return null;
	try {
		const file = await fetchBytes(target, { maxBytes: MAX_ARTWORK_BYTES, timeoutMs: 20_000, accept: 'image/*' });
		const extension = EXTENSIONS[file.type];
		if (!extension) return null;
		const name = `${slugify(title) || 'show'}-artwork.${extension}`;
		const { doc } = await event.locals.cms.importMedia({ user: event.locals.user }, 'media', {
			file: new File([file.bytes as BlobPart], name, { type: file.type }),
			data: { alt: `${title} cover art` }
		});
		return String(doc.id);
	} catch (err) {
		console.warn('[talehoard] could not copy artwork', address, err instanceof Error ? err.message : err);
		return null;
	}
}

export interface ShowResult {
	/** Labels of the settings that were filled in or changed. */
	changed: string[];
	/** 'copied' into media, 'linked' at its old address, or 'kept' as it was. */
	artwork: 'copied' | 'linked' | 'kept';
}

const LABELS: Record<string, string> = {
	title: 'title',
	description: 'description',
	author: 'author',
	language: 'language',
	copyright: 'copyright',
	explicit: 'explicit flag',
	category: 'category',
	subcategory: 'subcategory',
	ownerName: 'owner name',
	ownerEmail: 'owner email',
	podcastGuid: 'show ID',
	support: 'support links'
};

/**
 * Lay the feed's show details over the saved settings. With `details` off,
 * only the bookkeeping is saved: where the show was imported from, and its
 * permanent ID.
 */
export async function importShow(
	event: RequestEvent,
	show: FeedShow,
	feedUrl: string | null,
	details: boolean,
	/**
	 * Keep this site out of search while the show still lives at its old host.
	 * An import makes a second copy of a show that is already public; until it
	 * moves here, two listed copies help nobody and confuse directories.
	 */
	hide = false
): Promise<ShowResult> {
	const { cms, user } = event.locals;
	const current = await cms.findGlobal({ user }, 'show', { depth: 0 });
	const fromFeed = showFields(show);
	const next: Record<string, unknown> = {};
	const changed: string[] = [];
	if (hide && current.hidden !== true) {
		next.hidden = true;
		changed.push('kept out of search');
	}
	const set = (key: string, value: unknown) => {
		if (JSON.stringify(current[key] ?? null) === JSON.stringify(value ?? null)) return;
		next[key] = value;
		if (LABELS[key]) changed.push(LABELS[key]);
	};

	if (fromFeed.podcastGuid) set('podcastGuid', fromFeed.podcastGuid);
	if (feedUrl) set('importedFrom', feedUrl);

	let artwork: ShowResult['artwork'] = 'kept';
	if (details) {
		for (const [key, value] of Object.entries(fromFeed)) if (key !== 'podcastGuid') set(key, value);
		const support = mergeSupport(current.support, show.funding);
		if (support.length) set('support', support);
		// Artwork is only brought across when the show has none of its own yet.
		if (show.artworkUrl && !current.artwork) {
			const id = await copyArtwork(event, show.artworkUrl, show.title ?? 'show');
			if (id) {
				next.artwork = id;
				artwork = 'copied';
			} else if (current.artworkUrl !== show.artworkUrl) {
				next.artworkUrl = show.artworkUrl;
				artwork = 'linked';
			}
			if (artwork !== 'kept') changed.push('artwork');
		}
	}

	if (Object.keys(next).length) await saveShow(event, next);
	return { changed, artwork };
}

/**
 * Save changes to show settings: only the fields given, the rest left as
 * they are. This leans on highseam 1.8.2 and later; before that a global
 * saved in part had its defaulted fields (title, language, theme) reset.
 */
export async function saveShow(event: RequestEvent, changes: Record<string, unknown>): Promise<Doc> {
	const { cms, user } = event.locals;
	// Anything read after this, in this request, must see the saved settings.
	forgetShow(event.locals);
	try {
		return await cms.updateGlobal({ user }, 'show', changes);
	} catch (err) {
		if (err instanceof ValidationError) {
			const details = Object.entries(err.errors ?? {}).map(([field, problem]) => `${field}: ${problem}`);
			error(400, details.length ? `Show settings could not be saved (${details.join('; ')}).` : err.message);
		}
		if (err instanceof APIError) error(400, err.message);
		throw err;
	}
}

// --- Episodes ---------------------------------------------------------------

export interface EpisodeResult {
	guid: string;
	/** `exists`: already here and left as it is. `updated`: already here, and changed to match the feed. */
	status: 'added' | 'exists' | 'updated' | 'failed';
	title?: string;
	/** For `updated`: what changed, in words ("title", "audio"). */
	changed?: string[];
	/** Fields the feed changed that were kept as edited here. */
	kept?: string[];
	id?: string;
	slug?: string;
	/** Why it failed, in words fit to show. */
	message?: string;
	transcript?: boolean;
	chapters?: number;
}

/** People documents for these names, made where missing. Returns name → id. */
async function peopleIds(actor: Actor, names: { name: string; role: string }[]): Promise<Map<string, string>> {
	const { cms, user } = actor;
	const ids = new Map<string, string>();
	const wanted = new Map<string, { name: string; role: string }>();
	for (const person of names) {
		const slug = slugify(person.name);
		if (slug && !wanted.has(slug)) wanted.set(slug, person);
	}
	for (const group of chunked([...wanted.keys()], LOOKUP)) {
		const found = await cms.find({ user }, 'people', { where: { slug: { in: group } }, limit: group.length }, as(actor, { depth: 0 }));
		for (const doc of found.docs) {
			const person = typeof doc.slug === 'string' ? wanted.get(doc.slug) : undefined;
			if (person) ids.set(person.name, String(doc.id));
		}
	}
	for (const [slug, person] of wanted) {
		if (ids.has(person.name)) continue;
		try {
			const role = person.role === 'guest' ? 'Guest' : 'Host';
			const doc = await cms.create({ user }, 'people', { name: person.name, slug, role }, as(actor, {}));
			ids.set(person.name, String(doc.id));
		} catch (err) {
			// A credit is not worth losing the episode over.
			console.warn('[talehoard] could not add person', person.name, err);
		}
	}
	return ids;
}

/**
 * Bring an episode that is already here into step with the feed: the fields
 * the feed supplies, where they have not been edited here (see sync.ts).
 * Returns null when it is left exactly as it is.
 */
async function refreshEpisode(
	actor: Actor,
	doc: Doc,
	fed: Record<string, unknown>,
	before: SyncState | null
): Promise<{ result: Pick<EpisodeResult, 'status' | 'changed' | 'kept'>; state: SyncState | null }> {
	const { cms, user } = actor;
	const plan = planSync(doc, fed, before);
	const kept = plan.kept.length ? namesOf(plan.kept) : undefined;
	const fields = Object.keys(plan.changes) as FeedField[];
	if (!fields.length) return { result: { status: 'exists', kept }, state: plan.remember ? plan.state : null };

	const id = String(doc.id);
	const published = doc._status === 'published';
	if (published) {
		// Changes waiting in a draft would put the old values back when published. Leave the
		// episode, and what is remembered about it, until the draft is published or discarded.
		const draft = await cms.findByID({ user }, 'episodes', id, as(actor, { depth: 0, draft: true }));
		if (draft._status === 'draft' || (draft.updatedAt ?? '') > (doc.updatedAt ?? '')) {
			return { result: { status: 'exists', kept: ['unpublished changes here'] }, state: null };
		}
	}
	const saved = await cms.update({ user }, 'episodes', id, plan.changes, as(actor, { depth: 0, draft: !published }));
	return { result: { status: 'updated', changed: namesOf(fields), kept }, state: settle(plan, saved) };
}

/**
 * Save a handful of episodes read from a feed.
 *
 * An episode whose GUID is not here yet is added. One that is here is left
 * exactly as it is, so running an import twice adds only what is new and
 * never undoes an edit, unless `update` is on: then the fields the feed
 * supplies follow the feed, except where they were edited here.
 */
export async function saveEpisodes(
	actor: Actor,
	episodes: FeedEpisode[],
	options: ImportOptions,
	mode: { update: boolean } = { update: false }
): Promise<EpisodeResult[]> {
	const { cms, user, db } = actor;
	const have = await existingEpisodes(actor, episodes.map((e) => e.guid));
	const fresh = episodes.filter((e) => !have.has(e.guid));
	const states = mode.update && db ? await readStates(db, [...have.keys()]) : new Map<string, SyncState>();
	const remember: [string, SyncState][] = [];

	// Addresses already taken, among the ones this batch would like.
	const taken = new Set<string>();
	const wantedSlugs = [...new Set(fresh.map((e) => slugify(e.title).slice(0, 80).replace(/-+$/, '') || 'episode'))];
	for (const group of chunked(wantedSlugs, LOOKUP)) {
		const found = await cms.find({ user }, 'episodes', { where: { slug: { in: group } }, limit: group.length }, as(actor, { depth: 0 }));
		for (const doc of found.docs) if (typeof doc.slug === 'string') taken.add(doc.slug);
	}

	const credits = new Map(fresh.map((e) => [e.guid, creditedPeople(e.people)]));
	const everyone = [...credits.values()].flatMap((c) => [
		...c.hosts.map((name) => ({ name, role: 'host' })),
		...c.guests.map((name) => ({ name, role: 'guest' }))
	]);
	const people = everyone.length ? await peopleIds(actor, everyone) : new Map<string, string>();

	const results: EpisodeResult[] = [];
	const added = new Set<string>();
	for (const episode of episodes) {
		const here = have.get(episode.guid);
		if (here || added.has(episode.guid)) {
			if (!here || !mode.update) {
				results.push({ guid: episode.guid, status: 'exists' });
				continue;
			}
			try {
				const { result, state } = await refreshEpisode(actor, here, episodeDraft(episode, options).fields, states.get(episode.guid) ?? null);
				if (state) remember.push([episode.guid, state]);
				results.push({ guid: episode.guid, title: episode.title, id: String(here.id), slug: String(here.slug), ...result });
			} catch (err) {
				const known = err instanceof ValidationError || err instanceof APIError;
				if (!known) console.error('[talehoard] refresh failed for', episode.guid, err);
				results.push({ guid: episode.guid, title: episode.title, status: 'failed', message: known ? (err as Error).message : 'Something went wrong updating this one.' });
			}
			continue;
		}
		try {
			const { fields } = episodeDraft(episode, options);
			fields.slug = episodeSlug(episode, taken);
			const credit = credits.get(episode.guid);
			const ids = (names: string[]) => names.map((name) => people.get(name)).filter((id): id is string => Boolean(id));
			if (credit?.hosts.length) fields.hosts = ids(credit.hosts);
			if (credit?.guests.length) fields.guests = ids(credit.guests);

			if (options.fetchExtras) {
				const [transcriptFile, chaptersFile] = await Promise.all([
					(() => {
						const pick = pickTranscript(episode.transcripts);
						return pick ? fetchExtra(pick.url, 'text/vtt, application/x-subrip, text/plain') : null;
					})(),
					!fields.chapters && episode.chaptersUrl ? fetchExtra(episode.chaptersUrl, 'application/json') : null
				]);
				const transcript = transcriptFile ? transcriptFromFile(transcriptFile) : '';
				if (transcript) fields.transcript = transcript;
				const chapters = chaptersFile ? chaptersFromJson(chaptersFile) : [];
				if (chapters.length) fields.chapters = chapterRows(chapters);
			}

			const doc = await cms.create({ user }, 'episodes', fields, as(actor, { draft: !options.publish, depth: 0 }));
			added.add(episode.guid);
			remember.push([episode.guid, stateAfterCreate(fields, doc)]);
			results.push({
				guid: episode.guid,
				title: episode.title,
				status: 'added',
				id: String(doc.id),
				slug: String(doc.slug),
				transcript: Boolean(fields.transcript),
				chapters: Array.isArray(fields.chapters) ? fields.chapters.length : 0
			});
		} catch (err) {
			const known = err instanceof ValidationError || err instanceof APIError;
			if (!known) console.error('[talehoard] import failed for', episode.guid, err);
			results.push({
				guid: episode.guid,
				title: episode.title,
				status: 'failed',
				message: known ? (err as Error).message : 'Something went wrong saving this one.'
			});
		}
	}
	// What is remembered is a convenience for the next refresh; failing to keep it must not fail the import.
	if (db && remember.length) await writeStates(db, remember).catch((err) => console.warn('[talehoard] could not remember feed state', err));
	return results;
}

/** Save a handful of episodes as the editor who asked. See `saveEpisodes`. */
export async function importEpisodes(
	event: RequestEvent,
	episodes: FeedEpisode[],
	options: ImportOptions,
	mode: { update: boolean } = { update: false }
): Promise<EpisodeResult[]> {
	return saveEpisodes(actorOf(event), episodes, options, mode);
}

/** For the import page: is this document the show as first installed, untouched? */
export function isBlankShow(show: Doc): boolean {
	return (show.title === 'My podcast' || !show.title) && !show.description && !show.artwork;
}
