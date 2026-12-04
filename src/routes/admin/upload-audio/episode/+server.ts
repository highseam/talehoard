import { error, json } from '@sveltejs/kit';
import { APIError, ValidationError } from 'highseam/core/types.js';
import type { RequestHandler } from './$types';
import { requireEditor } from '$lib/talehoard/editor';
import { titleFromFilename } from '$lib/talehoard/upload';

/**
 * POST /admin/upload-audio/episode — start a draft episode around an audio
 * file that has just been uploaded. Body: { audio } (the audio document's
 * id). The title comes from the file name and is there to be changed.
 */
export const POST: RequestHandler = async (event) => {
	const user = requireEditor(event);
	const body = (await event.request.json().catch(() => ({}))) as Record<string, unknown>;
	if (typeof body.audio !== 'string' || !body.audio) error(400, 'Which audio file?');
	const { cms } = event.locals;

	try {
		const audio = await cms.findByID({ user }, 'audio', body.audio, { depth: 0 });
		const filename = typeof audio.filename === 'string' ? audio.filename : '';
		const episode = await cms.create(
			{ user },
			'episodes',
			{ title: titleFromFilename(filename), source: 'hosted', audio: String(audio.id) },
			{ draft: true }
		);
		return json({ id: String(episode.id) });
	} catch (err) {
		if (err instanceof ValidationError) error(400, err.message);
		if (err instanceof APIError) error(err.status === 404 ? 404 : 400, err.message);
		throw err;
	}
};
