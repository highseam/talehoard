import { describe, expect, it } from 'vitest';
import { claimCheck, readReport, readStates, writeReport, writeStates } from './state';

/** A stand-in for the two D1 tables this uses, with just the statements it sends. */
function database() {
	const tables = new Map<string, Map<string, string>>();
	const table = (sql: string) => (/th_feed_state/.test(sql) ? 'th_feed_state' : 'th_install');
	const statement = (sql: string, args: unknown[] = []) => ({
		sql,
		args,
		bind: (...bound: unknown[]) => statement(sql, bound),
		async run() {
			const name = table(sql);
			if (/^CREATE TABLE/.test(sql)) {
				if (!tables.has(name)) tables.set(name, new Map());
				return { meta: { changes: 0 } };
			}
			const rows = tables.get(name);
			if (!rows) throw new Error(`no such table: ${name}`);
			const [key, value, cutoff] = args.map(String);
			if (/WHERE th_install\.value < \?/.test(sql)) {
				const held = rows.get(key);
				if (held !== undefined && !(held < cutoff)) return { meta: { changes: 0 } };
			}
			rows.set(key, value);
			return { meta: { changes: 1 } };
		},
		async first() {
			const rows = tables.get(table(sql));
			if (!rows) throw new Error('no such table');
			const value = rows.get(String(args[0]));
			return value === undefined ? null : { value };
		},
		async all() {
			const rows = tables.get(table(sql));
			if (!rows) throw new Error('no such table');
			return { results: args.map(String).filter((key) => rows.has(key)).map((guid) => ({ guid, state: rows.get(guid) })) };
		}
	});
	const db = {
		prepare: (sql: string) => statement(sql),
		batch: async (statements: ReturnType<typeof statement>[]) => Promise.all(statements.map((s) => s.run()))
	};
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	return { db: db as any, tables };
}

const state = { title: { fed: 'a1', wrote: 'b2' }, audioUrl: { fed: 'c3', wrote: 'c3' } };

describe('what is remembered per episode', () => {
	it('is nothing on a site that has never refreshed', async () => {
		expect((await readStates(database().db, ['g1'])).size).toBe(0);
	});

	it('comes back by GUID, for many at once', async () => {
		const { db } = database();
		const guids = Array.from({ length: 95 }, (_, i) => `guid-${i}`);
		await writeStates(db, guids.map((guid) => [guid, state]));
		const back = await readStates(db, [...guids, 'not-here']);
		expect(back.size).toBe(95);
		expect(back.get('guid-94')).toEqual(state);
	});

	it('replaces what was remembered before', async () => {
		const { db } = database();
		await writeStates(db, [['g1', state]]);
		await writeStates(db, [['g1', { title: { fed: 'z9', wrote: 'z9' } }]]);
		expect((await readStates(db, ['g1'])).get('g1')).toEqual({ title: { fed: 'z9', wrote: 'z9' } });
	});

	it('ignores a row that is not a state', async () => {
		const { db, tables } = database();
		await writeStates(db, [['g1', state]]);
		tables.get('th_feed_state')!.set('g2', 'not json');
		expect([...(await readStates(db, ['g1', 'g2'])).keys()]).toEqual(['g1']);
	});
});

describe('the note of the last check', () => {
	it('is kept and read back', async () => {
		const { db } = database();
		expect(await readReport(db)).toBeNull();
		const report = { at: '2026-12-15T05:00:00.000Z', ok: true, message: '1 new episode added.', added: 1, updated: 0 };
		await writeReport(db, report);
		expect(await readReport(db)).toEqual(report);
	});
});

describe('whose turn it is to check', () => {
	const HOUR = 60 * 60 * 1000;
	const noon = Date.parse('2026-12-15T12:00:00Z');

	it('goes to the first to ask, and to nobody else for an hour', async () => {
		const { db } = database();
		expect(await claimCheck(db, HOUR, noon)).toBe(true);
		expect(await claimCheck(db, HOUR, noon + 1000)).toBe(false);
		expect(await claimCheck(db, HOUR, noon + HOUR - 1000)).toBe(false);
		expect(await claimCheck(db, HOUR, noon + HOUR + 1000)).toBe(true);
		expect(await claimCheck(db, HOUR, noon + HOUR + 2000)).toBe(false);
	});
});
