import { describe, expect, it } from 'vitest';
import { clearPosition, reachedPosition, saveKeepGoing, savedKeepGoing, resumePosition, saveReached, savePosition, savedRate, saveRate } from './playerStore';

function memory(initial: Record<string, string> = {}) {
	const data = new Map(Object.entries(initial));
	return {
		getItem: (key: string) => data.get(key) ?? null,
		setItem: (key: string, value: string) => void data.set(key, value),
		data
	};
}

describe('positions', () => {
	it('resumes where an episode was left', () => {
		const store = memory();
		savePosition('one', 125.7, store);
		expect(resumePosition('one', 400, store)).toBe(125);
		expect(resumePosition('two', 400, store)).toBeNull();
	});

	it('starts over near the beginning or the end', () => {
		const store = memory();
		savePosition('early', 3, store);
		savePosition('late', 392, store);
		expect(resumePosition('early', 400, store)).toBeNull();
		expect(resumePosition('late', 400, store)).toBeNull();
		// Without a known duration there is no end to be near.
		expect(resumePosition('late', null, store)).toBe(392);
	});

	it('keeps the newest entries and drops the oldest', () => {
		const store = memory();
		for (let i = 0; i < 45; i++) savePosition(`ep-${i}`, 100 + i, store);
		expect(resumePosition('ep-44', null, store)).toBe(144);
		expect(resumePosition('ep-5', null, store)).toBe(105);
		expect(resumePosition('ep-4', null, store)).toBeNull();
	});

	it('forgets an episode that finished', () => {
		const store = memory();
		savePosition('one', 100, store);
		clearPosition('one', store);
		expect(resumePosition('one', 400, store)).toBeNull();
	});

	it('survives missing, corrupt or throwing storage', () => {
		expect(resumePosition('one', 400, null)).toBeNull();
		expect(resumePosition('one', 400, memory({ 'talehoard:positions': '{not json' }))).toBeNull();
		expect(resumePosition('one', 400, memory({ 'talehoard:positions': '[["one","x"],7]' }))).toBeNull();
		const broken = {
			getItem: () => {
				throw new Error('blocked');
			},
			setItem: () => {
				throw new Error('blocked');
			}
		};
		expect(() => savePosition('one', 10, broken)).not.toThrow();
		expect(resumePosition('one', 400, broken)).toBeNull();
	});
});

describe('rate', () => {
	it('remembers an allowed speed and ignores anything else', () => {
		const store = memory();
		saveRate(1.5, store);
		expect(savedRate([1, 1.25, 1.5, 2], store)).toBe(1.5);
		expect(savedRate([1, 2], store)).toBeNull();
		expect(savedRate([1, 2], memory({ 'talehoard:rate': 'fast' }))).toBeNull();
		expect(savedRate([1, 2], null)).toBeNull();
	});
});

describe('reached', () => {
	it('only moves forward, and outlives finishing the episode', () => {
		const store = memory();
		saveReached('one', 300, store);
		saveReached('one', 120, store);
		savePosition('one', 120, store);
		clearPosition('one', store);
		expect(reachedPosition('one', store)).toBe(300);
		expect(reachedPosition('two', store)).toBe(0);
	});
});

describe('going on to the next episode', () => {
	it('is on until it is turned off, and remembers', () => {
		const store = memory();
		expect(savedKeepGoing(store)).toBe(true);
		saveKeepGoing(false, store);
		expect(savedKeepGoing(store)).toBe(false);
		saveKeepGoing(true, store);
		expect(savedKeepGoing(store)).toBe(true);
	});
});
