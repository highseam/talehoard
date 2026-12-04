/**
 * Download counts in D1. Four small tables, created on first use:
 *
 *   th_stat_salts     one random salt per day, for listener ids; kept 2 days
 *   th_stat_hits      one row per listener, file and day while that day is
 *                     being counted; kept 2 days, then deleted
 *   th_stat_daily     the counts that are kept: downloads per day, file, app
 *                     and country
 *   th_stat_filtered  requests left out, per day and reason
 *
 * Only th_stat_daily and th_stat_filtered are long-lived, and neither holds
 * anything about a person.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { dayRange, shiftDay, type FilterReason } from './stats';

const SCHEMA = [
	`CREATE TABLE IF NOT EXISTS th_stat_salts (day TEXT PRIMARY KEY, salt TEXT NOT NULL)`,
	`CREATE TABLE IF NOT EXISTS th_stat_hits (day TEXT NOT NULL, audio TEXT NOT NULL, listener TEXT NOT NULL, bytes INTEGER NOT NULL, counted INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, audio, listener))`,
	`CREATE TABLE IF NOT EXISTS th_stat_daily (day TEXT NOT NULL, audio TEXT NOT NULL, app TEXT NOT NULL, country TEXT NOT NULL, downloads INTEGER NOT NULL, PRIMARY KEY (day, audio, app, country))`,
	`CREATE TABLE IF NOT EXISTS th_stat_filtered (day TEXT NOT NULL, reason TEXT NOT NULL, requests INTEGER NOT NULL, PRIMARY KEY (day, reason))`
];

/** How long listener rows and salts are kept, in days, counting today. */
const KEEP_DAYS = 2;

// Per isolate: the schema is checked once, and each day's salt is read once.
const ready = new WeakMap<D1Database, Promise<void>>();
const salts = new WeakMap<D1Database, Map<string, string>>();

export function ensureSchema(db: D1Database): Promise<void> {
	let promise = ready.get(db);
	if (!promise) {
		promise = db.batch(SCHEMA.map((sql) => db.prepare(sql))).then(() => undefined);
		// A failed attempt must not stick: the next request tries again.
		promise.catch(() => ready.delete(db));
		ready.set(db, promise);
	}
	return promise;
}

function randomSalt(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(16));
	return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * The salt for a day, made the first time it is asked for. Making a new day's
 * salt is also the moment yesterday's leftovers are cleared out.
 */
export async function daySalt(db: D1Database, day: string): Promise<string> {
	await ensureSchema(db);
	let cache = salts.get(db);
	if (!cache) salts.set(db, (cache = new Map()));
	const known = cache.get(day);
	if (known) return known;

	const created = await db
		.prepare(`INSERT OR IGNORE INTO th_stat_salts (day, salt) VALUES (?, ?)`)
		.bind(day, randomSalt())
		.run();
	const row = await db.prepare(`SELECT salt FROM th_stat_salts WHERE day = ?`).bind(day).first<{ salt: string }>();
	if (!row) throw new Error(`no salt for ${day}`);
	if (created.meta.changes) {
		const cutoff = shiftDay(day, 1 - KEEP_DAYS);
		await db.batch([
			db.prepare(`DELETE FROM th_stat_hits WHERE day < ?`).bind(cutoff),
			db.prepare(`DELETE FROM th_stat_salts WHERE day < ?`).bind(cutoff)
		]);
	}
	cache.clear();
	cache.set(day, row.salt);
	return row.salt;
}

export interface Hit {
	day: string;
	/** Id of the audio document. */
	audio: string;
	listener: string;
	/** Bytes this request covered. */
	bytes: number;
	/** Bytes that make a download for this file. */
	threshold: number;
	app: string;
	/** Two-letter country code, or '' when unknown. */
	country: string;
}

/**
 * Add a request to a listener's running total for the day. Returns true when
 * this request is the one that turned it into a download; a listener is
 * counted at most once per file per day.
 */
export async function recordHit(db: D1Database, hit: Hit): Promise<boolean> {
	await ensureSchema(db);
	const row = await db
		.prepare(
			`INSERT INTO th_stat_hits (day, audio, listener, bytes, counted) VALUES (?, ?, ?, ?, 0)
			 ON CONFLICT (day, audio, listener) DO UPDATE SET bytes = bytes + excluded.bytes
			 RETURNING bytes, counted`
		)
		.bind(hit.day, hit.audio, hit.listener, Math.max(0, Math.floor(hit.bytes)))
		.first<{ bytes: number; counted: number }>();
	if (!row || row.counted || row.bytes < hit.threshold) return false;

	// Two requests can cross the line at once; only one of them gets to count.
	const claim = await db
		.prepare(`UPDATE th_stat_hits SET counted = 1 WHERE day = ? AND audio = ? AND listener = ? AND counted = 0`)
		.bind(hit.day, hit.audio, hit.listener)
		.run();
	if (!claim.meta.changes) return false;

	await db
		.prepare(
			`INSERT INTO th_stat_daily (day, audio, app, country, downloads) VALUES (?, ?, ?, ?, 1)
			 ON CONFLICT (day, audio, app, country) DO UPDATE SET downloads = downloads + 1`
		)
		.bind(hit.day, hit.audio, hit.app, hit.country)
		.run();
	return true;
}

