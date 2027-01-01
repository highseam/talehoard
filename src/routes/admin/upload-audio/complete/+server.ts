import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireEditor } from '$lib/talehoard/editor';
import { audioType } from '$lib/talehoard/upload';
import { openUpload, recordUpload, uploadBucket, uploadGone } from '$lib/talehoard/uploadServer';

/**
 * POST /admin/upload-audio/complete — join the pieces and add the file to
 * the audio library. Body: { key, uploadId, parts: [{ partNumber, etag }] }.
 */
export const POST: RequestHandler = async (event) => {
	requireEditor(event);
	const body = (await event.request.json().catch(() => ({}))) as Record<string, unknown>;
	const upload = openUpload(event, body.key, body.uploadId);

	const parts: { partNumber: number; etag: string }[] = [];
	for (const row of Array.isArray(body.parts) ? body.parts : []) {
		const { partNumber, etag } = (row ?? {}) as Record<string, unknown>;
		if (Number.isInteger(partNumber) && typeof etag === 'string' && etag) parts.push({ partNumber: partNumber as number, etag });
	}
	if (!parts.length) error(400, 'No parts were listed.');
	parts.sort((a, b) => a.partNumber - b.partNumber);

	let size: number;
	let type: string;
	try {
		const object = await upload.complete(parts);
		size = object.size;
		// R2 does not always say the type of a file it has just joined, so its name decides.
		type = audioType(upload.key, object.httpMetadata?.contentType) ?? 'application/octet-stream';
	} catch (err) {
		uploadGone(err);
	}

	try {
		return json(await recordUpload(event, { key: upload.key, size, type }));
	} catch (err) {
		// The file is whole but could not be listed. Do not leave it stranded.
		await uploadBucket(event).delete(upload.key).catch(() => {});
		throw err;
	}
};
