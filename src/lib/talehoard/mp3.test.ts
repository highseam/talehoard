import { describe, expect, it } from 'vitest';
import { id3v2Size, parseMp3Chunk, probeMp3 } from './mp3';

/** MPEG-2 Layer III, 64 kbps, 24 kHz, mono: FF F3 84 C4. */
const HEADER_V2_MONO = [0xff, 0xf3, 0x84, 0xc4];
/** MPEG-1 Layer III, 128 kbps, 44.1 kHz, stereo: FF FB 90 00. */
const HEADER_V1_STEREO = [0xff, 0xfb, 0x90, 0x00];

function frameWithXing(header: number[], sideInfo: number, frames: number, tag = 'Xing'): Uint8Array {
	const bytes = new Uint8Array(512);
	bytes.set(header, 0);
	const at = 4 + sideInfo;
	for (let i = 0; i < 4; i++) bytes[at + i] = tag.charCodeAt(i);
	bytes.set([0, 0, 0, 1], at + 4); // flags: frame count present
	bytes.set([(frames >>> 24) & 0xff, (frames >>> 16) & 0xff, (frames >>> 8) & 0xff, frames & 0xff], at + 8);
	return bytes;
}

describe('id3v2Size', () => {
	it('returns 0 without a tag', () => {
		expect(id3v2Size(new Uint8Array([0xff, 0xfb, 0x90, 0, 0, 0, 0, 0, 0, 0]))).toBe(0);
	});

	it('decodes the synchsafe size and adds the header', () => {
		// "ID3", v2.4, no flags, size 0x00 0x00 0x02 0x01 → (2 << 7) | 1 = 257
		const head = new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 2, 1]);
		expect(id3v2Size(head)).toBe(267);
	});

	it('adds the footer when flagged', () => {
		const head = new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0x10, 0, 0, 0, 5]);
		expect(id3v2Size(head)).toBe(25);
	});
});

describe('parseMp3Chunk', () => {
	it('reads an exact duration from a Xing header (MPEG-2 mono)', () => {
		// 19,400 frames × 576 samples ÷ 24,000 Hz = 465.6 s
		const info = parseMp3Chunk(frameWithXing(HEADER_V2_MONO, 9, 19_400), 0, 4_519_100);
		expect(info?.method).toBe('xing');
		expect(info?.sampleRate).toBe(24_000);
		expect(info?.durationSeconds).toBeCloseTo(465.6, 5);
	});

	it('reads an Info header the same way (MPEG-1 stereo)', () => {
		// 10,000 frames × 1152 samples ÷ 44,100 Hz ≈ 261.22 s
		const info = parseMp3Chunk(frameWithXing(HEADER_V1_STEREO, 32, 10_000, 'Info'), 0, 5_000_000);
		expect(info?.method).toBe('xing');
		expect(info?.durationSeconds).toBeCloseTo(261.224, 2);
	});

	it('estimates from size when there is no VBR header', () => {
		const chunk = new Uint8Array(512);
		chunk.set(HEADER_V1_STEREO, 0);
		// 1,600,000 bytes at 128 kbps = 100 s
		const info = parseMp3Chunk(chunk, 0, 1_600_000);
		expect(info?.method).toBe('cbr-estimate');
		expect(info?.bitrateKbps).toBe(128);
		expect(info?.durationSeconds).toBeCloseTo(100, 5);
	});

	it('returns null for bytes that are not MP3', () => {
		expect(parseMp3Chunk(new Uint8Array(512), 0, 1000)).toBeNull();
	});
});

describe('probeMp3', () => {
	it('skips the ID3 tag and makes two small reads', async () => {
		const tag = new Uint8Array(267);
		tag.set([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 2, 1], 0);
		const frame = frameWithXing(HEADER_V2_MONO, 9, 19_400);
		const file = new Uint8Array(tag.length + frame.length);
		file.set(tag, 0);
		file.set(frame, tag.length);

		const reads: Array<[number, number]> = [];
		const info = await probeMp3(async (start, length) => {
			reads.push([start, length]);
			return file.subarray(start, start + length);
		}, 4_519_100);

		expect(reads).toEqual([
			[0, 10],
			[267, 8192]
		]);
		expect(info?.durationSeconds).toBeCloseTo(465.6, 5);
	});
});
