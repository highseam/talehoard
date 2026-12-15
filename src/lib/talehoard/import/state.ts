/**
 * Where the refresh keeps what it remembers: per imported episode, the marks
 * `sync.ts` compares, and for the show, when the feed was last checked and
 * how that went.
 *
 * Both live in the site's database beside the CMS's own tables, not in the
 * episodes: this is bookkeeping, it changes on checks that change nothing an
 * editor would call a change, and it has no business in an episode's history.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { asState, type SyncState } from './sync';

const STATE_TABLE = 'CREATE TABLE IF NOT EXISTS th_feed_state (guid TEXT PRIMARY KEY, state TEXT NOT NULL)';
const INSTALL_TABLE = 'CREATE TABLE IF NOT EXISTS th_install (key TEXT PRIMARY KEY, value TEXT NOT NULL)';
const CLAIM_ROW = 'feed-check-at';
const REPORT_ROW = 'feed-check';
/** D1 allows 100 bound values in a query; stay well inside it. */
const LOOKUP = 40;

/** What is remembered for these episodes. A site that has remembered nothing has no table, which is not an error. */
export async function readStates(db: D1Database, guids: string[]): Promise<Map<string, SyncState>> {
	const states = new Map<string, SyncState>();
	const unique = [...new Set(guids)];
	try {
		for (let i = 0; i < unique.length; i += LOOKUP) {
			const group = unique.slice(i, i + LOOKUP);
			const found = await db
				.prepare(`SELECT guid, state FROM th_feed_state WHERE guid IN (${group.map(() => '?').join(', ')})`)
				.bind(...group)
				.all<{ guid: string; state: string }>();
			for (const row of found.results ?? []) {
				const state = asState(row.state);
				if (state) states.set(row.guid, state);
			}
		}
	} catch {
		// No table yet.
	}
	return states;
}

export async function writeStates(db: D1Database, entries: [string, SyncState][]): Promise<void> {
	if (!entries.length) return;
	await db.prepare(STATE_TABLE).run();
	const upsert = db.prepare('INSERT INTO th_feed_state (guid, state) VALUES (?, ?) ON CONFLICT(guid) DO UPDATE SET state = excluded.state');
	// One round trip for the lot.
	await db.batch(entries.map(([guid, state]) => upsert.bind(guid, JSON.stringify(state))));
}

/** How the last check of the feed went. */
export interface CheckReport {
	/** When it finished, as an ISO date. */
	at: string;
	ok: boolean;
	/** In words fit to show: what was found, or what went wrong. */
	message: string;
	added: number;
	updated: number;
}

export async function readReport(db: D1Database): Promise<CheckReport | null> {
	try {
		const row = await db.prepare('SELECT value FROM th_install WHERE key = ?').bind(REPORT_ROW).first<{ value: string }>();
		const raw = JSON.parse(row?.value ?? 'null') as Partial<CheckReport> | null;
		if (!raw || typeof raw.at !== 'string' || typeof raw.message !== 'string') return null;
		return { at: raw.at, ok: raw.ok === true, message: raw.message, added: Number(raw.added) || 0, updated: Number(raw.updated) || 0 };
	} catch {
		return null;
	}
}

export async function writeReport(db: D1Database, report: CheckReport): Promise<void> {
	await db.prepare(INSTALL_TABLE).run();
	await db
		.prepare('INSERT INTO th_install (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
		.bind(REPORT_ROW, JSON.stringify(report))
		.run();
}

/**
 * Take the turn to check the feed, if nobody has in the last `every`
 * milliseconds. One statement, so of several requests arriving together
 * exactly one gets a yes.
 */
export async function claimCheck(db: D1Database, every: number, now = Date.now()): Promise<boolean> {
	await db.prepare(INSTALL_TABLE).run();
	const stamp = new Date(now).toISOString();
	const cutoff = new Date(now - every).toISOString();
	const result = await db
		.prepare(
			'INSERT INTO th_install (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value WHERE th_install.value < ?'
		)
		.bind(CLAIM_ROW, stamp, cutoff)
		.run();
	return (result.meta?.changes ?? 0) > 0;
}
