import { describe, expect, it } from 'vitest';
import {
	audioType,
	MAX_UPLOAD_BYTES,
	PART_BYTES,
	partCount,
	partRange,
	readableBytes,
	safeName,
	titleFromFilename,
	UPLOAD_KEY,
	uploadProblem
} from './upload';

describe('audioType', () => {
	it('takes the browser’s word when it says audio', () => {
		expect(audioType('show.mp3', 'audio/mpeg')).toBe('audio/mpeg');
		expect(audioType('show.bin', 'Audio/X-M4A')).toBe('audio/x-m4a');
	});

	it('goes by the extension when the browser says nothing useful', () => {
		expect(audioType('show.MP3', '')).toBe('audio/mpeg');
		expect(audioType('show.m4a', null)).toBe('audio/mp4');
		expect(audioType('show.opus', 'application/octet-stream')).toBe('audio/ogg');
	});

	it('refuses anything else', () => {
		expect(audioType('notes.pdf', 'application/pdf')).toBeNull();
		expect(audioType('video.mp3', 'video/mp4')).toBeNull();
		expect(audioType('noextension', '')).toBeNull();
		expect(audioType('archive.zip', '')).toBeNull();
	});
});

describe('parts', () => {
	it('follows R2’s rules: equal pieces of at least 5 MiB, the last one smaller', () => {
		expect(PART_BYTES).toBeGreaterThanOrEqual(5 * 1024 * 1024);
		const size = PART_BYTES * 3 + 1234;
		expect(partCount(size)).toBe(4);
		expect(partRange(1, size)).toEqual({ start: 0, end: PART_BYTES });
		expect(partRange(3, size)).toEqual({ start: PART_BYTES * 2, end: PART_BYTES * 3 });
		expect(partRange(4, size)).toEqual({ start: PART_BYTES * 3, end: size });
	});

	it('covers the file exactly, with nothing missed or doubled', () => {
		const size = PART_BYTES * 5 - 17;
		let covered = 0;
		for (let n = 1; n <= partCount(size); n++) {
			const { start, end } = partRange(n, size);
			expect(start).toBe(covered);
			covered = end;
		}
		expect(covered).toBe(size);
	});

	it('gives a small file one piece, and an exact multiple no empty tail', () => {
		expect(partCount(100)).toBe(1);
		expect(partRange(1, 100)).toEqual({ start: 0, end: 100 });
		expect(partCount(PART_BYTES * 2)).toBe(2);
	});

	it('keeps the biggest allowed file inside R2’s 10,000 pieces', () => {
		expect(partCount(MAX_UPLOAD_BYTES)).toBeLessThanOrEqual(10_000);
	});
});

describe('uploadProblem', () => {
	it('passes an ordinary episode and a very long one', () => {
		expect(uploadProblem({ name: 'ep.mp3', type: 'audio/mpeg', size: 60_000_000 })).toBeNull();
		expect(uploadProblem({ name: 'ep.mp3', type: 'audio/mpeg', size: 1_500_000_000 })).toBeNull();
	});

	it('explains what is wrong with the rest', () => {
		expect(uploadProblem({ name: 'ep.mp3', type: 'audio/mpeg', size: 0 })).toMatch(/empty/);
		expect(uploadProblem({ name: 'ep.pdf', type: 'application/pdf', size: 10 })).toMatch(/audio file/);
		expect(uploadProblem({ name: 'ep.mp3', type: 'audio/mpeg', size: MAX_UPLOAD_BYTES + 1 })).toMatch(/2\.1 GB/);
		expect(uploadProblem({ name: 'ep.mp3', type: 'audio/mpeg', size: 1.5 })).toMatch(/empty/);
	});
});

describe('names', () => {
	it('makes file names safe for a storage key', () => {
		expect(safeName('Épisode 12: the crowd (final).mp3')).toBe('_pisode_12_the_crowd_final_.mp3');
		expect(safeName('../../etc/passwd')).toBe('.._.._etc_passwd');
		expect(safeName('')).toBe('file');
		expect(safeName('a'.repeat(300) + '.mp3')).toHaveLength(120);
	});

	it('recognises the keys it makes and nothing else', () => {
		const id = '8daf463d-b95b-497f-babc-56c1f3efba70';
		expect(UPLOAD_KEY.test(`${id}/${safeName('The Crowd.mp3')}`)).toBe(true);
		expect(UPLOAD_KEY.test(`${id}/../other.mp3`)).toBe(false);
		expect(UPLOAD_KEY.test(`${id}/a/b.mp3`)).toBe(false);
		expect(UPLOAD_KEY.test('cover.png')).toBe(false);
		expect(UPLOAD_KEY.test(`${id}/`)).toBe(false);
	});

	it('turns a file name into a starting title', () => {
		expect(titleFromFilename('ep-12_the_crowd.mp3')).toBe('Ep 12 the crowd');
		expect(titleFromFilename('campfire-part-4.mp3')).toBe('Campfire part 4');
		expect(titleFromFilename('.mp3')).toBe('Untitled episode');
	});

	it('writes sizes the way a file manager does', () => {
		expect(readableBytes(512)).toBe('512 bytes');
		expect(readableBytes(1536)).toBe('1.5 KB');
		expect(readableBytes(95_000_000)).toBe('95.0 MB');
		expect(readableBytes(312_400_000)).toBe('312 MB');
		expect(readableBytes(1_250_000_000)).toBe('1.3 GB');
	});
});
