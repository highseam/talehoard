import { describe, expect, it } from 'vitest';
import { findFrame, takeFrames } from '../mp3';
import { chunkBytesFor, chunkCount, readChunk } from './chunks';

/** MPEG-1 Layer III, 128 kbps, 44.1 kHz: 417 bytes a frame, 418 with padding. */
const SECONDS_PER_FRAME = 1152 / 44100;

/** A small deterministic generator, so a failing test fails the same way twice. */
function random(seed: number) {
	return () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}

/**
 * A fake MP3: an ID3 tag, then frames with real headers and noise inside.
 * The noise is salted with bytes that look like frame headers, which is what
 * real audio does to a parser.
 */
function fakeMp3(frames: number, tagBytes = 300, trailer = 0) {
	const next = random(frames * 7 + tagBytes);
	const parts: Uint8Array[] = [];
	const tag = new Uint8Array(tagBytes);
	tag.set([0x49, 0x44, 0x33, 4, 0, 0]);
	const body = tagBytes - 10;
	tag.set([(body >> 21) & 0x7f, (body >> 14) & 0x7f, (body >> 7) & 0x7f, body & 0x7f], 6);
	parts.push(tag);
	for (let n = 0; n < frames; n++) {
		const padded = next() < 0.5;
		const frame = new Uint8Array(417 + (padded ? 1 : 0));
		for (let i = 4; i < frame.length; i++) frame[i] = Math.floor(next() * 256);
		// False alarms: a believable header in the middle of the data.
		if (n % 3 === 0) frame.set([0xff, 0xfb, 0x90, 0x00], 40 + Math.floor(next() * 300));
		frame.set([0xff, 0xfb, padded ? 0x92 : 0x90, 0x00]);
		parts.push(frame);
	}
	if (trailer) {
		const end = new Uint8Array(trailer);
		end.set([0x54, 0x41, 0x47]); // an ID3v1 "TAG" block
		parts.push(end);
	}
	const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
	let at = 0;
	for (const part of parts) {
		bytes.set(part, at);
		at += part.length;
	}
	return { bytes, audioStart: tagBytes, audioEnd: bytes.length - trailer };
}

const reader = (bytes: Uint8Array) => async (start: number, length: number) => bytes.subarray(start, start + length);

describe('MP3 frames', () => {
	it('finds the first real frame, not a look-alike in the data', () => {
		const { bytes, audioStart } = fakeMp3(40);
		expect(findFrame(bytes, 0)).toBe(audioStart);
		// Starting inside a frame, the next real frame is found, wherever the fakes are.
		const second = takeFrames(bytes, audioStart, audioStart + 1).end;
		expect(findFrame(bytes, audioStart + 1)).toBe(second);
	});

	it('counts whole frames and their exact playing time', () => {
		const { bytes, audioStart, audioEnd } = fakeMp3(100, 300, 128);
		const run = takeFrames(bytes, 0);
		expect(run.start).toBe(audioStart);
		expect(run.end).toBe(audioEnd);
		expect(run.frames).toBe(100);
		expect(run.seconds).toBeCloseTo(100 * SECONDS_PER_FRAME, 9);
	});

	it('reports no audio in a buffer that has none', () => {
		expect(takeFrames(new Uint8Array(5000), 0)).toMatchObject({ start: -1, frames: 0, seconds: 0 });
	});
});

describe('readChunk', () => {
	it('cuts a file into pieces that join back into the same audio', async () => {
		const { bytes, audioStart, audioEnd } = fakeMp3(500, 1234, 128);
		const file = { size: bytes.length, audioStart };
		const chunkBytes = 20_000;
		const count = chunkCount(file, chunkBytes);
		expect(count).toBeGreaterThan(8);

		const joined: number[] = [];
		let seconds = 0;
		for (let index = 0; index < count; index++) {
			const chunk = await readChunk(reader(bytes), file, index, chunkBytes);
			// Every piece starts on a frame header and plays on its own.
			expect(chunk.bytes[0]).toBe(0xff);
			expect(takeFrames(chunk.bytes, 0).end).toBe(chunk.bytes.length);
			joined.push(...chunk.bytes);
			seconds += chunk.seconds;
		}
		expect(joined.length).toBe(audioEnd - audioStart);
		expect(Uint8Array.from(joined)).toEqual(bytes.subarray(audioStart, audioEnd));
		expect(seconds).toBeCloseTo(500 * SECONDS_PER_FRAME, 6);
	});

	it('gives the same piece every time it is asked', async () => {
		const { bytes, audioStart } = fakeMp3(200);
		const file = { size: bytes.length, audioStart };
		const first = await readChunk(reader(bytes), file, 2, 15_000);
		const again = await readChunk(reader(bytes), file, 2, 15_000);
		expect(again.bytes).toEqual(first.bytes);
		expect(again.seconds).toBe(first.seconds);
	});

	it('handles a file smaller than one piece, and pieces past the end', async () => {
		const { bytes, audioStart } = fakeMp3(10);
		const file = { size: bytes.length, audioStart };
		expect(chunkCount(file)).toBe(1);
		const only = await readChunk(reader(bytes), file, 0);
		expect(only.seconds).toBeCloseTo(10 * SECONDS_PER_FRAME, 9);
		expect((await readChunk(reader(bytes), file, 1)).bytes.length).toBe(0);
		expect((await readChunk(reader(bytes), file, -1)).bytes.length).toBe(0);
	});

	it('leaves the encoder’s information frame out of the first piece', async () => {
		const { bytes, audioStart, audioEnd } = fakeMp3(60);
		// Turn the first frame into an Info frame: the tag sits after the 32-byte side info.
		bytes.set([0x49, 0x6e, 0x66, 0x6f], audioStart + 4 + 32);
		const file = { size: bytes.length, audioStart };
		const first = await readChunk(reader(bytes), file, 0, 10_000);
		const firstFrame = takeFrames(bytes, audioStart, audioStart + 1).end;
		expect(first.bytes).toEqual(bytes.subarray(firstFrame, firstFrame + first.bytes.length));
		let seconds = 0;
		let total = 0;
		for (let index = 0; index < chunkCount(file, 10_000); index++) {
			const chunk = await readChunk(reader(bytes), file, index, 10_000);
			seconds += chunk.seconds;
			total += chunk.bytes.length;
		}
		expect(total).toBe(audioEnd - firstFrame);
		expect(seconds).toBeCloseTo(59 * SECONDS_PER_FRAME, 9);
	});

	it('returns nothing for a file with no audio in it', async () => {
		const bytes = new Uint8Array(4000);
		const chunk = await readChunk(reader(bytes), { size: bytes.length, audioStart: 0 }, 0);
		expect(chunk).toEqual({ bytes: new Uint8Array(0), seconds: 0 });
	});
});

describe('chunkBytesFor', () => {
	const file = (size: number) => ({ size, audioStart: 0 });
	it('aims for about 75 seconds of audio', () => {
		// 64 kbps is 8,000 bytes a second.
		expect(chunkBytesFor(file(8000 * 3600), 3600)).toBe(600_000);
	});
	it('never goes over a megabyte or under a quarter of one', () => {
		expect(chunkBytesFor(file(40_000 * 600), 600)).toBe(1024 * 1024); // 320 kbps
		expect(chunkBytesFor(file(2000 * 600), 600)).toBe(256 * 1024); // 16 kbps
	});
	it('falls back to a megabyte when the length is unknown', () => {
		expect(chunkBytesFor(file(5_000_000), null)).toBe(1024 * 1024);
	});
});
