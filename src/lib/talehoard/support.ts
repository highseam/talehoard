/**
 * "Support the show" links. Talehoard does not take money or run
 * memberships: it points listeners at wherever the show already does that
 * (Patreon, Ko-fi, Open Collective, a Ghost site, anything with a web
 * address) and lists the same links in the feed, where apps that understand
 * the Podcasting 2.0 funding tag turn them into a button.
 */

export interface SupportLink {
	url: string;
	label: string;
}

/** The feed's funding tag asks for 128 characters at most; apps cut the rest. */
export const SUPPORT_LABEL_MAX = 128;

const DEFAULT_LABEL = 'Support the show';

/** Places a show commonly sends supporters, by the host in the link. */
const PLATFORMS: [RegExp, string][] = [
	[/(^|\.)patreon\.com$/, 'Patreon'],
	[/(^|\.)ko-fi\.com$/, 'Ko-fi'],
	[/(^|\.)buymeacoffee\.com$/, 'Buy Me a Coffee'],
	[/(^|\.)opencollective\.com$/, 'Open Collective'],
	[/(^|\.)liberapay\.com$/, 'Liberapay'],
	[/(^|\.)paypal\.(com|me)$/, 'PayPal'],
	[/(^|\.)memberful\.com$/, 'Memberful'],
	[/(^|\.)supercast\.com$/, 'Supercast']
];

/** A link listeners can safely be sent to: https, and a real host. */
export function supportUrl(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	try {
		const url = new URL(value.trim());
		return url.protocol === 'https:' && url.hostname.includes('.') ? url.toString() : null;
	} catch {
		return null;
	}
}

/** The words on the button: what the editor typed, or a sensible default for the link. */
export function supportLabel(url: string, label?: string | null): string {
	const typed = label?.replace(/\s+/g, ' ').trim();
	if (typed) return typed.slice(0, SUPPORT_LABEL_MAX);
	try {
		const host = new URL(url).hostname.toLowerCase();
		if (host === 'github.com' && new URL(url).pathname.startsWith('/sponsors')) return 'Sponsor on GitHub';
		const platform = PLATFORMS.find(([pattern]) => pattern.test(host));
		return platform ? `Support on ${platform[1]}` : DEFAULT_LABEL;
	} catch {
		return DEFAULT_LABEL;
	}
}

/** Rows from show settings, as links: unusable ones dropped, repeats removed. */
export function supportLinks(rows: unknown): SupportLink[] {
	if (!Array.isArray(rows)) return [];
	const links: SupportLink[] = [];
	for (const row of rows) {
		if (!row || typeof row !== 'object') continue;
		const { url: rawUrl, label } = row as Record<string, unknown>;
		const url = supportUrl(rawUrl);
		if (!url || links.some((link) => link.url === url)) continue;
		links.push({ url, label: supportLabel(url, typeof label === 'string' ? label : null) });
	}
	return links;
}
