import { describe, expect, it } from 'vitest';
import type { Doc } from 'highseam/core/types.js';
import { audioChange, averageBitrate, episodeAudioFacts } from './audioFacts';
import type { Stores } from './load';

describe('averageBitrate', () => {
	it('is the audio bytes over the length, leaving the tag out', () => {
		// The demo's second episode: 25,952,612 bytes over 2796.6 seconds.
		expect(averageBitrate(25_952_612, 0, 2796.6)).toBe(74);
		expect(averageBitrate(1_000_000 + 8000 * 60, 1_000_000, 60)).toBe(64);
	});

	it('answers nothing without a length', () => {
		expect(averageBitrate(1000, 0, null)).toBeNull();
		expect(averageBitrate(1000, 0, 0)).toBeNull();
		expect(averageBitrate(1000, 2000, 60)).toBeNull();
	});
});

describe('episodeAudioFacts', () => {
	const st = { cms: { findByID: async () => null, storage: {} } } as unknown as Stores;

	it('describes audio still at another host from what its feed stated', async () => {
		const facts = await episodeAudioFacts(
			st,
			{ id: 'e1', audioUrl: 'https://media.oldhost.example/42/1001.mp3?x=1', audioBytes: 17_069_613, audioType: 'audio/mpeg', audioDuration: 1418 } as unknown as Doc,
			null
		);
		expect(facts).toEqual({
			url: 'https://media.oldhost.example/42/1001.mp3?x=1',
			remote: true,
			filename: '1001.mp3',
			type: 'audio/mpeg',
			bytes: 17_069_613,
			duration: 1418,
			bitrateKbps: 96,
			sampleRate: null,
			channels: null,
			tagBytes: null
		});
	});

	it('has nothing for an episode with no audio, or an address that is not one', async () => {
		expect(await episodeAudioFacts(st, { id: 'e2' } as unknown as Doc, null)).toBeNull();
		expect(await episodeAudioFacts(st, { id: 'e3', audioUrl: 'javascript:alert(1)' } as unknown as Doc, null)).toBeNull();
	});
});

describe('audioChange', () => {
	// Two files in the audio collection. Not MP3, so nothing is read from storage.
	const files: Record<string, Doc> = {
		old: { id: 'old', url: '/media/k1/seed.m4a', filename: 'seed.m4a', mimeType: 'audio/mp4', filesize: 26_000_000, duration: 2712 } as unknown as Doc,
		new: { id: 'new', url: '/media/k2/looser.m4a', filename: 'looser.m4a', mimeType: 'audio/mp4', filesize: 27_000_000, duration: 2853 } as unknown as Doc
	};
	const st = { cms: { findByID: async (_req: unknown, _collection: string, id: string) => files[id] ?? null, storage: {} } } as unknown as Stores;
	const episode = (fields: Record<string, unknown>) => ({ id: 'e1', _status: 'published', ...fields }) as unknown as Doc;

	it('says nothing while the draft has the published audio', async () => {
		expect(await audioChange(st, episode({ audio: 'old' }), episode({ audio: 'old', _status: 'draft', title: 'Edited' }), null)).toBeNull();
		// The same file, once as an id and once filled in.
		expect(await audioChange(st, episode({ audio: 'old' }), episode({ audio: files.old }), null)).toBeNull();
	});

	it('says nothing for an episode that was never published', async () => {
		expect(await audioChange(st, episode({ audio: 'old', _status: 'draft' }), episode({ audio: 'new', _status: 'draft' }), null)).toBeNull();
	});

	it('names what listeners still get when the file was swapped', async () => {
		const change = await audioChange(st, episode({ audio: 'old' }), episode({ audio: 'new', _status: 'draft' }), null);
		expect(change).toEqual({ live: { filename: 'seed.m4a', duration: 2712 }, check: [] });
	});

	it('points at chapters and a transcript made for the old recording', async () => {
		const draft = episode({ audio: 'new', _status: 'draft', chaptersText: '0:00 Cold open\n12:30 The hemlock', transcript: '[0:12] Maya: Hello.' });
		expect((await audioChange(st, episode({ audio: 'old' }), draft, null))?.check).toEqual(['chapters', 'transcript']);
		const rows = episode({ audio: 'new', _status: 'draft', chapters: [{ start: '0:00', title: 'Cold open' }] });
		expect((await audioChange(st, episode({ audio: 'old' }), rows, null))?.check).toEqual(['chapters']);
	});

	it('covers audio taken off, audio added, and a move from another host', async () => {
		const removed = await audioChange(st, episode({ audio: 'old' }), episode({ audio: null, _status: 'draft', transcript: 'Hello.' }), null);
		expect(removed).toEqual({ live: { filename: 'seed.m4a', duration: 2712 }, check: [] });
		const added = await audioChange(st, episode({}), episode({ audio: 'new', _status: 'draft' }), null);
		expect(added).toEqual({ live: null, check: [] });
		const moved = await audioChange(st, episode({ audioUrl: 'https://media.oldhost.example/1.mp3', audioDuration: 1418 }), episode({ audio: 'new', _status: 'draft' }), null);
		expect(moved?.live).toEqual({ filename: 'media.oldhost.example', duration: 1418 });
	});
});
