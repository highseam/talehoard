import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireEditor } from '$lib/talehoard/editor';
import { moveEpisode } from '$lib/talehoard/import/move';

/**
 * POST /admin/import/move/episode — copy one episode's audio from its old
 * host into this site's storage and point the episode at the copy.
 * Body: { id, covers }. Answers moved, skipped (nothing to move) or failed
 * with the reason; a failure leaves the episode playing from where it was.
 */
export const POST: RequestHandler = async (event) => {
	requireEditor(event);
	const body = (await event.request.json().catch(() => ({}))) as Record<string, unknown>;
	if (typeof body.id !== 'string' || !body.id) error(400, 'Which episode?');
	return json(await moveEpisode(event, body.id, { covers: body.covers !== false }));
};
