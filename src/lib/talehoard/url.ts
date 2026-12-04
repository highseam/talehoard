/** A site path made into a full address; a full address (audio or art at another host) is left alone. */
export function absolute(siteUrl: string, pathOrUrl: string): string {
	return /^https?:\/\//i.test(pathOrUrl) ? pathOrUrl : `${siteUrl}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;
}
