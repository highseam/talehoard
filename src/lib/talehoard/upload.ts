/**
 * Large audio uploads, the parts both sides agree on.
 *
 * A file goes to R2 in pieces (a multipart upload): the browser cuts it up,
 * the Worker passes each piece on, and R2 joins them. No request carries
 * more than one piece, so the size of an episode is not limited by the
 * Worker's memory or by Cloudflare's cap on request bodies.
 *
 * R2's rules, which the numbers here follow: every piece but the last must
 * be the same size and at least 5 MiB, and there can be at most 10,000.
 */

/** Size of each piece. Well under the 100 MB request cap; three go up at once. */
export const PART_BYTES = 8 * 1024 * 1024;
/** The biggest file accepted. About a day of audio at 192 kbps. */
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024;
const MAX_PARTS = 10_000;

const TYPES: Record<string, string> = {
	mp3: 'audio/mpeg',
	m4a: 'audio/mp4',
	m4b: 'audio/mp4',
	aac: 'audio/aac',
	wav: 'audio/wav',
	flac: 'audio/flac',
	ogg: 'audio/ogg',
	oga: 'audio/ogg',
	opus: 'audio/ogg'
};

/**
 * The audio type of a file, or null when it is not audio. The browser's own
 * answer is used when it has one; some systems report nothing for files
 * they do not know, so the extension is the fallback.
 */
export function audioType(name: string, reported: string | null | undefined): string | null {
	const type = reported?.trim().toLowerCase() ?? '';
	if (type.startsWith('audio/')) return type;
	if (type && type !== 'application/octet-stream') return null;
	const extension = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase();
	return (extension && TYPES[extension]) || null;
}

/** A file name that is safe inside a storage key and a URL. Same rule highseam uses. */
export function safeName(name: string): string {
	return name.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(-120) || 'file';
}

/** What a storage key made by `start` looks like: a random id, then the safe name. */
export const UPLOAD_KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[A-Za-z0-9._-]{1,120}$/;

export function partCount(size: number, partBytes = PART_BYTES): number {
	return Math.max(1, Math.ceil(size / partBytes));
}

/** The bytes of piece `number` (counted from 1, as R2 does). */
export function partRange(number: number, size: number, partBytes = PART_BYTES): { start: number; end: number } {
	const start = (number - 1) * partBytes;
	return { start, end: Math.min(size, start + partBytes) };
}

/** Why a file cannot be uploaded, in words for the person uploading, or null when it can. */
export function uploadProblem(file: { name: string; type?: string | null; size: number }): string | null {
	if (!Number.isInteger(file.size) || file.size <= 0) return 'That file is empty.';
	if (!audioType(file.name, file.type)) return 'That does not look like an audio file. MP3 and M4A are the usual ones.';
	if (file.size > MAX_UPLOAD_BYTES || partCount(file.size) > MAX_PARTS) {
		return `That file is ${readableBytes(file.size)}. The most this can take is ${readableBytes(MAX_UPLOAD_BYTES)}.`;
	}
	return null;
}

/** 1536 → "1.5 KB". Decimal units, the way file managers show sizes. */
export function readableBytes(bytes: number): string {
	if (!Number.isFinite(bytes) || bytes < 0) return '';
	const units = ['bytes', 'KB', 'MB', 'GB', 'TB'];
	let value = bytes;
	let unit = 0;
	while (value >= 1000 && unit < units.length - 1) {
		value /= 1000;
		unit++;
	}
	return unit === 0 ? `${value} bytes` : `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

/** A title to start an episode with, from its file name: "ep-12_the_crowd.mp3" → "Ep 12 the crowd". */
export function titleFromFilename(name: string): string {
	const words = name
		.replace(/\.[a-z0-9]+$/i, '')
		.replace(/[_\-.]+/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
	return words ? words[0].toUpperCase() + words.slice(1) : 'Untitled episode';
}
