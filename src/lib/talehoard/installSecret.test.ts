import { describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { installSecret, usableSecret } from './installSecret';

describe('usableSecret', () => {
	it('accepts a long secret of the owner\'s own', () => {
		expect(usableSecret('f3b1c0e2a9d84c5e9b7a6d5c4b3a2f1e')).toBe(true);
		expect(usableSecret('correct horse battery staple')).toBe(true);
	});

	it('refuses what is missing, short, or public knowledge', () => {
		expect(usableSecret(undefined)).toBe(false);
		expect(usableSecret('')).toBe(false);
		expect(usableSecret('short')).toBe(false);
		// The example file's value, and the constant highseam falls back to.
		expect(usableSecret('change-me-to-a-long-random-string')).toBe(false);
		expect(usableSecret('dev-secret-change-me')).toBe(false);
		expect(usableSecret('  Change-Me-To-A-Long-Random-String ')).toBe(false);
		expect(usableSecret(12345678901234567890)).toBe(false);
	});
});

describe('installSecret', () => {
	/** A stand-in for D1 with one table, enough for the three statements used. */
	function fakeDb() {
		const rows = new Map<string, string>();
		const calls: string[] = [];
		const db = {
			prepare(sql: string) {
				let args: string[] = [];
				const statement = {
					bind: (...values: string[]) => ((args = values), statement),
					run: async () => {
						calls.push(sql.split(' ')[0]);
						if (sql.startsWith('INSERT OR IGNORE') && !rows.has(args[0])) rows.set(args[0], args[1]);
					},
					first: async () => (rows.has(args[0]) ? { value: rows.get(args[0]) } : null)
				};
				return statement;
			}
		} as unknown as D1Database;
		return { db, rows, calls };
	}

	it('makes a random secret once and gives the same one every time after', async () => {
		const { db, rows, calls } = fakeDb();
		const first = await installSecret(db);
		expect(first).toMatch(/^[0-9a-f]{64}$/);
		expect(rows.get('session-secret')).toBe(first);
		expect(await installSecret(db)).toBe(first);
		// The second call is answered from memory: the database is asked once per isolate.
		expect(calls.filter((c) => c === 'INSERT')).toHaveLength(1);
	});
});
