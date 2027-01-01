import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { chaptersFromText } from '$lib/talehoard/chapters';
import { requireEditor } from '$lib/talehoard/editor';
import { formatTime } from '$lib/talehoard/time';

/**
 * POST /admin/chapters/:id: turn an episode's typed list of chapters into
 * rows, which can each have a picture. Saved to the draft; the list is kept,
 * and is used again if the rows are ever removed.
 */
export const POST: RequestHandler = async (event) => {
	const user = requireEditor(event);
	const { cms } = event.locals;
	const doc = await cms.findByID({ user }, 'episodes', event.params.id, { draft: true, depth: 0 }).catch(() => null);
	if (!doc) error(404, 'Episode not found');
	if (Array.isArray(doc.chapters) && doc.chapters.length) error(400, 'This episode already has chapters one by one.');
	const { chapters } = chaptersFromText(typeof doc.chaptersText === 'string' ? doc.chaptersText : '');
	if (!chapters.length) error(400, 'There is no list of chapters to start from.');
	const rows = chapters.map(({ start, title, url }) => ({ start: formatTime(start), title, ...(url ? { url } : {}) }));
	await cms.update({ user }, 'episodes', event.params.id, { chapters: rows }, { draft: true });
	return json({ chapters: rows.length });
};
