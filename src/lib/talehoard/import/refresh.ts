/**
 * Checking the feed a site follows, and bringing the site into step with it.
 *
 * A site can be the website of a show that stays at its host. Episodes are
 * published there, as they always were; this is what makes them appear here.
 * It reads the feed the show was imported from, adds episodes it has not
 * seen, and updates the ones it has (sync.ts says how).
 *
 * It runs two ways. An editor presses "Check now". And the site checks by
 * itself about once an hour, in the background of an ordinary visit: there
 * is no timer to set up, at the price that a site nobody visits does not
 * check until somebody does.
 */
import type { RequestEvent } from '@sveltejs/kit';
import type { Doc } from 'highseam/core/types.js';
import { DEFAULT_OPTIONS } from './plan';
import { FeedError, readFeed } from './rss';
import { FetchProblem, fetchFeed, publicUrl, saveEpisodes, type Actor, type EpisodeResult } from './server';
import { claimCheck, readReport, writeReport, type CheckReport } from './state';

/**
 * How many of the feed's newest episodes a check looks at. New episodes and
 * late corrections are at the top of a feed; looking at all of a
 * thousand-episode show every hour would spend most of a request's budget
 * finding nothing. The import page refreshes every episode when asked.
 */
export const RECENT = 60;
const HOUR = 60 * 60 * 1000;
/** How often one running copy of the site asks the database whether a check is due. */
const LOOK_EVERY = 5 * 60 * 1000;

export interface CheckResult extends CheckReport {
	results: EpisodeResult[];
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function summary(results: EpisodeResult[], looked: number): { message: string; added: number; updated: number; ok: boolean } {
	const added = results.filter((r) => r.status === 'added').length;
	const updated = results.filter((r) => r.status === 'updated').length;
	const failed = results.filter((r) => r.status === 'failed').length;
	const parts: string[] = [];
	if (added) parts.push(`${plural(added, 'new episode', 'new episodes')} added`);
	if (updated) parts.push(`${plural(updated, 'episode', 'episodes')} updated`);
	if (failed) parts.push(`${plural(failed, 'episode', 'episodes')} could not be saved`);
	const message = parts.length ? `${parts.join(', ')}.` : `Nothing new in the feed's ${plural(looked, 'newest episode', 'newest episodes')}.`;
	return { message: message.charAt(0).toUpperCase() + message.slice(1), added, updated, ok: failed === 0 };
}

/** Read the feed the show was imported from and bring its newest episodes into step. */
export async function checkFeed(actor: Actor, doFetch?: typeof fetch, now = new Date()): Promise<CheckResult> {
	const { cms, user } = actor;
	const done = (ok: boolean, message: string, results: EpisodeResult[] = [], added = 0, updated = 0): CheckResult => ({
		at: now.toISOString(),
		ok,
		message,
		added,
		updated,
		results
	});
	const show = (await cms.findGlobal({ user }, 'show', actor.system ? { depth: 0, overrideAccess: true } : { depth: 0 })) as Doc;
	const address = publicUrl(show.importedFrom);
	if (!address) return done(false, 'This show was not imported from a feed, so there is none to check.');

	let xml: string;
	try {
		({ xml } = await fetchFeed(address, doFetch));
	} catch (err) {
		if (err instanceof FetchProblem) return done(false, `The feed could not be read: ${err.message}`);
		throw err;
	}
	let episodes;
	try {
		episodes = readFeed(xml).episodes;
	} catch (err) {
		if (err instanceof FeedError) return done(false, `What came back from ${address.host} is not a podcast feed: ${err.message}`);
		throw err;
	}
	// Newest first, whatever order the host lists them in.
	const newest = [...episodes]
		.sort((a, b) => (Date.parse(b.publishedAt ?? '') || 0) - (Date.parse(a.publishedAt ?? '') || 0))
		.slice(0, RECENT);
	const results = await saveEpisodes(actor, newest, { ...DEFAULT_OPTIONS, publish: true }, { update: true });
	const { message, added, updated, ok } = summary(results, newest.length);
	return done(ok, message, results.filter((r) => r.status !== 'exists'), added, updated);
}

/** Check now, and keep a note of how it went for the import page to show. */
export async function checkAndReport(actor: Actor, doFetch?: typeof fetch): Promise<CheckResult> {
	const result = await checkFeed(actor, doFetch);
	if (actor.db) {
		const { results: _results, ...report } = result;
		await writeReport(actor.db, report).catch((err) => console.warn('[talehoard] could not note the feed check', err));
	}
	return result;
}

export { readReport };

let nextLook = 0;

/**
 * On an ordinary visit to a site that follows a feed: if an hour has gone
 * by since the feed was last checked, check it once the page is on its way.
 * Costs a visit nothing, and the database one small read every few minutes.
 */
export function followInBackground(event: RequestEvent, show: { follows: boolean } | null): void {
	if (!show?.follows) return;
	const db = event.platform?.env?.DB;
	const context = event.platform?.ctx ?? event.platform?.context;
	if (!db || !context || typeof context.waitUntil !== 'function') return;
	const now = Date.now();
	if (now < nextLook) return;
	nextLook = now + LOOK_EVERY;
	const actor: Actor = { cms: event.locals.cms, user: null, db, system: true };
	context.waitUntil(
		(async () => {
			if (!(await claimCheck(db, HOUR, now))) return;
			const result = await checkAndReport(actor);
			if (result.added || result.updated || !result.ok) console.log('[talehoard] feed check:', result.message);
		})().catch((err) => console.warn('[talehoard] feed check failed', err))
	);
}

/** For tests: forget that this copy of the site looked recently. */
export function forgetLook(): void {
	nextLook = 0;
}
