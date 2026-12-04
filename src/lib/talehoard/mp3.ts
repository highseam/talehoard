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
	return { version, sampleRate, bitrateKbps, mono, samplesPerFrame: version === 3 ? 1152 : 576 };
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
