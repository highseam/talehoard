/**
 * Previewing the whole site before things are out.
 *
 * It works by changing the time. Every page decides what is out by comparing
 * release dates with a clock (see `clock` in load.ts); a preview hands it a
 * different one. So what is previewed is the real site, run through the same
 * code listeners will get, and not a copy of it that could drift.
 *
 * The pass is a signed cookie. It opens nothing but reading: it is not a
 * sign-in, and the admin does not know it.
 */
import { signJWT, verifyJWT } from 'highseam/core/crypto.js';

export const PREVIEW_COOKIE = 'th_preview';
/** Started in the admin: long enough for a day's checking. */
export const PREVIEW_HOURS = 12;
/** A link to open on a phone, or to send to somebody helping. It cannot be called back, so it is short. */
export const LINK_DAYS = 3;

export interface SitePreview {
	/** The moment to show the site at. Null shows everything there is, drafts included. */
	at: number | null;
}

export function signSitePreview(secret: string, preview: SitePreview, seconds: number): Promise<string> {
	// Deliberately no `sub`, `col` or `preview`: those are what highseam looks for in a session or a document preview.
	return signJWT({ use: 'site-preview', at: preview.at }, secret, seconds);
}

/** What a pass allows and when it runs out, or null for anything forged, stale or meant for something else. */
export async function readSitePreview(secret: string | undefined, token: string | null | undefined): Promise<(SitePreview & { until: number }) | null> {
	if (!secret || !token) return null;
	const claims = (await verifyJWT(token, secret).catch(() => null)) as Record<string, unknown> | null;
	if (!claims || claims.use !== 'site-preview') return null;
	if (claims.at !== null && typeof claims.at !== 'number') return null;
	return { at: claims.at, until: Number(claims.exp) * 1000 };
}
