import { error, json } from '@sveltejs/kit';
import type { Doc } from 'highseam/core/types.js';
import { APIError } from 'highseam/core/types.js';
import type { RequestHandler } from './$types';
import { audioChange, episodeAudioFacts } from '$lib/talehoard/audioFacts';
import { requireEditor } from '$lib/talehoard/editor';
import { stores } from '$lib/talehoard/load';

/**
 * GET /admin/listen/[id] — the audio of an episode as its open draft has it,
 * and whether that differs from what is published.
 *
 * The edit page asks after each autosave, so that swapping the file shows
 * straight away in its Listen panel. Reloading the whole page's data would
 * do it too, and would hand a form in the middle of being typed in a fresh
 * copy of its document.
 */
export const GET: RequestHandler = async (event) => {
	const user = requireEditor(event);
	const { cms } = event.locals;
	const st = stores(event.locals, event.platform);
	try {
		const live = (await cms.findByID({ user }, 'episodes', event.params.id, { depth: 0 })) as Doc;
		const draft = (await cms.findByID({ user }, 'episodes', event.params.id, { depth: 0, draft: true })) as Doc;
		return json(
			{ listen: await episodeAudioFacts(st, draft, user), change: await audioChange(st, live, draft, user) },
			{ headers: { 'cache-control': 'no-store' } }
		);
	} catch (err) {
		if (err instanceof APIError) error(err.status === 404 ? 404 : 400, err.message);
		throw err;
	}
};
