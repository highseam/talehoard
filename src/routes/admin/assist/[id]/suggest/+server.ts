import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { aiEnv, loadAssistEpisode } from '$lib/talehoard/ai/assist';
import { AiError, writer } from '$lib/talehoard/ai/providers';
import { buildMessages, parseSuggestions, SUGGESTION_SCHEMA } from '$lib/talehoard/ai/suggest';
import { getShow, stores } from '$lib/talehoard/load';
import { parseTranscript } from '$lib/talehoard/transcript';

/**
 * POST /admin/assist/:id/suggest — a title, a description and chapters for
 * an episode, from the transcript in the request (what is on the page, which
 * may be newer than what is saved). Returns suggestions; saves nothing.
 */
export const POST: RequestHandler = async (event) => {
	const episode = await loadAssistEpisode(event, event.params.id);
	const engine = writer(await aiEnv(event));
	if (!engine) error(503, 'No writing service is set up.');

	const body = (await event.request.json().catch(() => ({}))) as Record<string, unknown>;
	const lines = parseTranscript(typeof body.transcript === 'string' ? body.transcript : episode.transcript);
	if (lines.reduce((sum, line) => sum + line.text.length, 0) < 200) {
		error(400, 'There is not enough transcript to work from yet.');
	}

	const show = await getShow(stores(event.locals, event.platform));
	const duration = episode.audio?.duration ?? null;
	const { messages, cut } = buildMessages(lines, { showTitle: show.title, people: episode.people, duration });

	try {
		// Models sometimes wrap or mangle JSON. One more try is cheap; a third is not.
		for (let attempt = 0; attempt < 2; attempt++) {
			const suggestions = parseSuggestions(await engine.complete(messages, SUGGESTION_SCHEMA), lines, duration);
			if (suggestions) return json({ ...suggestions, cut });
		}
	} catch (err) {
		if (err instanceof AiError) error(502, err.message);
		throw err;
	}
	error(502, `${engine.supplier} answered, but not in a form that could be used. Try again, or try another model.`);
};
