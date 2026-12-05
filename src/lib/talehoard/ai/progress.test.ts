import { describe, expect, it } from 'vitest';
import { forget, keep, recall, type Progress } from './progress';

function store() {
	const items = new Map<string, string>();
	return {
		items,
		getItem: (key: string) => items.get(key) ?? null,
		setItem: (key: string, value: string) => void items.set(key, value),
		removeItem: (key: string) => void items.delete(key)
	};
}

const cut = { size: 28_800_000, chunks: 42 };
const now = 1_800_000_000_000;
const progress: Progress = {
	...cut,
	nextPart: 7,
	offset: 448.2,
	lines: [
		{ start: 9, speaker: null, text: 'Welcome to the show.' },
		{ start: 32, speaker: 'Maya', text: 'Glad to be here.' }
	],
	at: now
};

describe('transcription progress', () => {
	it('comes back as it was kept', () => {
		const s = store();
		keep(s, 'ep1', progress);
		expect(recall(s, 'ep1', cut, now + 60_000)).toEqual(progress);
	});

	it('is kept per episode', () => {
		const s = store();
		keep(s, 'ep1', progress);
		expect(recall(s, 'ep2', cut, now)).toBeNull();
	});

	it('is dropped when the audio file is a different one', () => {
		const s = store();
		keep(s, 'ep1', progress);
		expect(recall(s, 'ep1', { ...cut, size: cut.size + 1 }, now)).toBeNull();
		expect(s.items.size).toBe(0);
	});

	it('is dropped after a week', () => {
		const s = store();
		keep(s, 'ep1', progress);
		expect(recall(s, 'ep1', cut, now + 8 * 24 * 60 * 60 * 1000)).toBeNull();
	});

	it('keeps a finished transcript that was never saved', () => {
		const s = store();
		keep(s, 'ep1', { ...progress, nextPart: 42 });
		expect(recall(s, 'ep1', cut, now)?.nextPart).toBe(42);
	});

	it('refuses anything that is not what it kept', () => {
		const s = store();
		for (const bad of ['not json', '{}', JSON.stringify({ ...progress, nextPart: 43 }), JSON.stringify({ ...progress, lines: [{ text: 5 }] })]) {
			s.setItem('talehoard:transcribing:ep1', bad);
			expect(recall(s, 'ep1', cut, now)).toBeNull();
		}
	});

	it('is gone once forgotten', () => {
		const s = store();
		keep(s, 'ep1', progress);
		forget(s, 'ep1');
		expect(recall(s, 'ep1', cut, now)).toBeNull();
	});

	it('does not throw where storage is refused', () => {
		const refusing = {
			getItem: () => {
				throw new Error('denied');
			},
			setItem: () => {
				throw new Error('denied');
			},
			removeItem: () => {
				throw new Error('denied');
			}
		};
		expect(() => keep(refusing, 'ep1', progress)).not.toThrow();
		expect(recall(refusing, 'ep1', cut, now)).toBeNull();
		expect(() => forget(refusing, 'ep1')).not.toThrow();
	});
});
