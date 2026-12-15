import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireEditor } from '$lib/talehoard/editor';
import { checkEpisode, checkOptions } from '$lib/talehoard/import/plan';
import { importEpisodes } from '$lib/talehoard/import/server';

/** Episodes saved per request. Small, so one slow or failed request costs little and progress shows. */
const MAX_BATCH = 20;

/**
 * POST /admin/import/episodes — save a few episodes read from a feed.
 * Body: { episodes, options, update }. Answers one result per episode, in
 * order: added, already here, updated (with `update`, where the feed has
 * changed and the episode was not edited here), or failed with the reason.
 */
export const POST: RequestHandler = async (event) => {
	requireEditor(event);
	const body = (await event.request.json().catch(() => ({}))) as Record<string, unknown>;
	if (!Array.isArray(body.episodes) || !body.episodes.length) error(400, 'No episodes were sent.');
	if (body.episodes.length > MAX_BATCH) error(400, `Send ${MAX_BATCH} episodes at most in one request.`);

	const episodes = [];
	const refused = [];
	for (const raw of body.episodes) {
		const episode = checkEpisode(raw);
		if (episode) episodes.push(episode);
		else refused.push({ guid: typeof raw?.guid === 'string' ? raw.guid : '', status: 'failed' as const, message: 'This one has no audio address or no ID.' });
	}
	const results = episodes.length ? await importEpisodes(event, episodes, checkOptions(body.options), { update: body.update === true }) : [];
	return json({ results: [...results, ...refused] });
};
