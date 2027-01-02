import type { RequestHandler } from './$types';
import { serveMedia } from 'highseam/server/media.js';
import { getShow, stores } from '$lib/talehoard/load';
import { isLocked, notYet, privately } from '$lib/talehoard/locks';

/**
 * GET /media/:key — serve a stored upload (dev: .data/uploads, prod: R2).
 * Range requests are answered (1.9.0), so audio and video can seek. A file
 * that belongs to an episode still to come is not there until it is out.
 */
export const GET: RequestHandler = async ({ locals, platform, params, request }) => {
	// Somebody signed in, or previewing, may see it. Their copy is theirs: it must not land in a shared cache.
	if (locals.user || locals.preview) return privately(await serveMedia(locals.cms.storage, params.key, request));
	const show = await getShow(stores(locals, platform));
	if (await isLocked(locals.cms, show.timeZone, params.key)) return notYet();
	return serveMedia(locals.cms.storage, params.key, request);
};
