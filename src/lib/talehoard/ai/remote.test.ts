import { describe, expect, it } from 'vitest';
import { id3v2Size } from '../mp3';
import { chunkCount, readChunk } from './chunks';
import { RemoteProblem, remoteReader, remoteStart } from './remote';

const address = new URL('https://old.example.com/show/one.mp3');
const file = Uint8Array.from({ length: 5000 }, (_, i) => i % 251);

/** A host that answers range requests the way a podcast host does. */
function host(options: { ranges?: boolean; size?: boolean; status?: number; shift?: number } = {}) {
	const asked: string[] = [];
	const doFetch = (async (_url: URL, init?: RequestInit) => {
		const range = new Headers(init?.headers).get('range') ?? '';
		asked.push(range);
		if (options.status) return new Response('no', { status: options.status });
		if (options.ranges === false) return new Response(file, { status: 200, headers: { 'content-type': 'audio/mpeg' } });
		const [, from, to] = /^bytes=(\d+)-(\d+)$/.exec(range)!;
		const start = Number(from) + (options.shift ?? 0);
		const end = Math.min(Number(to) + (options.shift ?? 0), file.length - 1);
		return new Response(file.slice(start, end + 1), {
			status: 206,
			headers: {
				'content-type': 'audio/mpeg; charset=binary',
				'content-range': `bytes ${start}-${end}/${options.size === false ? '*' : file.length}`
			}
		});
	}) as unknown as typeof fetch;
	return { doFetch, asked };
}

describe('remoteStart', () => {
	it('reads the first bytes and the size of the whole file', async () => {
		const { doFetch, asked } = host();
		const start = await remoteStart(address, doFetch);
		expect(start.size).toBe(5000);
		expect([...start.head]).toEqual([...file.slice(0, 10)]);
		expect(start.type).toBe('audio/mpeg');
		expect(asked).toEqual(['bytes=0-9']);
	});

	it('leaves the size open when the host does not state it', async () => {
		const start = await remoteStart(address, host({ size: false }).doFetch);
		expect(start.size).toBeNull();
		expect(start.head.length).toBe(10);
	});
});

describe('remoteReader', () => {
	it('fetches exactly the bytes asked for', async () => {
		const { doFetch, asked } = host();
		const bytes = await remoteReader(address, doFetch)(1000, 300);
		expect([...bytes]).toEqual([...file.slice(1000, 1300)]);
		expect(asked).toEqual(['bytes=1000-1299']);
	});

	it('returns what there is when the piece runs past the end', async () => {
		const bytes = await remoteReader(address, host().doFetch)(4900, 300);
		expect(bytes.length).toBe(100);
	});

	it('refuses a host that sends the whole file instead of a piece', async () => {
		const read = remoteReader(address, host({ ranges: false }).doFetch);
		await expect(read(1000, 300)).rejects.toThrow(RemoteProblem);
		await expect(read(1000, 300)).rejects.toThrow(/in pieces/);
	});

	it('refuses a piece that starts somewhere else', async () => {
		await expect(remoteReader(address, host({ shift: 7 }).doFetch)(1000, 300)).rejects.toThrow(/different part/);
	});

	it('passes on a refusal from the host', async () => {
		await expect(remoteReader(address, host({ status: 403 }).doFetch)(0, 10)).rejects.toThrow(/answered 403/);
	});

	it('says so when the host cannot be reached', async () => {
		const down = (async () => {
			throw new TypeError('fetch failed');
		}) as unknown as typeof fetch;
		await expect(remoteReader(address, down)(0, 10)).rejects.toThrow(/Could not reach old\.example\.com/);
	});
});

describe('an episode read from another host', () => {
	/** A 50-byte ID3 tag, then MPEG-1 Layer III frames at 128 kbps (417 bytes each). */
	function mp3(frames: number): Uint8Array {
		const bytes = new Uint8Array(50 + frames * 417);
		bytes.set([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 40]);
		for (let n = 0; n < frames; n++) {
			const at = 50 + n * 417;
			for (let i = 4; i < 417; i++) bytes[at + i] = (n * 31 + i * 7) % 255;
			bytes.set([0xff, 0xfb, 0x90, 0x00], at);
		}
		return bytes;
	}

	it('comes out in the same pieces as a file stored here', async () => {
		const audio = mp3(700);
		const doFetch = (async (_url: URL, init?: RequestInit) => {
			const [, from, to] = /^bytes=(\d+)-(\d+)$/.exec(new Headers(init?.headers).get('range') ?? '')!;
			const end = Math.min(Number(to), audio.length - 1);
			return new Response(audio.slice(Number(from), end + 1), {
				status: 206,
				headers: { 'content-range': `bytes ${from}-${end}/${audio.length}`, 'content-type': 'audio/mpeg' }
			});
		}) as unknown as typeof fetch;

		const start = await remoteStart(address, doFetch);
		const file = { size: start.size!, audioStart: id3v2Size(start.head) };
		expect(file).toEqual({ size: audio.length, audioStart: 50 });

		const chunkBytes = 64 * 1024;
		const here = async (from: number, length: number) => audio.subarray(from, from + length);
		const there = remoteReader(address, doFetch);
		const count = chunkCount(file, chunkBytes);
		expect(count).toBeGreaterThan(3);
		let joined = 0;
		for (let index = 0; index < count; index++) {
			const local = await readChunk(here, file, index, chunkBytes);
			const remote = await readChunk(there, file, index, chunkBytes);
			expect([...remote.bytes]).toEqual([...local.bytes]);
			expect(remote.seconds).toBe(local.seconds);
			joined += remote.bytes.length;
		}
		// Every frame lands in exactly one piece.
		expect(joined).toBe(700 * 417);
	});
});
