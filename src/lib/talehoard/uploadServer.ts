/**
 * Server side of large audio uploads: the R2 multipart calls, and turning a
 * finished upload into an audio document.
 */
import { error, type RequestEvent } from '@sveltejs/kit';
import type { R2Bucket, R2MultipartUpload } from '@cloudflare/workers-types';
import { rangeReader } from './audio';
import { probeMp3 } from './mp3';
import { UPLOAD_KEY } from './upload';

/** The bucket, or a plain explanation when the site is running without one. */
export function uploadBucket(event: RequestEvent): R2Bucket {
	const bucket = event.platform?.env?.BUCKET;
	if (!bucket) error(501, 'Large uploads need the R2 bucket, and this server is running without one.');
	return bucket;
}

/** An upload in progress, from the key and id the browser was given by `start`. */
export function openUpload(event: RequestEvent, key: unknown, uploadId: unknown): R2MultipartUpload {
	if (typeof key !== 'string' || !UPLOAD_KEY.test(key)) error(400, 'That is not an upload this site started.');
	if (typeof uploadId !== 'string' || !uploadId || uploadId.length > 1024) error(400, 'The upload id is missing.');
	return uploadBucket(event).resumeMultipartUpload(key, uploadId);
}

/**
 * R2 answers the same way whether an upload was finished, cancelled, or
 * cleared out after a week unfinished: it no longer exists. The browser
 * starts again when it sees this.
 */
export function uploadGone(err: unknown): never {
	console.warn('[talehoard] upload', err);
	error(410, 'This upload is no longer open. Start it again.');
}

export interface FinishedUpload {
	id: string;
	filename: string;
	filesize: number;
	duration: number | null;
}

/**
 * Make the audio document for a file that is now whole in the bucket.
 *
 * highseam's own upload path reads a file's bytes to store them, which is
 * the thing being avoided here. Its import path can point a document at a
 * key that already exists, but marks such files as someone else's ("adopted")
 * and never deletes them. This file is ours, so that mark is cleared: when
 * the document is deleted, the file goes with it.
 */
export async function recordUpload(
	event: RequestEvent,
	file: { key: string; size: number; type: string }
): Promise<FinishedUpload> {
	const { cms, user } = event.locals;
	const filename = file.key.slice(file.key.indexOf('/') + 1);
	const { doc } = await cms.importMedia({ user }, 'audio', {
		storageKey: file.key,
		filename,
		mimeType: file.type,
		filesize: file.size,
		data: {}
	});
	const id = String(doc.id);
	await cms.db.update('audio', id, { _adopted: false });

	// Length and where the sound starts, read from a few kilobytes of the file.
	let duration: number | null = null;
	if (/mpeg|mp3/i.test(file.type) || /\.mp3$/i.test(filename)) {
		try {
			const read = rangeReader({ key: file.key, bucket: event.platform?.env?.BUCKET, storage: cms.storage });
			const info = await probeMp3(read, file.size);
			if (info) {
				duration = Math.round(info.durationSeconds * 10) / 10;
				await cms.update({ user: null }, 'audio', id, { duration, audioStart: info.audioStart }, { overrideAccess: true });
			}
		} catch (err) {
			// The length is filled in later, the first time the episode is shown.
			console.warn('[talehoard] could not read audio duration', file.key, err);
		}
	}
	return { id, filename, filesize: file.size, duration };
}
