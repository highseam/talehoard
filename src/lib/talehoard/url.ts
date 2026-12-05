/** A site path made into a full address; a full address (audio or art at another host) is left alone. */
export function absolute(siteUrl: string, pathOrUrl: string): string {
	return /^https?:\/\//i.test(pathOrUrl) ? pathOrUrl : `${siteUrl}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;
}

/**
 * A site's own address, as typed into Show settings, in the one form the rest
 * of the code uses: "https://podcast.example.com", no path, no trailing slash.
 * "podcast.example.com" and "https://podcast.example.com/" are both accepted.
 * Null when it is empty or is not a web address.
 */
export function siteOrigin(value: unknown): string | null {
	if (typeof value !== 'string' || !value.trim()) return null;
	const typed = value.trim();
	try {
		const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`);
		if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
		if (!url.hostname.includes('.') || url.username || url.password) return null;
		if ((url.pathname !== '/' && url.pathname !== '') || url.search || url.hash) return null;
		return url.origin;
	} catch {
		return null;
	}
}

/** A developer's own machine: never sent anywhere else, whatever the settings say. */
export function isLocalHost(hostname: string): boolean {
	const host = hostname.toLowerCase();
	return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1' || host.endsWith('.localhost') || host.endsWith('.test');
}

/** The address Cloudflare gives every site for free, as opposed to a domain of the owner's. */
export function isFreeAddress(hostname: string): boolean {
	const host = hostname.toLowerCase();
	return host.endsWith('.workers.dev') || host.endsWith('.pages.dev');
}

/**
 * Where a request should be sent instead, when the show has an address of its
 * own and the request came in at another one (Cloudflare's free address,
 * usually). Null means: answer it here.
 *
 * Only reading the public site moves: pages, the feed, audio and images, so
 * visitors and podcast apps follow the show to its address. The admin and the
 * API answer wherever they are reached. If the address is ever set to
 * somewhere that does not work, the way back in is still open.
 */
export function elsewhere(url: URL, method: string, siteAddress: string | null): string | null {
	if (!siteAddress || (method !== 'GET' && method !== 'HEAD')) return null;
	if (url.origin === siteAddress || isLocalHost(url.hostname)) return null;
	if (url.pathname === '/admin' || url.pathname.startsWith('/admin/') || url.pathname.startsWith('/api/')) return null;
	return `${siteAddress}${url.pathname}${url.search}`;
}
