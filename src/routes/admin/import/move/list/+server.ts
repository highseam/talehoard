import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireEditor } from '$lib/talehoard/editor';
import { candidate, type MoveCandidate } from '$lib/talehoard/import/move';
import { findAll } from '$lib/talehoard/load';

/** GET /admin/import/move/list — the episodes that still play from another host, newest first. */
export const GET: RequestHandler = async (event) => {
	const user = requireEditor(event);
	const docs = await findAll(event.locals.cms, { user }, 'episodes', { where: { audioUrl: { exists: true } }, sort: '-publishedAt' });
	const episodes = docs.map(candidate).filter((c): c is MoveCandidate => c !== null);
	return json({ episodes });
};
