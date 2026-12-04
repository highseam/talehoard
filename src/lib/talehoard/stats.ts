/**
 * Download counting rules, kept free of storage and of SvelteKit so they can
 * be tested on their own.
 *
 * The rules follow the public IAB Tech Lab Podcast Measurement Technical
 * Guidelines in spirit: a download needs a minute of audio, one listener
 * (IP address plus user agent) counts once per episode per day, and bots,
 * two-byte probes and data-centre traffic are left out. Nothing here is
 * certified, and the app and bot lists are short and heuristic. The admin
 * says so wherever these numbers are shown.
 */

export type FilterReason = 'bot' | 'probe' | 'no-agent' | 'datacentre';

export type Verdict =
	| { kind: 'ignore' }
	| { kind: 'filtered'; reason: FilterReason }
	| { kind: 'hit'; app: string };

/** The label used for plays confirmed by this site's own player. */
export const WEBSITE = 'This website';

/**
 * Things that fetch audio without a person listening: crawlers, directory
 * ingestion, monitoring, and command-line and library clients.
 */
const BOT =
	/bot\b|bot\/|crawler|spider|slurp|facebookexternalhit|bingpreview|headlesschrome|lighthouse|pingdom|uptimerobot|statuscake|curl\/|wget\/|python-requests|python-urllib|aiohttp|go-http-client|node-fetch|axios\/|undici|libwww-perl|^java\/|scrapy|postmanruntime|insomnia|^iTMS|^Spotify\/1\.0(\s|$)|podcastindex|podchaser|feedly|feedbin|newsblur|podcast sync|feed parser/i;

