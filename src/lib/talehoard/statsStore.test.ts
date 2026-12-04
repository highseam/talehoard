import type { D1Database } from '@cloudflare/workers-types';
import { describe, expect, it } from 'vitest';
import { daySalt, readReport, readTotal, recordFiltered, recordHit, type Hit } from './statsStore';

// node:sqlite ships with Node 22.5 and later. On an older Node these tests are skipped.
// The name goes through a variable because this project carries no Node type definitions.
const moduleName = 'node:sqlite';
const sqlite = await import(/* @vite-ignore */ moduleName).catch(() => null);

/** The few D1 calls the store makes, over an in-memory SQLite database. */
function memoryD1(): D1Database {
	const db = new sqlite!.DatabaseSync(':memory:');
	type Value = string | number;
	const statement = (sql: string, params: Value[] = []) => ({
		sql,
		bind: (...values: Value[]) => statement(sql, values),
		run: async () => ({ success: true, results: [], meta: { changes: Number(db.prepare(sql).run(...params).changes) } }),
		first: async () => db.prepare(sql).get(...params) ?? null,
		all: async () => ({ success: true, results: db.prepare(sql).all(...params), meta: {} })
	});
	return {
		prepare: (sql: string) => statement(sql),
		batch: async (statements: ReturnType<typeof statement>[]) =>
			Promise.all(statements.map((entry) => (/^\s*select/i.test(entry.sql) ? entry.all() : entry.run())))
	} as unknown as D1Database;
}

const hit = (over: Partial<Hit> = {}): Hit => ({
	day: '2026-12-04',
	audio: 'audio-1',
	listener: 'listener-a',
	bytes: 1_000_000,
	threshold: 1_000_000,
	app: 'Apple Podcasts',
	country: 'AU',
	...over
});

describe.skipIf(!sqlite)('download counts', () => {
	it('counts a listener once per file per day', async () => {
		const db = memoryD1();
		expect(await recordHit(db, hit())).toBe(true);
		expect(await recordHit(db, hit())).toBe(false);
		expect(await recordHit(db, hit({ bytes: 9_000_000 }))).toBe(false);
		expect(await readTotal(db, '2026-12-04', '2026-12-04')).toBe(1);
	});

	it('counts the same listener again on another day, file or app', async () => {
		const db = memoryD1();
		await recordHit(db, hit());
		expect(await recordHit(db, hit({ day: '2026-12-05' }))).toBe(true);
		expect(await recordHit(db, hit({ audio: 'audio-2' }))).toBe(true);
		expect(await recordHit(db, hit({ listener: 'listener-b' }))).toBe(true);
		expect(await readTotal(db, '2026-12-01', '2026-12-31')).toBe(4);
	});

	it('adds up ranged requests until they reach a minute', async () => {
		const db = memoryD1();
		expect(await recordHit(db, hit({ bytes: 400_000 }))).toBe(false);
		expect(await recordHit(db, hit({ bytes: 400_000 }))).toBe(false);
		expect(await readTotal(db, '2026-12-04', '2026-12-04')).toBe(0);
		expect(await recordHit(db, hit({ bytes: 400_000 }))).toBe(true);
		expect(await recordHit(db, hit({ bytes: 400_000 }))).toBe(false);
		expect(await readTotal(db, '2026-12-04', '2026-12-04')).toBe(1);
	});

	it('lets only one of two simultaneous requests count', async () => {
		const db = memoryD1();
		const results = await Promise.all([recordHit(db, hit()), recordHit(db, hit()), recordHit(db, hit())]);
		expect(results.filter(Boolean)).toHaveLength(1);
		expect(await readTotal(db, '2026-12-04', '2026-12-04')).toBe(1);
	});

	it('keeps one salt per day and clears out old listener rows', async () => {
		const db = memoryD1();
		const first = await daySalt(db, '2026-12-01');
		expect(first).toMatch(/^[0-9a-f]{32}$/);
		expect(await daySalt(db, '2026-12-01')).toBe(first);
		await recordHit(db, hit({ day: '2026-12-01' }));
		await recordHit(db, hit({ day: '2026-12-03' }));

		expect(await daySalt(db, '2026-12-04')).not.toBe(first);
		const left = await db.prepare(`SELECT day FROM th_stat_hits ORDER BY day`).all<{ day: string }>();
		expect(left.results.map((row) => row.day)).toEqual(['2026-12-03']);
		const salts = await db.prepare(`SELECT day FROM th_stat_salts ORDER BY day`).all<{ day: string }>();
		expect(salts.results.map((row) => row.day)).toEqual(['2026-12-04']);
		// The counts themselves are kept.
		expect(await readTotal(db, '2026-12-01', '2026-12-04')).toBe(2);
	});

	it('reports a period with zero days filled in', async () => {
		const db = memoryD1();
		await recordHit(db, hit({ day: '2026-12-04' }));
		await recordHit(db, hit({ day: '2026-12-04', listener: 'b', app: 'Spotify', country: 'NZ' }));
		await recordHit(db, hit({ day: '2026-12-02', listener: 'c', audio: 'audio-2', country: '' }));
		await recordHit(db, hit({ day: '2026-11-27', listener: 'd' })); // the period before
		await recordHit(db, hit({ day: '2026-10-01', listener: 'e' })); // long ago
		await recordFiltered(db, '2026-12-04', 'bot');
		await recordFiltered(db, '2026-12-04', 'bot');
		await recordFiltered(db, '2026-12-03', 'probe');
		await recordFiltered(db, '2026-10-01', 'bot');

		const report = await readReport(db, '2026-12-04', 7);
		expect(report.from).toBe('2026-11-28');
		expect(report.days.map((d) => d.downloads)).toEqual([0, 0, 0, 0, 1, 0, 2]);
		expect(report.total).toBe(3);
		expect(report.previous).toBe(1);
		expect(report.today).toBe(2);
		expect(report.allTime).toBe(5);
		expect(report.since).toBe('2026-10-01');
		expect(report.audio).toEqual([
			{ audio: 'audio-1', downloads: 2, allTime: 4 },
			{ audio: 'audio-2', downloads: 1, allTime: 1 }
		]);
		expect(report.apps).toEqual([
			{ app: 'Apple Podcasts', downloads: 2 },
			{ app: 'Spotify', downloads: 1 }
		]);
		expect(report.countries).toEqual([
			{ country: '', downloads: 1 },
			{ country: 'AU', downloads: 1 },
			{ country: 'NZ', downloads: 1 }
		]);
		expect(report.filtered).toEqual([
			{ reason: 'bot', requests: 2 },
			{ reason: 'probe', requests: 1 }
		]);
	});

	it('reports an empty database without failing', async () => {
		const report = await readReport(memoryD1(), '2026-12-04', 30);
		expect(report.days).toHaveLength(30);
		expect(report.total).toBe(0);
		expect(report.allTime).toBe(0);
		expect(report.since).toBeNull();
		expect(report.audio).toEqual([]);
	});
});
