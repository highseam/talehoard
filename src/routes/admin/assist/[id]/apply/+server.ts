import { error, json } from '@sveltejs/kit';
import { APIError, ValidationError } from 'highseam/core/types.js';
import type { RequestHandler } from './$types';
import { requireEditor } from '$lib/talehoard/ai/assist';
import { formatTime } from '$lib/talehoard/time';

/**
 * POST /admin/assist/:id/apply — save the chosen suggestions to the episode's
 * draft. Nothing is published: the live episode stays as it is until someone
 * publishes the draft from the editor.
 *
 * Body: any of { title, excerpt, transcript, chapters: [{ start, title }] }.
 * Only the fields that are present are changed.
 */
export const POST: RequestHandler = async (event) => {
	const user = requireEditor(event);
	const body = (await event.request.json().catch(() => ({}))) as Record<string, unknown>;

	const data: Record<string, unknown> = {};
	if (typeof body.title === 'string' && body.title.trim()) data.title = body.title.trim();
	if (typeof body.excerpt === 'string' && body.excerpt.trim()) data.excerpt = body.excerpt.trim();
	if (typeof body.transcript === 'string' && body.transcript.trim()) data.transcript = body.transcript.trim();
	if (Array.isArray(body.chapters)) {
		const chapters = [];
		for (const row of body.chapters) {
			const { start, title } = (row ?? {}) as Record<string, unknown>;
			if (typeof start !== 'number' || start < 0 || typeof title !== 'string' || !title.trim()) continue;
			chapters.push({ start: formatTime(start), title: title.trim() });
		}
		if (chapters.length) data.chapters = chapters;
	}
	if (!Object.keys(data).length) error(400, 'Nothing was chosen to save.');

	try {
		await event.locals.cms.update({ user }, 'episodes', event.params.id, data, { draft: true });
	} catch (err) {
		if (err instanceof ValidationError) error(400, err.message);
		if (err instanceof APIError) error(err.status === 404 ? 404 : 400, err.message);
		throw err;
	}
	return json({ saved: Object.keys(data) });
};
