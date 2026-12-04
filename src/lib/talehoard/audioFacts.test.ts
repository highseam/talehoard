import { describe, expect, it } from 'vitest';
import type { Doc } from 'highseam/core/types.js';
import { averageBitrate, episodeAudioFacts } from './audioFacts';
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
