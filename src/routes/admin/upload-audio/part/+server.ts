import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireEditor } from '$lib/talehoard/editor';
import { PART_BYTES } from '$lib/talehoard/upload';
import { openUpload, uploadGone } from '$lib/talehoard/uploadServer';

/**
 * PUT /admin/upload-audio/part?key=…&uploadId=…&part=N — one piece of a
 * large upload, as the raw request body. Pieces can arrive in any order and
 * several at a time. Returns the piece's number and etag, which the browser
 * keeps for the final call.
 */
export const PUT: RequestHandler = async (event) => {
	requireEditor(event);
	const query = event.url.searchParams;
	const number = Number(query.get('part'));
	if (!Number.isInteger(number) || number < 1 || number > 10_000) error(400, 'No such part.');
	if (Number(event.request.headers.get('content-length')) > PART_BYTES) error(413, 'That part is too big.');
	const upload = openUpload(event, query.get('key'), query.get('uploadId'));

	const bytes = await event.request.arrayBuffer();
	if (!bytes.byteLength) error(400, 'That part is empty.');
	if (bytes.byteLength > PART_BYTES) error(413, 'That part is too big.');
	try {
		const part = await upload.uploadPart(number, bytes);
		return json({ partNumber: part.partNumber, etag: part.etag });
	} catch (err) {
		uploadGone(err);
	}
};
