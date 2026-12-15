/**
 * Keeping an imported episode in step with the feed it came from, field by
 * field, without undoing anything done to it here.
 *
 * A site can follow a show that stays at its host: episodes are published
 * there and appear here. The host goes on being where a title is corrected
 * or a file replaced, so those changes have to arrive too. But the site is
 * also where a transcript is added and a title sometimes reworded, and a
 * refresh that put the feed's wording back would make editing here pointless.
 *
 * So two things are remembered for each field the feed supplies: what the
 * feed last said, and what this site held right after it was written. On a
 * refresh:
 *
 *   feed unchanged                      → nothing to do
 *   feed changed, field untouched here  → take the feed's value
 *   feed changed, field edited here     → keep the edit (the feed's value is
 *                                         noted, so it is not raised again)
 *
 * Only what is remembered is compared, never the feed's value against the
 * site's directly: the CMS stores rich text and dates in its own shape, and
 * two tellings of the same notes would look like an edit.
 */
import type { Doc } from 'highseam/core/types.js';
import { shortHash } from './plan';

/** The fields a feed supplies and goes on owning. Everything else on an episode belongs to the site. */
export const FEED_FIELDS = [
	'title',
	'notes',
	'excerpt',
	'publishedAt',
	'audioUrl',
	'audioBytes',
	'audioType',
	'audioDuration',
	'coverUrl',
	'number',
	'season',
	'episodeType',
	'explicit'
] as const;
export type FeedField = (typeof FEED_FIELDS)[number];

/** Left alone once the audio has been brought here: the file in storage is the episode's audio then. */
const AUDIO: ReadonlySet<FeedField> = new Set(['audioUrl', 'audioBytes', 'audioType', 'audioDuration']);
/** Stored by the CMS exactly as given, so the site's value can be compared with the feed's directly. */
const PLAIN: ReadonlySet<FeedField> = new Set(FEED_FIELDS.filter((field) => field !== 'notes' && field !== 'excerpt'));

/** What to call each field when telling someone what changed. */
export const FIELD_NAMES: Record<FeedField, string> = {
	title: 'title',
	notes: 'show notes',
	excerpt: 'excerpt',
	publishedAt: 'release date',
	audioUrl: 'audio',
	audioBytes: 'audio',
	audioType: 'audio',
	audioDuration: 'length',
	coverUrl: 'cover',
	number: 'episode number',
	season: 'season',
	episodeType: 'type',
	explicit: 'explicit setting'
};

export interface FieldState {
	/** A mark of what the feed last said. */
	fed: string;
	/** A mark of what the site held after that was written. A different mark now means it was edited here. */
	wrote: string;
}
export type SyncState = Partial<Record<FeedField, FieldState>>;

/** Stands for "edited here before anything was remembered": no value has this mark. */
const EDITED = '!';

/** A short mark that is the same for the same value. Dates are compared as moments, empty as empty. */
export function mark(field: FeedField, value: unknown): string {
	if (value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length)) return '-';
	if (field === 'publishedAt') {
		const at = Date.parse(String(value));
		return Number.isFinite(at) ? `t${at}` : shortHash(String(value));
	}
	if (field === 'explicit') return value === true ? 'y' : '-';
	return shortHash(typeof value === 'string' ? value : JSON.stringify(value));
}

const applies = (field: FeedField, doc: Doc) => !(AUDIO.has(field) && doc.audio);

/** What to remember about an episode that was just made from the feed. */
export function stateAfterCreate(fed: Record<string, unknown>, doc: Doc): SyncState {
	const state: SyncState = {};
	for (const field of FEED_FIELDS) state[field] = { fed: mark(field, fed[field]), wrote: mark(field, doc[field]) };
	return state;
}

export interface SyncPlan {
	/** Fields to write, with the feed's values. Empty when the episode is up to date. */
	changes: Partial<Record<FeedField, unknown>>;
	/** What to remember afterwards. `wrote` for a changed field is filled in by `settle` once it is saved. */
	state: SyncState;
	/** Fields the feed changed that were kept as edited here. */
	kept: FeedField[];
	/** Whether what is remembered differs from before, so it needs saving even with no changes. */
	remember: boolean;
}

/**
 * Compare an episode with what the feed says now.
 *
 * An episode imported before anything was remembered has no state. Its
 * plain fields are compared directly: one that matches the feed is in step,
 * one that differs is taken to have been edited here and is kept for good.
 * Its notes and excerpt cannot be compared that way, so they are taken as
 * in step and follow the feed from now on.
 */
export function planSync(doc: Doc, fed: Record<string, unknown>, before: SyncState | null): SyncPlan {
	const changes: SyncPlan['changes'] = {};
	const state: SyncState = { ...(before ?? {}) };
	const kept: FeedField[] = [];
	let remember = false;
	for (const field of FEED_FIELDS) {
		if (!applies(field, doc)) continue;
		const fedNow = mark(field, fed[field]);
		const here = mark(field, doc[field]);
		const prior = before?.[field];
		if (!prior) {
			state[field] = { fed: fedNow, wrote: PLAIN.has(field) && here !== fedNow ? EDITED : here };
			remember = true;
			continue;
		}
		if (fedNow === prior.fed) continue;
		remember = true;
		if (here === prior.wrote) {
			changes[field] = fed[field] ?? null;
			state[field] = { fed: fedNow, wrote: prior.wrote };
		} else {
			kept.push(field);
			state[field] = { fed: fedNow, wrote: prior.wrote };
		}
	}
	return { changes, state, kept, remember };
}

/** After the changes are saved: remember what the site now holds for each. */
export function settle(plan: SyncPlan, saved: Doc): SyncState {
	const state: SyncState = { ...plan.state };
	for (const field of Object.keys(plan.changes) as FeedField[]) {
		const entry = state[field];
		if (entry) state[field] = { fed: entry.fed, wrote: mark(field, saved[field]) };
	}
	return state;
}

/** The names of the changed fields, each once, for a line of text: "title, audio". */
export function namesOf(fields: FeedField[]): string[] {
	return [...new Set(fields.map((field) => FIELD_NAMES[field]))];
}

/** State from a stored row; anything that is not one is treated as nothing remembered. */
export function asState(text: string | null | undefined): SyncState | null {
	try {
		const raw = JSON.parse(text ?? 'null') as Record<string, unknown> | null;
		if (!raw || typeof raw !== 'object') return null;
		const state: SyncState = {};
		for (const field of FEED_FIELDS) {
			const entry = raw[field] as { fed?: unknown; wrote?: unknown } | undefined;
			if (entry && typeof entry.fed === 'string' && typeof entry.wrote === 'string') state[field] = { fed: entry.fed, wrote: entry.wrote };
		}
		return Object.keys(state).length ? state : null;
	} catch {
		return null;
	}
}
