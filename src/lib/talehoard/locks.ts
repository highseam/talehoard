/**
 * Files belonging to episodes that are not out.
 *
 * Hiding an episode's page does not hide its audio: that is a file with an
 * address of its own. This works out which files are only wanted by episodes
 * still to come, so the routes that serve files can refuse them until then.
 *
 * It costs two small queries every half minute, however many files are asked
 * for, and nothing at all to look up while a show has nothing waiting.
 */
import type { CMS } from 'highseam/core/cms.js';
import type { Doc } from 'highseam/core/types.js';
import { docsById, unreleased } from './load';

const REMEMBER_MS = 30_000;

interface Held {
	readAt: number;
	/** Storage key to the moment it opens. Infinity for a draft, which has no such moment. */
	opens: Map<string, number>;
	episodes: Set<string>;
	/** Keys already checked for use by something public. */
	shared: Map<string, boolean>;
}

// Per isolate. Only finished answers are kept: a promise cannot be shared between two requests on Workers.
let held: Held | null = null;
/** File id to storage key. A file's key never changes. */
const keys = new Map<string, string>();

export function forgetLocks(): void {
	held = null;
}

const idOf = (value: unknown): string | null =>
	typeof value === 'string' && value ? value : value && typeof value === 'object' && 'id' in value ? String((value as Doc).id) : null;

/** Every picture in a piece of show notes, however deep. */
function pictures(node: unknown, found: string[] = []): string[] {
	if (Array.isArray(node)) for (const part of node) pictures(part, found);
	else if (node && typeof node === 'object') {
		const at = node as Record<string, unknown>;
		if (at.type === 'upload') found.push(idOf(at.value) ?? '');
		if (at.type === 'gallery' && Array.isArray(at.items)) found.push(...at.items.map((item) => idOf(item) ?? ''));
		for (const value of Object.values(at)) if (value && typeof value === 'object') pictures(value, found);
	}
	return found;
}

/** The files an episode uses, by collection. */
export function filesOf(doc: Doc): { audio: string[]; media: string[] } {
	const real = (ids: (string | null)[]) => ids.filter((id): id is string => Boolean(id));
	const rows = Array.isArray(doc.chapters) ? (doc.chapters as Doc[]) : [];
	return { audio: real([idOf(doc.audio)]), media: real([idOf(doc.cover), ...rows.map((row) => idOf(row?.image)), ...pictures(doc.notes)]) };
}

async function read(cms: CMS, zone: string, now: number): Promise<Held> {
	const waiting = await unreleased(cms, zone, now);
	const wanted = { audio: new Map<string, number>(), media: new Map<string, number>() };
	for (const { doc, opens } of waiting) {
		const files = filesOf(doc);
		for (const kind of ['audio', 'media'] as const)
			// Two episodes with the same file: it opens with the first of them.
			for (const id of files[kind]) wanted[kind].set(id, Math.min(opens, wanted[kind].get(id) ?? Infinity));
	}
	const opens = new Map<string, number>();
	for (const kind of ['audio', 'media'] as const) {
		const unknown = [...wanted[kind].keys()].filter((id) => !keys.has(id));
		for (const file of await docsById(cms, kind, unknown, 0)) {
			const url = typeof file.url === 'string' ? file.url : '';
			if (url.startsWith('/media/')) keys.set(String(file.id), url.slice('/media/'.length));
		}
		for (const [id, at] of wanted[kind]) {
			const key = keys.get(id);
			if (key) opens.set(key, at);
		}
	}
	return { readAt: now, opens, episodes: new Set(waiting.map(({ doc }) => String(doc.id))), shared: new Map() };
}

/** Whether a stored file is being kept back. `key` is what follows /media/ or /audio/ in its address. */
export async function isLocked(cms: CMS, zone: string, key: string, now = Date.now()): Promise<boolean> {
	try {
		if (!held || now - held.readAt > REMEMBER_MS || now < held.readAt) held = await read(cms, zone, now);
	} catch (err) {
		// Carry on with the last answer. With none, serve: a database hiccup must not stop
		// episodes that are out from playing, and a locked file's address is not published anywhere.
		console.warn('[talehoard] could not read what is waiting to come out', err);
		if (!held) return false;
	}
	const known = held;
	const opens = known.opens.get(key);
	if (opens === undefined || opens <= now) return false;

	// The same picture may be on something public as well: the show's artwork, a page, an earlier episode.
	let shared = known.shared.get(key);
	if (shared === undefined) {
		const id = [...keys].find(([, value]) => value === key)?.[0];
		const uses = id ? (await Promise.all(['audio', 'media'].map((kind) => cms.findUsage(kind, id)))).flat() : [];
		shared = uses.some((use) => use.collection !== 'episodes' || !known.episodes.has(use.id));
		known.shared.set(key, shared);
	}
	return !shared;
}

/** What to answer for a locked file. The same as for one that does not exist, and never remembered. */
export function notYet(): Response {
	return new Response('Not found', { status: 404, headers: { 'cache-control': 'private, no-store' } });
}

/**
 * Keep a response out of shared caches. Cloudflare's copy of a public file is
 * handed out before any of this site's code runs, so a locked picture seen
 * once in a preview would otherwise be open to anyone from then on.
 */
export function privately(response: Response): Response {
	const headers = new Headers(response.headers);
	headers.set('cache-control', 'private, no-store');
	return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
