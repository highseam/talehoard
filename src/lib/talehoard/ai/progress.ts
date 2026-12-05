/**
 * Keeping a transcription that is under way.
 *
 * The page asks for an episode's audio a part at a time, and an hour of
 * audio is some fifty parts. Until "Save to draft" is pressed the transcript
 * exists only in that page, so a closed tab or a reload at part forty used
 * to cost all forty. The finished parts are now kept in the browser after
 * each one, and the page picks them up when it is opened again.
 *
 * This is a convenience on one device, not a record: it is dropped when the
 * transcript is saved or started again, when the audio file has changed, and
 * after a week.
 */
import type { TranscriptSegment } from '../transcript';

const PREFIX = 'talehoard:transcribing:';
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** The audio file the parts were cut from. A different file means different parts. */
export interface Cut {
	size: number;
	chunks: number;
}

export interface Progress extends Cut {
	/** The part to ask for next; equal to `chunks` when all are done. */
	nextPart: number;
	/** Seconds of audio in the parts done so far. */
	offset: number;
	lines: TranscriptSegment[];
	/** When this was kept, in milliseconds. */
	at: number;
}

/** Keep the parts done so far. Quietly does nothing where the browser refuses storage. */
export function keep(store: Store, id: string, progress: Progress): void {
	try {
		store.setItem(PREFIX + id, JSON.stringify(progress));
	} catch {
		// Private windows and full storage: the transcription carries on without a net.
	}
}

export function forget(store: Store, id: string): void {
	try {
		store.removeItem(PREFIX + id);
	} catch {
		// Nothing to forget.
	}
}

const isLine = (value: unknown): value is TranscriptSegment => {
	if (!value || typeof value !== 'object') return false;
	const line = value as Record<string, unknown>;
	return (
		typeof line.text === 'string' &&
		(line.start === null || (typeof line.start === 'number' && Number.isFinite(line.start))) &&
		(line.speaker === null || typeof line.speaker === 'string')
	);
};

/** What was kept for this episode, if it still fits the audio file and is not stale. */
export function recall(store: Store, id: string, cut: Cut, now = Date.now()): Progress | null {
	let kept: Partial<Progress> | null = null;
	try {
		kept = JSON.parse(store.getItem(PREFIX + id) ?? 'null');
	} catch {
		kept = null;
	}
	if (!kept || typeof kept !== 'object') return null;
	const { size, chunks, nextPart, offset, lines, at } = kept;
	const fits =
		size === cut.size &&
		chunks === cut.chunks &&
		Number.isInteger(nextPart) &&
		(nextPart as number) > 0 &&
		(nextPart as number) <= cut.chunks &&
		typeof offset === 'number' &&
		Number.isFinite(offset) &&
		offset >= 0 &&
		typeof at === 'number' &&
		now - at < WEEK_MS &&
		Array.isArray(lines) &&
		lines.every(isLine);
	if (!fits) {
		forget(store, id);
		return null;
	}
	return kept as Progress;
}
