import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireEditor } from '$lib/talehoard/editor';
import { openUpload } from '$lib/talehoard/uploadServer';

/**
 * POST /admin/upload-audio/abort — give up on a large upload and free what
 * was sent. Body: { key, uploadId }. Safe to call for an upload that has
 * already gone; unfinished uploads are also cleared by R2 after a week.
 */
export const POST: RequestHandler = async (event) => {
	requireEditor(event);
	const body = (await event.request.json().catch(() => ({}))) as Record<string, unknown>;
	await openUpload(event, body.key, body.uploadId)
		.abort()
		.catch(() => {});
	return json({ aborted: true });
};
