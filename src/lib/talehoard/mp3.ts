/**
 * MP3 duration from the first few kilobytes of a file.
 *
 * A Worker cannot run ffprobe and should not buffer a whole episode, so this
 * reads only what it needs: the ID3v2 tag size, then the first audio frame.
 * Encoders that write VBR (ffmpeg, LAME) put a Xing/Info header in that frame
 * with the exact frame count. Without one the file is treated as constant
 * bitrate and the duration is estimated from its size.
 */

export interface Mp3Info {
	durationSeconds: number;
	sampleRate: number;
	/** Bitrate of the first frame. For VBR files this is not the average. */
	bitrateKbps: number;
	/** 1 for mono, 2 for stereo of any kind. */
	channels: 1 | 2;
	/** Offset of the first audio frame: the size of the tag and any padding before it. */
	audioStart: number;
	/** 'xing' and 'vbri' are exact; 'cbr-estimate' is size divided by bitrate. */
	method: 'xing' | 'vbri' | 'cbr-estimate';
}

/** Read `length` bytes starting at `start`. May return fewer at end of file. */
export type RangeReader = (start: number, length: number) => Promise<Uint8Array>;

const BITRATES_V1_L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const BITRATES_V2_L3 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const SAMPLE_RATES: Record<number, number[]> = {
	3: [44100, 48000, 32000], // MPEG 1
	2: [22050, 24000, 16000], // MPEG 2
	0: [11025, 12000, 8000] // MPEG 2.5
};

/** Total size of a leading ID3v2 tag (header included), or 0 when there is none. */
export function id3v2Size(head: Uint8Array): number {
	if (head.length < 10) return 0;
	if (head[0] !== 0x49 || head[1] !== 0x44 || head[2] !== 0x33) return 0; // "ID3"
	const size =
		((head[6] & 0x7f) << 21) | ((head[7] & 0x7f) << 14) | ((head[8] & 0x7f) << 7) | (head[9] & 0x7f);
	const hasFooter = (head[5] & 0x10) !== 0;
	return 10 + size + (hasFooter ? 10 : 0);
}

interface FrameHeader {
	version: number;
	sampleRate: number;
	bitrateKbps: number;
	mono: boolean;
	samplesPerFrame: number;
	/** Size of the whole frame in bytes, header included. */
	length: number;
}

function parseFrameHeader(b: Uint8Array, i: number): FrameHeader | null {
	if (i + 4 > b.length) return null;
	if (b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) return null;
	const version = (b[i + 1] >> 3) & 0x03; // 3 = MPEG1, 2 = MPEG2, 0 = MPEG2.5
	const layer = (b[i + 1] >> 1) & 0x03; // 1 = Layer III
	if (version === 1 || layer !== 1) return null;
	const bitrateIndex = (b[i + 2] >> 4) & 0x0f;
	const sampleRateIndex = (b[i + 2] >> 2) & 0x03;
	if (bitrateIndex === 0 || bitrateIndex === 15 || sampleRateIndex === 3) return null;
	const sampleRate = SAMPLE_RATES[version][sampleRateIndex];
	const bitrateKbps = (version === 3 ? BITRATES_V1_L3 : BITRATES_V2_L3)[bitrateIndex];
	const mono = ((b[i + 3] >> 6) & 0x03) === 3;
	const padding = (b[i + 2] >> 1) & 0x01;
	const samplesPerFrame = version === 3 ? 1152 : 576;
	const length = Math.floor(((samplesPerFrame / 8) * bitrateKbps * 1000) / sampleRate) + padding;
	return { version, sampleRate, bitrateKbps, mono, samplesPerFrame, length };
}

/** How many frames in a row must line up before a position counts as a frame start. */
const SYNC_FRAMES = 3;

/**
 * The first position at or after `from` where audio frames really begin.
 * Audio data can contain bytes that look like a frame header, so a position
 * only counts when the frames that follow it line up too. Returns -1 when
 * there is none in the buffer.
 */
export function findFrame(b: Uint8Array, from = 0): number {
	for (let i = Math.max(0, from); i + 4 <= b.length; i++) {
		const first = parseFrameHeader(b, i);
		if (!first) continue;
		let at = i + first.length;
		let ok = true;
		for (let n = 1; n < SYNC_FRAMES; n++) {
			if (at + 4 > b.length) break; // ran off the buffer: nothing left to contradict it
			const next = parseFrameHeader(b, at);
			if (!next || next.sampleRate !== first.sampleRate || next.version !== first.version) {
				ok = false;
				break;
			}
			at += next.length;
		}
		if (ok) return i;
	}
	return -1;
}

export interface FrameRun {
	/** Offset of the first frame in the buffer, or -1 when there is no audio. */
	start: number;
	/** Offset just past the last whole frame that was taken. */
	end: number;
	frames: number;
	/** Playing time of those frames. */
	seconds: number;
}

