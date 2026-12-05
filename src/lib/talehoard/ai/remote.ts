/**
 * Reading an episode's audio where it still sits at another host, a piece at
 * a time.
 *
 * An imported episode plays from its old host until its audio is moved here.
 * Transcribing it does not need the file to be here: the same range requests
 * a podcast app makes when a listener skips ahead fetch exactly the bytes a
 * piece needs. A host that will not answer a range request cannot be read
 * this way, and the page says so.
 */
import type { RangeReader } from '../mp3';

const AGENT = 'Talehoard transcription';
const TIMEOUT_MS = 20_000;

/** A reason the other host could not be read, in words fit to show. */
export class RemoteProblem extends Error {}

export interface RemoteStart {
	/** Size of the whole file, as the host states it. Null when it does not say. */
	size: number | null;
	/** The first bytes of the file, enough to read an ID3 tag header. */
	head: Uint8Array;
	/** Content type the host gave, lower case, without parameters. */
	type: string;
}

interface Piece {
	bytes: Uint8Array;
	size: number | null;
	type: string;
}

/** Fetch `length` bytes from `start`. Anything but a true partial answer is a problem. */
async function piece(address: URL, start: number, length: number, doFetch: typeof fetch): Promise<Piece> {
	let response: Response;
	try {
		response = await doFetch(address, {
			headers: { range: `bytes=${start}-${start + length - 1}`, 'user-agent': AGENT },
			redirect: 'follow',
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
	} catch (err) {
		const timedOut = err instanceof Error && err.name === 'TimeoutError';
		throw new RemoteProblem(timedOut ? `${address.host} took too long to answer.` : `Could not reach ${address.host}.`);
	}
	if (response.status !== 206) {
		await response.body?.cancel().catch(() => {});
		// A 200 here is the whole file: the host ignored the range.
		throw new RemoteProblem(
			response.ok ? `${address.host} will not send the file in pieces.` : `${address.host} answered ${response.status}.`
		);
	}
	const range = /^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i.exec((response.headers.get('content-range') ?? '').trim());
	if (!range || Number(range[1]) !== start) {
		await response.body?.cancel().catch(() => {});
		throw new RemoteProblem(`${address.host} sent a different part of the file than was asked for.`);
	}
	const reader = response.body?.getReader();
	const bytes = new Uint8Array(length);
	let filled = 0;
	while (reader && filled < length) {
		const { done, value } = await reader.read();
		if (done) break;
		const take = Math.min(value.byteLength, length - filled);
		bytes.set(value.subarray(0, take), filled);
		filled += take;
	}
	await reader?.cancel().catch(() => {});
	return {
		bytes: bytes.subarray(0, filled),
		size: range[3] === '*' ? null : Number(range[3]),
		type: (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
	};
}

/** The first bytes of the file and its size: what is needed to plan the pieces. */
export async function remoteStart(address: URL, doFetch: typeof fetch = fetch): Promise<RemoteStart> {
	const first = await piece(address, 0, 10, doFetch);
	return { size: first.size && first.size > 0 ? first.size : null, head: first.bytes, type: first.type };
}

/** A range reader over a file at another host. */
export function remoteReader(address: URL, doFetch: typeof fetch = fetch): RangeReader {
	return async (start, length) => (length > 0 ? (await piece(address, start, length, doFetch)).bytes : new Uint8Array(0));
}