/** Podcast apps and devices, most specific first. The first match names the app. */
const APPS: [RegExp, string][] = [
	[/^(Podcasts|Balados)\//i, 'Apple Podcasts'],
	[/^Spotify\//i, 'Spotify'],
	[/^Overcast\//i, 'Overcast'],
	[/Pocket ?Casts/i, 'Pocket Casts'],
	[/^Castro\b/i, 'Castro'],
	[/AntennaPod/i, 'AntennaPod'],
	[/PodcastAddict/i, 'Podcast Addict'],
	[/CastBox/i, 'Castbox'],
	[/Podbean/i, 'Podbean'],
	[/Player ?FM/i, 'Player FM'],
	[/Podcast ?Republic/i, 'Podcast Republic'],
	[/Podcast ?Guru/i, 'Podcast Guru'],
	[/Downcast/i, 'Downcast'],
	[/Podverse/i, 'Podverse'],
	[/Fountain/i, 'Fountain'],
	[/Snipd/i, 'Snipd'],
	[/gPodder/i, 'gPodder'],
	[/iHeartRadio/i, 'iHeartRadio'],
	[/TuneIn/i, 'TuneIn'],
	[/Amazon ?Music/i, 'Amazon Music'],
	[/Audible/i, 'Audible'],
	[/Deezer/i, 'Deezer'],
	[/Alexa|^Echo\//i, 'Alexa'],
	[/GoogleChirp|CrKey/i, 'Google speakers and Chromecast'],
	[/Sonos/i, 'Sonos'],
	[/^VLC\//i, 'VLC'],
	// Apple's media stack: Apple Podcasts streaming, and other apps on Apple devices.
	[/^AppleCoreMedia/i, 'Apple devices (streaming)'],
	[/Mozilla\/.*(Chrome|Safari|Firefox|Edg)/i, 'Web browser']
];

export function isBot(userAgent: string): boolean {
	return BOT.test(userAgent);
}

/** A readable app name for a user agent. Unknown agents are grouped. */
export function appName(userAgent: string): string {
	for (const [pattern, name] of APPS) if (pattern.test(userAgent)) return name;
	return 'Other apps';
}

/**
 * Hosting and cloud networks, by AS number. A person rarely listens from
 * one. Kept short on purpose: networks that carry real listeners (Cloudflare
 * and Akamai, which run iCloud Private Relay) are not on it.
 */
const DATACENTRE_ASNS = new Set([
	16509, 14618, // Amazon Web Services
	396982, // Google Cloud
	8075, // Microsoft Azure
	14061, // DigitalOcean
	16276, // OVH
	24940, // Hetzner
	63949, // Linode
	31898, // Oracle Cloud
	20473 // Vultr
]);

export interface RequestFacts {
	method: string;
	/** Status of the response that was sent. */
	status: number;
	/** Bytes the response covers (its Content-Length). */
	bytes: number;
	userAgent: string | null;
	/** AS number of the client network, when the platform reports one. */
	asn?: number | null;
	/** The request came from this site's own pages, whose player reports plays itself. */
	sameSite?: boolean;
	/** Someone logged in to the admin. Their own plays are not audience. */
	staff?: boolean;
}

/** Decide what one audio request is worth, before any de-duplication. */
export function classifyRequest(facts: RequestFacts): Verdict {
	if (facts.method !== 'GET') return { kind: 'ignore' };
	if (facts.status !== 200 && facts.status !== 206) return { kind: 'ignore' };
	if (facts.staff || facts.sameSite) return { kind: 'ignore' };
	const userAgent = facts.userAgent?.trim() ?? '';
	if (!userAgent) return { kind: 'filtered', reason: 'no-agent' };
	if (isBot(userAgent)) return { kind: 'filtered', reason: 'bot' };
	// Apple's players ask for bytes 0-1 to test the server before they stream.
	if (facts.bytes <= 2) return { kind: 'filtered', reason: 'probe' };
	if (facts.asn && DATACENTRE_ASNS.has(facts.asn)) return { kind: 'filtered', reason: 'datacentre' };
	return { kind: 'hit', app: appName(userAgent) };
}

/**
 * How many bytes of a file amount to one minute of audio: everything before
 * the first audio frame, plus a minute at the file's average bitrate. Files
 * of a minute or less, and files of unknown length, need the whole file.
 */
export function minuteBytes(file: { size: number; duration: number | null; audioStart?: number | null }): number {
	const { size, duration } = file;
	if (!duration || duration <= 60) return size;
	const lead = Math.min(Math.max(0, file.audioStart ?? 0), size);
	return Math.min(size, lead + Math.ceil(((size - lead) * 60) / duration));
}

/**
 * The part of an address that identifies a listener. IPv4 in full; IPv6 cut
 * to its 64-bit prefix, because devices change the rest often.
 */
export function listenerAddress(ip: string): string {
	const address = ip.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/%.*$/, '');
	const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(address);
	if (mapped) return mapped[1];
	if (!address.includes(':')) return address;
	const [head, tail = ''] = address.split('::');
	const left = head ? head.split(':') : [];
	const right = tail ? tail.split(':') : [];
	const groups = address.includes('::')
		? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right]
		: left;
	return (
		groups
			.slice(0, 4)
			.map((group) => group.replace(/^0+(?=.)/, ''))
			.join(':') + '::/64'
	);
}

/**
 * An anonymous id for one listener on one day. The salt changes daily and is
 * thrown away after two days, so the id cannot be traced back to an address
 * or followed from one day to the next.
 */
export async function listenerId(salt: string, ip: string, userAgent: string): Promise<string> {
	const bytes = new TextEncoder().encode(`${salt}\n${listenerAddress(ip)}\n${userAgent.trim()}`);
	const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
	return Array.from(digest.subarray(0, 16), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** The UTC calendar day of a moment, as YYYY-MM-DD. Days are the counting window. */
export function utcDay(at: Date | number): string {
	return new Date(at).toISOString().slice(0, 10);
}

/** The day `offset` days from `day` (negative for the past). */
export function shiftDay(day: string, offset: number): string {
	return utcDay(Date.parse(`${day}T00:00:00Z`) + offset * 86_400_000);
}

/** `count` consecutive days ending on `last`, oldest first. */
export function dayRange(last: string, count: number): string[] {
	return Array.from({ length: count }, (_, index) => shiftDay(last, index - count + 1));
}

/** Whether a request came from this site's own pages. */
export function isSameSite(headers: Headers, origin: string): boolean {
	const fetchSite = headers.get('sec-fetch-site');
	if (fetchSite) return fetchSite === 'same-origin';
	const from = headers.get('origin') ?? headers.get('referer');
	if (!from) return false;
	try {
		return new URL(from).origin === origin;
	} catch {
		return false;
	}
}
