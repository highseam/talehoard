import type { RequestHandler } from './$types';
import { serveAudio } from '$lib/talehoard/audio';

/**
 * GET/HEAD /audio/:key — stream an uploaded audio file from R2 with range
 * support. This is the URL the player and the RSS feed point at.
 */
const handler: RequestHandler = ({ request, params, locals, platform }) =>
	serveAudio(request, {
		key: params.key,
		bucket: platform?.env?.BUCKET,
		storage: locals.cms.storage
	});

export const GET = handler;
export const HEAD = handler;