/**
 * Take whole frames from a buffer, starting at the first real frame at or
 * after `from` and stopping at the first frame boundary at or after `until`
 * (or at the last whole frame in the buffer). A cut made this way plays on
 * its own, and its length in seconds is exact.
 */
export function takeFrames(b: Uint8Array, from = 0, until = b.length): FrameRun {
	const start = findFrame(b, from);
	if (start === -1) return { start: -1, end: -1, frames: 0, seconds: 0 };
	let at = start;
	let frames = 0;
	let seconds = 0;
	while (at < until) {
		const frame = parseFrameHeader(b, at);
		if (!frame) {
			// Not a frame: a tag at the end of the file, or damage. Look for the next real one.
			const next = findFrame(b, at + 1);
			if (next === -1 || next >= until) break;
			at = next;
			continue;
		}
		if (at + frame.length > b.length) break; // cut off by the end of the buffer
		at += frame.length;
		frames++;
		seconds += frame.samplesPerFrame / frame.sampleRate;
	}
	return { start, end: at, frames, seconds };
}

function readUint32(b: Uint8Array, i: number): number {
	return ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
}

function tagAt(b: Uint8Array, i: number, tag: string): boolean {
	if (i + tag.length > b.length) return false;
	for (let k = 0; k < tag.length; k++) if (b[i + k] !== tag.charCodeAt(k)) return false;
	return true;
}

/**
 * Length of the frame at `i` when it is an encoder's information frame (a
 * Xing, Info or VBRI header) rather than sound, otherwise 0. That frame
 * describes the whole file, frame count included, so it does not belong at
 * the front of a piece cut from the file.
 */
export function infoFrameLength(b: Uint8Array, i: number): number {
	const frame = parseFrameHeader(b, i);
	if (!frame) return 0;
	const sideInfo = frame.version === 3 ? (frame.mono ? 17 : 32) : frame.mono ? 9 : 17;
	const at = i + 4 + sideInfo;
	return tagAt(b, at, 'Xing') || tagAt(b, at, 'Info') || tagAt(b, i + 4 + 32, 'VBRI') ? frame.length : 0;
}

/**
 * Parse the audio that starts at `audioStart` within the file. `chunk` holds
 * bytes from `audioStart` onward (a few kilobytes is enough).
 */
export function parseMp3Chunk(chunk: Uint8Array, audioStart: number, totalBytes: number): Mp3Info | null {
	// The first frame normally starts at byte 0 of the chunk; allow some padding.
	const limit = Math.min(chunk.length - 4, 4096);
	for (let i = 0; i <= limit; i++) {
		const frame = parseFrameHeader(chunk, i);
		if (!frame) continue;

		const sideInfo = frame.version === 3 ? (frame.mono ? 17 : 32) : frame.mono ? 9 : 17;
		const xingAt = i + 4 + sideInfo;
		if (tagAt(chunk, xingAt, 'Xing') || tagAt(chunk, xingAt, 'Info')) {
			const flags = readUint32(chunk, xingAt + 4);
			if (flags & 0x01) {
				const frames = readUint32(chunk, xingAt + 8);
				if (frames > 0) {
					return {
						durationSeconds: (frames * frame.samplesPerFrame) / frame.sampleRate,
						sampleRate: frame.sampleRate,
						channels: frame.mono ? 1 : 2,
						bitrateKbps: frame.bitrateKbps,
						audioStart: audioStart + i,
						method: 'xing'
					};
				}
			}
		}

		const vbriAt = i + 4 + 32;
		if (tagAt(chunk, vbriAt, 'VBRI')) {
			const frames = readUint32(chunk, vbriAt + 14);
			if (frames > 0) {
				return {
					durationSeconds: (frames * frame.samplesPerFrame) / frame.sampleRate,
					sampleRate: frame.sampleRate,
					channels: frame.mono ? 1 : 2,
					bitrateKbps: frame.bitrateKbps,
					audioStart: audioStart + i,
					method: 'vbri'
				};
			}
		}

		const audioBytes = Math.max(0, totalBytes - audioStart - i);
		return {
			durationSeconds: (audioBytes * 8) / (frame.bitrateKbps * 1000),
			sampleRate: frame.sampleRate,
			channels: frame.mono ? 1 : 2,
			bitrateKbps: frame.bitrateKbps,
			audioStart: audioStart + i,
			method: 'cbr-estimate'
		};
	}
	return null;
}

/** Probe a file through a range reader. Two small reads, never the whole file. */
export async function probeMp3(read: RangeReader, totalBytes: number): Promise<Mp3Info | null> {
	const head = await read(0, 10);
	const audioStart = id3v2Size(head);
	if (audioStart >= totalBytes) return null;
	const chunk = await read(audioStart, 8192);
	return parseMp3Chunk(chunk, audioStart, totalBytes);
}
