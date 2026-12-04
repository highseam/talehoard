import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireEditor } from '$lib/talehoard/editor';
import { audioType, PART_BYTES, partCount, safeName, uploadProblem } from '$lib/talehoard/upload';
import { uploadBucket } from '$lib/talehoard/uploadServer';

/**
 * POST /admin/upload-audio/start — open a large upload.
 * Body: { name, type, size }. Returns where to send the pieces.
 */
export const POST: RequestHandler = async (event) => {
	requireEditor(event);
	const bucket = uploadBucket(event);
	const body = (await event.request.json().catch(() => ({}))) as Record<string, unknown>;
	const file = {
		name: typeof body.name === 'string' ? body.name : '',
		type: typeof body.type === 'string' ? body.type : '',
		size: Number(body.size)
	};
	const problem = uploadProblem(file);
	if (problem) error(400, problem);

	const key = `${crypto.randomUUID()}/${safeName(file.name)}`;
	const upload = await bucket.createMultipartUpload(key, {
		httpMetadata: { contentType: audioType(file.name, file.type)! }
	});
	return json({ key: upload.key, uploadId: upload.uploadId, partBytes: PART_BYTES, parts: partCount(file.size) });
};
