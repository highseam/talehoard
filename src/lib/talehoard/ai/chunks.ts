/**
 * Cutting an MP3 into pieces a speech model will accept.
 *
 * An episode is far too big to send in one request, and a Worker should not
 * hold one in memory. So the file is read a megabyte at a time through a
 * range reader, and each piece is trimmed to whole MP3 frames: it starts on
 * a frame, ends on a frame, and the next piece begins exactly where it
 * stopped. Because a piece is whole frames, its playing time is known to the
 * sample, which is what keeps transcript timestamps honest across pieces.
 *
 * Any piece can be read on its own from its number, so each one can be a
 * separate request and nothing has to be remembered between them.
 */
import { findFrame, infoFrameLength, takeFrames, type RangeReader } from '../mp3';

/** The most a piece may weigh. About a minute of audio at 128 kbps. */
export const CHUNK_BYTES = 1024 * 1024;
const MIN_CHUNK_BYTES = 256 * 1024;
/** How much audio a piece should hold where the bitrate allows, in seconds. */
const CHUNK_SECONDS = 75;

/**
 * The piece size for a file: about 75 seconds of audio, and never more than a
 * megabyte. Speech is often encoded at low bitrates, where a megabyte would
 * be several minutes, which is slow to transcribe and close to the time
 * limits some services set per request.
 */
export function chunkBytesFor(file: AudioFile, duration: number | null): number {
	if (!duration || duration <= 0) return CHUNK_BYTES;
	const perSecond = Math.max(0, file.size - file.audioStart) / duration;
	return Math.round(Math.min(CHUNK_BYTES, Math.max(MIN_CHUNK_BYTES, perSecond * CHUNK_SECONDS)));
}

/** Extra bytes read past a boundary so the frame that straddles it is complete. */
const OVERLAP = 8 * 1024;

export interface AudioFile {
	/** Size of the file in bytes. */
	size: number;
	/** Offset of the first audio frame (the length of any tag before it). */
	audioStart: number;
}

export interface AudioChunk {
	/** Whole MP3 frames, playable on their own. Empty when the piece held no audio. */
	bytes: Uint8Array;
	/** Playing time of `bytes`. */
	seconds: number;
}

export function chunkCount(file: AudioFile, chunkBytes = CHUNK_BYTES): number {
	return Math.max(1, Math.ceil(Math.max(0, file.size - file.audioStart) / chunkBytes));
}

/**
 * Read piece number `index` (from 0). Pieces are cut at the first frame
 * boundary at or after each multiple of `chunkBytes`, so piece n ends where
 * piece n+1 starts.
 */
export async function readChunk(
	read: RangeReader,
	file: AudioFile,
	index: number,
	chunkBytes = CHUNK_BYTES
): Promise<AudioChunk> {
	const nominal = file.audioStart + index * chunkBytes;
	if (index < 0 || nominal >= file.size) return { bytes: new Uint8Array(0), seconds: 0 };
	const last = index >= chunkCount(file, chunkBytes) - 1;
	const buffer = await read(nominal, Math.min(chunkBytes + OVERLAP, file.size - nominal));
	// The first frame of a file is often the encoder's note about the whole
	// file, not sound. Players skip it, and so does the first piece.
	let from = 0;
	if (index === 0) {
		const first = findFrame(buffer, 0);
		if (first !== -1) from = first + infoFrameLength(buffer, first);
	}
	const run = takeFrames(buffer, from, last ? buffer.length : chunkBytes);
	if (run.start === -1 || run.frames === 0) return { bytes: new Uint8Array(0), seconds: 0 };
	return { bytes: buffer.subarray(run.start, run.end), seconds: run.seconds };
}
