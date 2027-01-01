/**
 * Player state, shared by the persistent player bar and every play button,
 * chapter and transcript line on the site. The <audio> element itself lives
 * in Player.svelte, mounted once in the site layout so playback carries on
 * across page navigation.
 */
import { clearPosition, reachedPosition, resumePosition, savedRate, savePosition, saveRate, saveReached } from './playerStore';
import type { PlayerEpisode } from './types';

export const RATES = [1, 1.25, 1.5, 2, 0.75];

export const player = $state({
	episode: null as PlayerEpisode | null,
	playing: false,
	/** True while the browser is fetching enough audio to play. */
	loading: false,
	currentTime: 0,
	duration: 0,
	rate: 1,
	/** A seek the audio element should apply as soon as it can. */
	pendingSeek: null as number | null,
	/** The furthest point heard of this episode, now or on an earlier visit. */
	reached: 0,
	/** Chapter pictures of the episode playing, for the lock screen and the bar. */
	pictures: [] as { start: number; image?: string }[]
});

export function isCurrent(slug: string): boolean {
	return player.episode?.slug === slug;
}

/**
 * Start an episode. With `at`, from that timestamp; without, from wherever
 * the listener left it last time. Resumes if it is already loaded.
 */
export function play(episode: PlayerEpisode, at?: number): void {
	if (!isCurrent(episode.slug)) {
		// Switching episodes: note where the one being left was up to.
		rememberPosition();
		const start = at ?? resumePosition(episode.slug, episode.duration) ?? 0;
		player.episode = episode;
		player.pictures = [];
		player.reached = reachedPosition(episode.slug);
		player.currentTime = start;
		player.duration = episode.duration ?? 0;
		if (start > 0) player.pendingSeek = start;
	} else if (at !== undefined) {
		player.pendingSeek = at;
	}
	player.playing = true;
}

export function toggle(episode: PlayerEpisode, at?: number): void {
	if (isCurrent(episode.slug) && player.playing) player.playing = false;
	else play(episode, isCurrent(episode.slug) ? undefined : at);
}

export function seekBy(seconds: number): void {
	if (!player.episode) return;
	const limit = player.duration || Number.MAX_SAFE_INTEGER;
	player.pendingSeek = Math.min(Math.max(0, player.currentTime + seconds), limit);
}

export function nextRate(): void {
	player.rate = RATES[(RATES.indexOf(player.rate) + 1) % RATES.length];
	saveRate(player.rate);
}

/** Bring back the listener's preferred speed. Called once, in the browser. */
export function restorePreferences(): void {
	player.rate = savedRate(RATES) ?? player.rate;
}

/** Remember where the current episode is up to. */
export function rememberPosition(): void {
	if (player.episode && player.currentTime > 0) {
		savePosition(player.episode.slug, player.currentTime);
		saveReached(player.episode.slug, player.reached);
	}
}

/** The episode played to the end: next time it should start from the top. */
export function finished(): void {
	if (player.episode) {
		saveReached(player.episode.slug, player.reached);
		clearPosition(player.episode.slug);
	}
	player.playing = false;
}

export function close(): void {
	rememberPosition();
	player.playing = false;
	player.loading = false;
	player.episode = null;
	player.currentTime = 0;
	player.duration = 0;
}
