/**
 * The glue between the audio route and the download counts: gathers what a
 * request event knows, applies the rules in stats.ts and writes to D1.
 *
 * Everything here runs after the response has been handed back (see `defer`),
 * and nothing here may throw into a request: a listener must never lose
 * audio because counting failed.
 */
import type { RequestEvent } from '@sveltejs/kit';
import { rangeReader } from './audio';
import { id3v2Size } from './mp3';
import { classifyRequest, isBot, isSameSite, listenerId, minuteBytes, utcDay, WEBSITE } from './stats';
import { daySalt, recordFiltered, recordHit } from './statsStore';

interface AudioMeta {
	/** Id of the audio document: what downloads are filed under. */
	id: string;
	threshold: number;
}

// Per isolate. Audio files never change in place, so an entry stays right.
const metaCache = new Map<string, AudioMeta>();
const META_CACHE_LIMIT = 500;

async function audioMeta(event: RequestEvent, key: string): Promise<AudioMeta | null> {
	const cached = metaCache.get(key);
	if (cached) return cached;

	const cms = event.locals.cms;
	const found = await cms.find({ user: null }, 'audio', { where: { url: { equals: `/media/${key}` } }, limit: 1 }, { depth: 0 });
	const doc = found.docs[0];
	if (!doc) return null;

	const size = Number(doc.filesize) || 0;
	const duration = typeof doc.duration === 'number' && doc.duration > 0 ? doc.duration : null;
	let audioStart = typeof doc.audioStart === 'number' ? doc.audioStart : null;
	if (audioStart === null && size > 0) {
		// Older files were probed for duration only. Ten bytes say how long the tag is.
		const head = await rangeReader({ key, bucket: event.platform?.env?.BUCKET, storage: cms.storage })(0, 10);
		audioStart = id3v2Size(head);
		await cms.update({ user: null }, 'audio', String(doc.id), { audioStart }, { overrideAccess: true });
	}

	const meta = { id: String(doc.id), threshold: minuteBytes({ size, duration, audioStart }) };
	// Until the duration has been read the threshold is the whole file; do not pin that.
	if (duration !== null) {
		if (metaCache.size >= META_CACHE_LIMIT) metaCache.clear();
		metaCache.set(key, meta);
	}
	return meta;
}

function clientAddress(event: RequestEvent): string {
	try {
		return event.getClientAddress();
	} catch {
		return '0.0.0.0';
	}
}

function country(event: RequestEvent): string {
	const code: unknown = event.platform?.cf?.country;
	// Cloudflare reports XX for "unknown" and T1 for Tor; neither is a country.
	return typeof code === 'string' && /^[A-Z]{2}$/.test(code) && code !== 'XX' ? code : '';
}

/** Run a task after the response is on its way, and keep its errors out of the request. */
export function defer(event: RequestEvent, task: () => Promise<unknown>): void {
	const work = task().catch((err) => console.warn('[talehoard] stats', err));
	const context = event.platform?.ctx ?? event.platform?.context;
	if (context && typeof context.waitUntil === 'function') context.waitUntil(work);
}

/** Count a served audio request towards a download, if it qualifies. */
export function trackAudioRequest(event: RequestEvent, key: string, response: Response): void {
	const db = event.platform?.env?.DB;
	if (!db) return;
	const userAgent = event.request.headers.get('user-agent');
	const verdict = classifyRequest({
		method: event.request.method,
		status: response.status,
		bytes: Number(response.headers.get('content-length')) || 0,
		userAgent,
		asn: event.platform?.cf?.asn,
		sameSite: isSameSite(event.request.headers, event.url.origin),
		staff: Boolean(event.locals.user || event.locals.preview)
	});
	if (verdict.kind === 'ignore') return;

	const bytes = Number(response.headers.get('content-length')) || 0;
	const day = utcDay(Date.now());
	const address = clientAddress(event);
	const place = country(event);
	defer(event, async () => {
		if (verdict.kind === 'filtered') return recordFiltered(db, day, verdict.reason);
		const meta = await audioMeta(event, key);
		if (!meta) return;
		const listener = await listenerId(await daySalt(db, day), address, userAgent ?? '');
		await recordHit(db, { day, audio: meta.id, listener, bytes, threshold: meta.threshold, app: verdict.app, country: place });
	});
}

/**
 * Count a play that this site's own player reports once someone has heard a
 * minute. Only accepted from this site's pages, and never from the admin.
 */
export function trackListen(event: RequestEvent, key: string): void {
	const db = event.platform?.env?.DB;
	if (!db || event.locals.user || event.locals.preview) return;
	if (!isSameSite(event.request.headers, event.url.origin)) return;
	const userAgent = event.request.headers.get('user-agent')?.trim() ?? '';
	if (!userAgent || isBot(userAgent)) return;

	const day = utcDay(Date.now());
	const address = clientAddress(event);
	const place = country(event);
	defer(event, async () => {
		const meta = await audioMeta(event, key);
		if (!meta) return;
		const listener = await listenerId(await daySalt(db, day), address, userAgent);
		await recordHit(db, {
			day,
			audio: meta.id,
			listener,
			bytes: meta.threshold,
			threshold: meta.threshold,
			app: WEBSITE,
			country: place
		});
	});
}
