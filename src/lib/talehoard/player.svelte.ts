/**
 * Player state, shared by the persistent player bar and every play button,
 * chapter and transcript line on the site. The <audio> element itself lives
 * in Player.svelte, mounted once in the site layout so playback carries on
 * across page navigation.
 */
import type { PlayerEpisode } from './types';

export const RATES = [1, 1.25, 1.5, 2, 0.75];

export const player = $state({
	episode: null as PlayerEpisode | null,
	playing: false,
	currentTime: 0,
	duration: 0,
	rate: 1,
	/** A seek the audio element should apply as soon as it can. */
	pendingSeek: null as number | null
});

export function isCurrent(slug: string): boolean {
	return player.episode?.slug === slug;
}

/** Start an episode, optionally from a timestamp. Resumes if it is already loaded. */
export function play(episode: PlayerEpisode, at?: number): void {
	if (!isCurrent(episode.slug)) {
		player.episode = episode;
		player.currentTime = at ?? 0;
		player.duration = episode.duration ?? 0;
	}
	if (at !== undefined) player.pendingSeek = at;
	player.playing = true;
}

export function toggle(episode: PlayerEpisode): void {
	if (isCurrent(episode.slug) && player.playing) player.playing = false;
	else play(episode);
}

export function seekBy(seconds: number): void {
	if (!player.episode) return;
	const limit = player.duration || Number.MAX_SAFE_INTEGER;
	player.pendingSeek = Math.min(Math.max(0, player.currentTime + seconds), limit);
}

export function nextRate(): void {
	player.rate = RATES[(RATES.indexOf(player.rate) + 1) % RATES.length];
}

export function close(): void {
	player.playing = false;
	player.episode = null;
	player.currentTime = 0;
	player.duration = 0;
}