export async function recordFiltered(db: D1Database, day: string, reason: FilterReason): Promise<void> {
	await ensureSchema(db);
	await db
		.prepare(
			`INSERT INTO th_stat_filtered (day, reason, requests) VALUES (?, ?, 1)
			 ON CONFLICT (day, reason) DO UPDATE SET requests = requests + 1`
		)
		.bind(day, reason)
		.run();
}

export interface StatsReport {
	/** First and last day of the period, inclusive. */
	from: string;
	to: string;
	/** One entry per day of the period, oldest first, zeros included. */
	days: { day: string; downloads: number }[];
	total: number;
	/** The same number of days immediately before the period. */
	previous: number;
	today: number;
	allTime: number;
	/** The first day anything was counted, or null when nothing has been. */
	since: string | null;
	audio: { audio: string; downloads: number; allTime: number }[];
	apps: { app: string; downloads: number }[];
	countries: { country: string; downloads: number }[];
	filtered: { reason: FilterReason; requests: number }[];
}

type Count = { n: number | null };

/** Downloads counted from `from` to `to`, both inclusive. */
export async function readTotal(db: D1Database, from: string, to: string): Promise<number> {
	await ensureSchema(db);
	const row = await db
		.prepare(`SELECT SUM(downloads) AS n FROM th_stat_daily WHERE day >= ? AND day <= ?`)
		.bind(from, to)
		.first<Count>();
	return row?.n ?? 0;
}

/** Everything the stats page shows for the `count` days ending on `today`. */
export async function readReport(db: D1Database, today: string, count: number): Promise<StatsReport> {
	await ensureSchema(db);
	const range = dayRange(today, count);
	const from = range[0];
	const previousFrom = shiftDay(from, -count);

	const [byDay, previous, allTime, byAudio, audioAllTime, byApp, byCountry, filtered] = await db.batch([
		db.prepare(`SELECT day, SUM(downloads) AS n FROM th_stat_daily WHERE day >= ? AND day <= ? GROUP BY day`).bind(from, today),
		db.prepare(`SELECT SUM(downloads) AS n FROM th_stat_daily WHERE day >= ? AND day < ?`).bind(previousFrom, from),
		db.prepare(`SELECT SUM(downloads) AS n, MIN(day) AS since FROM th_stat_daily`),
		db
			.prepare(`SELECT audio, SUM(downloads) AS n FROM th_stat_daily WHERE day >= ? AND day <= ? GROUP BY audio`)
			.bind(from, today),
		db.prepare(`SELECT audio, SUM(downloads) AS n FROM th_stat_daily GROUP BY audio`),
		db
			.prepare(
				`SELECT app, SUM(downloads) AS n FROM th_stat_daily WHERE day >= ? AND day <= ? GROUP BY app ORDER BY n DESC, app`
			)
			.bind(from, today),
		db
			.prepare(
				`SELECT country, SUM(downloads) AS n FROM th_stat_daily WHERE day >= ? AND day <= ? GROUP BY country ORDER BY n DESC, country`
			)
			.bind(from, today),
		db
			.prepare(
				`SELECT reason, SUM(requests) AS n FROM th_stat_filtered WHERE day >= ? AND day <= ? GROUP BY reason ORDER BY n DESC, reason`
			)
			.bind(from, today)
	]);

	const perDay = new Map((byDay.results as { day: string; n: number }[]).map((row) => [row.day, row.n]));
	const days = range.map((day) => ({ day, downloads: perDay.get(day) ?? 0 }));
	const inPeriod = new Map((byAudio.results as { audio: string; n: number }[]).map((row) => [row.audio, row.n]));
	const totals = allTime.results[0] as (Count & { since: string | null }) | undefined;

	return {
		from,
		to: today,
		days,
		total: days.reduce((sum, entry) => sum + entry.downloads, 0),
		previous: (previous.results[0] as Count | undefined)?.n ?? 0,
		today: perDay.get(today) ?? 0,
		allTime: totals?.n ?? 0,
		since: totals?.since ?? null,
		audio: (audioAllTime.results as { audio: string; n: number }[])
			.map((row) => ({ audio: row.audio, downloads: inPeriod.get(row.audio) ?? 0, allTime: row.n }))
			.sort((a, b) => b.downloads - a.downloads || b.allTime - a.allTime),
		apps: (byApp.results as { app: string; n: number }[]).map((row) => ({ app: row.app, downloads: row.n })),
		countries: (byCountry.results as { country: string; n: number }[]).map((row) => ({
			country: row.country,
			downloads: row.n
		})),
		filtered: (filtered.results as { reason: FilterReason; n: number }[]).map((row) => ({
			reason: row.reason,
			requests: row.n
		}))
	};
}
