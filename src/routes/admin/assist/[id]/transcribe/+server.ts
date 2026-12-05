import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { aiEnv, audioReader, knownFile, loadAssistEpisode } from '$lib/talehoard/ai/assist';
import { readChunk } from '$lib/talehoard/ai/chunks';
import { AiError, transcriber } from '$lib/talehoard/ai/providers';
import { RemoteProblem } from '$lib/talehoard/ai/remote';
import { primer, toLines } from '$lib/talehoard/ai/transcribe';
import { getShow, stores } from '$lib/talehoard/load';

/**
 * POST /admin/assist/:id/transcribe — transcribe one piece of the episode's
 * audio. The page asks for the pieces one after another, so no request holds
 * more than about a megabyte and progress can be shown as it happens.
 *
 * Body: { index, offset, context, file }. `offset` is where this piece starts
 * in the episode (the page adds up the lengths returned so far) and `context`
 * is the tail of the transcript so far, which the model is shown after a line
 * naming the show, the episode and the people in it (see `primer`). `file` is for audio at another host:
 * the size and start the page was given when it loaded, so that host is not
 * asked again for every piece. It only ever places the pieces within the
 * episode's own file.
 */
export const POST: RequestHandler = async (event) => {
	const body = (await event.request.json().catch(() => ({}))) as Record<string, unknown>;
	const episode = await loadAssistEpisode(event, event.params.id, knownFile(body.file));
	const audio = episode.audio;
	if (!audio && episode.remoteProblem) error(502, episode.remoteProblem);
	if (!audio) error(400, 'This episode has no audio file of its own.');
	if (!audio.mp3) error(400, 'Only MP3 files can be transcribed for now.');
	const engine = transcriber(await aiEnv(event));
	if (!engine) error(503, 'No transcription service is set up.');

	const index = Number(body.index);
	const offset = Number(body.offset) || 0;
	if (!Number.isInteger(index) || index < 0 || index >= audio.chunks) error(400, 'No such part.');
	const context = typeof body.context === 'string' ? body.context.slice(0, 400) : '';

	let chunk;
	try {
		chunk = await readChunk(audioReader(event, audio), audio, index, audio.chunkBytes);
	} catch (err) {
		if (err instanceof RemoteProblem) error(502, err.message);
		throw err;
	}
	const done = index === audio.chunks - 1;
	// A piece with no audio in it (padding, a tag): nothing to send.
	if (!chunk.bytes.length) return json({ lines: [], seconds: 0, done });

	const show = await getShow(stores(event.locals, event.platform)).catch(() => null);
	// The show's regular hosts are on most episodes; naming them here costs nothing.
	const people = [...new Set([...(show?.hosts ?? []).map((host) => host.name), ...episode.people])];
	const prompt = primer({ show: show?.title, title: episode.title, people }, context);
	try {
		const result = await engine.transcribe(chunk.bytes, prompt ? { prompt } : {});
		return json({ lines: toLines(result, offset), seconds: chunk.seconds, done });
	} catch (err) {
		if (err instanceof AiError) error(502, err.message);
		throw err;
	}
};
