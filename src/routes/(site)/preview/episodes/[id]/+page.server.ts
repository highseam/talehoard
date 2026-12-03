import { error } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { verifyPreviewToken } from 'highseam/preview';
import type { PageServerLoad } from './$types';
import { previewEpisode, stores, toPlayerEpisode } from '$lib/talehoard/load';

/**
 * The page the admin shows beside the episode form. It renders drafts, so it
 * only answers a short-lived token the admin signs for this exact episode.
 */
export const load: PageServerLoad = async ({ locals, platform, params, url, parent, setHeaders }) => {
	const secret = platform?.env?.CMS_SECRET ?? env.CMS_SECRET;
	const claims = secret ? await verifyPreviewToken(secret, url.searchParams.get('token')) : null;
	if (!claims || claims.collection !== 'episodes' || claims.id !== params.id) {
		error(403, 'This preview link has expired. Open the preview again from the admin.');
	}

	const found = await previewEpisode(stores(locals, platform), params.id);
	if (!found) error(404, 'Episode not found');

	const { show } = await parent();
	setHeaders({ 'cache-control': 'private, no-store' });
	return { doc: found.doc, episode: found.episode, playable: toPlayerEpisode(found.episode, show) };
};
