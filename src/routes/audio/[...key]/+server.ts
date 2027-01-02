import type { RequestHandler } from './$types';
import { serveAudio } from '$lib/talehoard/audio';
import { getShow, stores } from '$lib/talehoard/load';
import { isLocked, notYet } from '$lib/talehoard/locks';
import { trackAudioRequest, trackListen } from '$lib/talehoard/statsTrack';

/**
 * GET/HEAD /audio/:key — stream an uploaded audio file from R2 with range
 * support. This is the URL the player and the RSS feed point at, so it is
 * also where downloads are counted, after the response has been sent. The
 * audio of an episode still to come is not there until it is out.
 */
const handler: RequestHandler = async (event) => {
	const { request, params, locals, platform } = event;
	if (!locals.user && !locals.preview) {
		const show = await getShow(stores(locals, platform));
		if (await isLocked(locals.cms, show.timeZone, params.key)) return notYet();
	}
	const response = await serveAudio(request, {
		key: params.key,
		bucket: platform?.env?.BUCKET,
		storage: locals.cms.storage
	});
	trackAudioRequest(event, params.key, response);
	return response;
};

export const GET = handler;
export const HEAD = handler;

/**
 * POST /audio/:key — this site's own player says someone has heard a minute
 * of the file. Requests from the site's pages are not counted by bytes (a
 * browser asks for a whole file the moment it loads a player), so this is
 * how a play on the site becomes a download.
 */
export const POST: RequestHandler = (event) => {
	trackListen(event, event.params.key);
	return new Response(null, { status: 204 });
};
