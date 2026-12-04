/**
 * Browser side of large audio uploads: cut the file into pieces, send three
 * at a time, try a failed piece again, and remember what has gone up so an
 * interrupted upload carries on from where it stopped, even after the page
 * was closed.
 */
import { partRange } from './upload';

export interface UploadedAudio {
	id: string;
	filename: string;
	filesize: number;
	duration: number | null;
}

export interface UploadHooks {
	/** Bytes safely stored so far, and the size of the file. */
	onProgress?: (sent: number, total: number) => void;
	/** Called once when an earlier, unfinished upload of this file is being continued. */
	onResume?: (sent: number) => void;
	/** Abort to pause. What has gone up is kept for next time. */
	signal?: AbortSignal;
}

interface Session {
	key: string;
	uploadId: string;
	partBytes: number;
	parts: number;
	done: { partNumber: number; etag: string }[];
}

const PARALLEL = 3;
const TRIES = 4;
const STORE = 'talehoard:uploads';

/** A failure with words for the person uploading. `gone` means the upload must start over. */
export class UploadError extends Error {
	constructor(
		message: string,
		readonly gone = false
	) {
		super(message);
	}
}

/** The same file chosen again gets the same name here, so its upload can be found. */
const fingerprint = (file: File) => `${file.name}:${file.size}:${file.lastModified}`;

function sessions(): Record<string, Session> {
	try {
		return JSON.parse(localStorage.getItem(STORE) ?? '{}') as Record<string, Session>;
	} catch {
		return {};
	}
}
function remember(file: File, session: Session | null): void {
	try {
		const all = sessions();
		if (session) all[fingerprint(file)] = session;
		else delete all[fingerprint(file)];
		localStorage.setItem(STORE, JSON.stringify(all));
	} catch {
		// Private windows and full storage: the upload still works, it just cannot be resumed.
	}
}

async function call<T>(path: string, init: RequestInit): Promise<T> {
	let response: Response;
	try {
		response = await fetch(`/admin/upload-audio/${path}`, init);
	} catch (err) {
		if (init.signal?.aborted) throw err;
		throw new UploadError('The connection dropped.');
	}
	if (!response.ok) {
		const problem = (await response.json().catch(() => null)) as { message?: string } | null;
		throw new UploadError(problem?.message ?? `The server answered ${response.status}.`, response.status === 410);
	}
	return response.json() as Promise<T>;
}
const post = <T>(path: string, body: unknown, signal?: AbortSignal) =>
	call<T>(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal });

const wait = (ms: number, signal?: AbortSignal) =>
	new Promise<void>((resolve, reject) => {
		const timer = setTimeout(resolve, ms);
		signal?.addEventListener('abort', () => (clearTimeout(timer), reject(signal.reason)), { once: true });
	});

/** Forget an unfinished upload and free what it had sent. */
export async function discardUpload(file: File): Promise<void> {
	const session = sessions()[fingerprint(file)];
	remember(file, null);
	if (session) await post('abort', { key: session.key, uploadId: session.uploadId }).catch(() => {});
}

/** Upload a file to the audio library. Resolves with the new audio document. */
export async function uploadAudio(file: File, hooks: UploadHooks = {}): Promise<UploadedAudio> {
	try {
		return await run(file, hooks);
	} catch (err) {
		// The stored upload was finished, cancelled or cleared on the server. Once, start afresh.
		if (err instanceof UploadError && err.gone) {
			remember(file, null);
			return run(file, hooks);
		}
		throw err;
	}
}

async function run(file: File, hooks: UploadHooks): Promise<UploadedAudio> {
	const { signal } = hooks;
	let session = sessions()[fingerprint(file)];
	if (session) {
		hooks.onResume?.(sentBytes(session, file.size));
	} else {
		const started = await post<Omit<Session, 'done'>>('start', { name: file.name, type: file.type, size: file.size }, signal);
		session = { ...started, done: [] };
		remember(file, session);
	}
	const current = session;
	hooks.onProgress?.(sentBytes(current, file.size), file.size);

	const finished = new Set(current.done.map((part) => part.partNumber));
	const waiting: number[] = [];
	for (let number = 1; number <= current.parts; number++) if (!finished.has(number)) waiting.push(number);

	async function worker(): Promise<void> {
		for (let number = waiting.shift(); number !== undefined; number = waiting.shift()) {
			signal?.throwIfAborted();
			const { start, end } = partRange(number, file.size, current.partBytes);
			const query = new URLSearchParams({ key: current.key, uploadId: current.uploadId, part: String(number) });
			for (let attempt = 1; ; attempt++) {
				try {
					const part = await call<{ partNumber: number; etag: string }>(`part?${query}`, {
						method: 'PUT',
						headers: { 'content-type': 'application/octet-stream' },
						body: file.slice(start, end),
						signal
					});
					current.done.push(part);
					remember(file, current);
					hooks.onProgress?.(sentBytes(current, file.size), file.size);
					break;
				} catch (err) {
					const retry = err instanceof UploadError && !err.gone && attempt < TRIES;
					if (!retry) throw err;
					await wait(1000 * 2 ** (attempt - 1), signal);
				}
			}
		}
	}
	await Promise.all(Array.from({ length: Math.min(PARALLEL, waiting.length) }, worker));

	const audio = await post<UploadedAudio>('complete', { key: current.key, uploadId: current.uploadId, parts: current.done }, signal);
	remember(file, null);
	return audio;
}

function sentBytes(session: Session, size: number): number {
	let sent = 0;
	for (const part of session.done) {
		const { start, end } = partRange(part.partNumber, size, session.partBytes);
		sent += end - start;
	}
	return sent;
}
