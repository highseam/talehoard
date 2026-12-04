import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireEditor } from '$lib/talehoard/editor';
import { saveShow } from '$lib/talehoard/import/move';

/**
 * POST /admin/import/move/announce — the two show settings that finish a
 * move: naming this feed as the show's new address, and locking it.
 * Body: { moved?, locked? }, each true or false.
 */
export const POST: RequestHandler = async (event) => {
	requireEditor(event);
	const body = (await event.request.json().catch(() => ({}))) as Record<string, unknown>;
	const changes: Record<string, boolean> = {};
	if (typeof body.moved === 'boolean') changes.moved = body.moved;
	if (typeof body.locked === 'boolean') changes.locked = body.locked;
	const show = Object.keys(changes).length ? await saveShow(event, changes) : null;
	return json({ moved: show?.moved === true, locked: show?.locked === true });
};
