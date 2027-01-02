import { error, redirect } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import type { RequestHandler } from './$types';
import { PREVIEW_COOKIE, readSitePreview } from '$lib/talehoard/sitePreview';

/** GET /preview?pass=…: a link made in the admin, opened on a phone or by somebody helping. */
export const GET: RequestHandler = async ({ url, platform, cookies, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex' });
	const pass = url.searchParams.get('pass');
	const preview = await readSitePreview(platform?.env?.CMS_SECRET ?? env.CMS_SECRET, pass);
	if (!preview || !pass) error(403, 'This preview link has run out. Ask for a new one.');
	cookies.set(PREVIEW_COOKIE, pass, { path: '/', httpOnly: true, sameSite: 'lax', secure: url.protocol === 'https:', expires: new Date(preview.until) });
	redirect(303, '/');
};

/** POST /preview: leave the preview. */
export const POST: RequestHandler = ({ cookies }) => {
	cookies.delete(PREVIEW_COOKIE, { path: '/' });
	redirect(303, '/');
};
