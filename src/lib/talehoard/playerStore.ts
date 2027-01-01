/**
 * What the player remembers between visits: where each episode was left and
 * the playback speed. Kept apart from the player state so it can be tested
 * without a browser. Storage can be missing, full or blocked (private mode),
 * so every access is guarded and failure just means nothing is remembered.
 */

const POSITIONS_KEY = 'talehoard:positions';
const REACHED_KEY = 'talehoard:reached';
const KEEP_GOING_KEY = 'talehoard:keep-going';
const RATE_KEY = 'talehoard:rate';
/** Most recently played episodes to keep a position for. */
const MAX_POSITIONS = 40;
/** Do not resume inside the first few seconds, or once the episode is all but over. */
const MIN_RESUME = 5;
const END_MARGIN = 15;

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function storage(): StorageLike | null {
	try {
		return typeof localStorage === 'undefined' ? null : localStorage;
	} catch {
		return null;
	}
}

function readPositions(store: StorageLike | null, name = POSITIONS_KEY): Array<[string, number]> {
	try {
		const parsed = JSON.parse(store?.getItem(name) ?? '[]');
		if (!Array.isArray(parsed)) return [];
		return parsed.filter(
			(entry): entry is [string, number] =>
				Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1] === 'number' && entry[1] >= 0
		);
	} catch {
		return [];
	}
}

/** Record where an episode was left. Newest first; old entries fall off the end. */
export function savePosition(slug: string, seconds: number, store: StorageLike | null = storage()): void {
	if (!store) return;
	const rest = readPositions(store).filter(([key]) => key !== slug);
	try {
		store.setItem(POSITIONS_KEY, JSON.stringify([[slug, Math.floor(seconds)], ...rest].slice(0, MAX_POSITIONS)));
	} catch {
		// Storage full or blocked: nothing to do.
	}
}

/**
 * The furthest point of an episode that has been heard. Kept after it is
 * finished, so pictures a listener has already seen stay seen.
 */
export function saveReached(slug: string, seconds: number, store: StorageLike | null = storage()): void {
	if (!store || seconds <= reachedPosition(slug, store)) return;
	const rest = readPositions(store, REACHED_KEY).filter(([key]) => key !== slug);
	try {
		store.setItem(REACHED_KEY, JSON.stringify([[slug, Math.floor(seconds)], ...rest].slice(0, MAX_POSITIONS)));
	} catch {
		// As above.
	}
}

export function reachedPosition(slug: string, store: StorageLike | null = storage()): number {
	return readPositions(store, REACHED_KEY).find(([key]) => key === slug)?.[1] ?? 0;
}

export function clearPosition(slug: string, store: StorageLike | null = storage()): void {
	if (!store) return;
	try {
		store.setItem(POSITIONS_KEY, JSON.stringify(readPositions(store).filter(([key]) => key !== slug)));
	} catch {
		// As above.
	}
}

/** Where to resume an episode, or null to start from the beginning. */
export function resumePosition(
	slug: string,
	duration: number | null,
	store: StorageLike | null = storage()
): number | null {
	const saved = readPositions(store).find(([key]) => key === slug)?.[1];
	if (saved === undefined || saved < MIN_RESUME) return null;
	if (duration && saved > duration - END_MARGIN) return null;
	return saved;
}

/** Whether to go on to the next episode when one ends. On until the listener says otherwise. */
export function saveKeepGoing(on: boolean, store: StorageLike | null = storage()): void {
	try {
		store?.setItem(KEEP_GOING_KEY, on ? '1' : '0');
	} catch {
		// As above.
	}
}

export function savedKeepGoing(store: StorageLike | null = storage()): boolean {
	try {
		return store?.getItem(KEEP_GOING_KEY) !== '0';
	} catch {
		return true;
	}
}

export function saveRate(rate: number, store: StorageLike | null = storage()): void {
	try {
		store?.setItem(RATE_KEY, String(rate));
	} catch {
		// As above.
	}
}

export function savedRate(allowed: number[], store: StorageLike | null = storage()): number | null {
	try {
		const rate = Number(store?.getItem(RATE_KEY));
		return allowed.includes(rate) ? rate : null;
	} catch {
		return null;
	}
}
