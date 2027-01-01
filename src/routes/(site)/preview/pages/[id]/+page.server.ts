import { error } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { verifyPreviewToken } from 'highseam/preview';
import type { PageServerLoad } from './$types';
import { stores } from '$lib/talehoard/load';
import { pageRefs, previewPage } from '$lib/talehoard/pages';

/**
 * The page the admin shows beside a page's form. It renders drafts, so it
 * only answers a short-lived token the admin signs for this exact page.
 */
export const load: PageServerLoad = async ({ locals, platform, params, url, setHeaders }) => {
	const secret = platform?.env?.CMS_SECRET ?? env.CMS_SECRET;
	const claims = secret ? await verifyPreviewToken(secret, url.searchParams.get('token')) : null;
	if (!claims || claims.collection !== 'pages' || claims.id !== params.id) {
		error(403, 'This preview link has expired. Open the preview again from the admin.');
	}

	const st = stores(locals, platform);
	const found = await previewPage(st, params.id);
	if (!found) error(404, 'Page not found');

	setHeaders({ 'cache-control': 'private, no-store' });
	return { doc: found.doc, page: found.page, refs: await pageRefs(st, found.page.body) };
};
