<script lang="ts">
	/**
	 * The persistent player. Mount it once, in the site layout: SvelteKit keeps
	 * layouts alive across client-side navigation, so the audio keeps playing
	 * while the visitor moves between pages.
	 */
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { close, finished, nextRate, player, rememberPosition, restorePreferences, seekBy } from '../player.svelte';
	import { listenMeter, type ListenMeter } from '../listen';
	import { chapterAt, pictureAt } from '../chapters';
	import { closeNowPlaying, openNowPlaying } from '../nowPlaying';
	import type { PlayerDetails } from '../types';
	import NowPlaying from './NowPlaying.svelte';
	import Scrubber from './Scrubber.svelte';

	let audio: HTMLAudioElement | undefined = $state();

	// Follow the play/pause intent. A rejected play() (autoplay policy, a failed
	// load) resets the intent so the button never claims to be playing when it is not.
	$effect(() => {
		if (!audio || !player.episode) return;
		void player.episode.audioUrl;
		if (player.playing) audio.play().catch(() => (player.playing = false));
		else audio.pause();
	});

	$effect(() => {
		if (!audio || player.pendingSeek === null) return;
		audio.currentTime = player.pendingSeek;
		player.currentTime = player.pendingSeek;
		player.pendingSeek = null;
	});

	$effect(() => {
		if (audio) audio.playbackRate = player.rate;
	});

	// Chapters, transcript and neighbouring episodes: fetched once per episode, wherever it was started from.
	$effect(() => {
		const slug = player.episode?.slug;
		if (!slug) return;
		// A preview asks at an address of its own, or Cloudflare may answer with the public's copy.
		fetch(`/episodes/${slug}/player.json${page.data.preview ? '?preview' : ''}`)
			.then((response) => (response.ok ? response.json() : null))
			.then((details: PlayerDetails | null) => {
				if (details && player.episode?.slug === slug) player.details = details;
			})
			.catch(() => {
				// The episode still plays. It has no pictures, and no next or previous.
			});
	});
	const art = $derived(pictureAt(player.details.chapters, player.currentTime)?.url ?? player.episode?.coverUrl ?? null);
	// Have the next picture ready before its moment comes.
	const upcoming = $derived(player.details.chapters.slice(chapterAt(player.details.chapters, player.currentTime) + 1).find((c) => c.image)?.image?.url ?? null);
	$effect(() => {
		if (upcoming) new Image().src = upcoming;
	});

	const open = $derived(Boolean(page.state.nowPlaying && player.episode));

	// Lock-screen and headphone controls.
	$effect(() => {
		const episode = player.episode;
		if (!episode || typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
		navigator.mediaSession.metadata = new MediaMetadata({
			title: episode.title,
			artist: episode.showTitle,
			artwork: art ? [{ src: art }] : []
		});
		navigator.mediaSession.setActionHandler('seekbackward', () => seekBy(-15));
		navigator.mediaSession.setActionHandler('seekforward', () => seekBy(30));
	});

	onMount(() => {
		restorePreferences();
		// Leaving the page mid-episode: note the spot so it resumes next time.
		const remember = () => rememberPosition();
		addEventListener('pagehide', remember);
		return () => removeEventListener('pagehide', remember);
	});

	// Save the position every few seconds of playback, not on every tick.
	let lastSaved = 0;
	let meter: ListenMeter | null = null;
	let meterFor = '';
	function tick() {
		if (!audio) return;
		player.currentTime = audio.currentTime;
		// Only what has played counts as reached, not where a scrub passed through.
		if (!audio.paused && !audio.seeking) player.reached = Math.max(player.reached, audio.currentTime);
		if (Math.abs(audio.currentTime - lastSaved) >= 5) {
			lastSaved = audio.currentTime;
			rememberPosition();
		}
		// Report the play once a minute of this file has been heard.
		const url = player.episode?.audioUrl;
		if (url && url !== meterFor) {
			meterFor = url;
			meter = listenMeter(url);
		}
		meter?.tick(audio.currentTime, audio.duration);
	}

	/**
	 * Keyboard: space or K to play and pause, J or left arrow back 15 seconds,
	 * L or right arrow forward 30, F the full-screen player. Ignored while
	 * typing. Space and the arrows are left to a focused button, link or slider,
	 * which have their own use for them.
	 */
	function shortcuts(event: KeyboardEvent) {
		if (!player.episode || event.metaKey || event.ctrlKey || event.altKey) return;
		const target = event.target as HTMLElement | null;
		if (target?.closest('input:not([type=range], [type=checkbox]), textarea, select, [contenteditable]')) return;
		const key = event.key.toLowerCase();
		if ((key === ' ' || key.startsWith('arrow')) && target?.closest('input, button, a, summary')) return;
		if (key === ' ' || key === 'k') player.playing = !player.playing;
		else if (key === 'j' || key === 'arrowleft') seekBy(-15);
		else if (key === 'l' || key === 'arrowright') seekBy(30);
		else if (key === 'f') open ? closeNowPlaying() : openNowPlaying();
		else return;
		event.preventDefault();
	}

</script>

<svelte:window onkeydown={shortcuts} />

{#if player.episode}
	<div class="spacer" aria-hidden="true"></div>
	<section class="bar" aria-label="Audio player">
		<audio
			bind:this={audio}
			src={player.episode.audioUrl}
			preload="metadata"
			ontimeupdate={tick}
			ondurationchange={() => audio && Number.isFinite(audio.duration) && (player.duration = audio.duration)}
			onplay={() => (player.playing = true)}
			onpause={() => {
				player.playing = false;
				player.loading = false;
				rememberPosition();
			}}
			onwaiting={() => (player.loading = true)}
			onloadstart={() => (player.loading = player.playing)}
			onplaying={() => (player.loading = false)}
			oncanplay={() => (player.loading = false)}
			onended={finished}
		></audio>

		<div class="inner">
			<button type="button" class="expand" onclick={openNowPlaying} aria-label="Open the full-screen player" title="Full screen (F)">
				{#if art}<img class="cover" src={art} alt="" width="48" height="48" />{/if}
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7" /></svg>
			</button>

			<div class="meta">
				<a class="title" href="/episodes/{player.episode.slug}">{player.episode.title}</a>
				<span class="show">{player.episode.showTitle}</span>
			</div>

			<div class="controls">
				<button type="button" class="skip" onclick={() => seekBy(-15)} aria-label="Back 15 seconds">−15</button>
				<button
					type="button"
					class="toggle"
					class:loading={player.loading}
					onclick={() => (player.playing = !player.playing)}
					aria-label={player.playing ? 'Pause' : 'Play'}
					aria-busy={player.loading}
				>
					<svg viewBox="0 0 24 24" aria-hidden="true">
						{#if player.playing}
							<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />
						{:else}
							<path d="M8 5.2v13.6a.6.6 0 0 0 .92.5l10.6-6.8a.6.6 0 0 0 0-1L8.92 4.7A.6.6 0 0 0 8 5.2z" />
						{/if}
					</svg>
				</button>
				<button type="button" class="skip" onclick={() => seekBy(30)} aria-label="Forward 30 seconds">+30</button>
			</div>

			<div class="timeline"><Scrubber /></div>

			<button type="button" class="rate" onclick={nextRate} aria-label="Playback speed, {player.rate} times">
				{player.rate}×
			</button>
			<button type="button" class="close" onclick={close} aria-label="Close player">
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
			</button>
		</div>
	</section>
	{#if open}<NowPlaying />{/if}
{/if}

<style>
	.spacer {
		height: calc(var(--th-player-height) + env(safe-area-inset-bottom, 0px));
	}
	.bar {
		position: fixed;
		inset: auto 0 0 0;
		z-index: 50;
		background: var(--th-player-bg);
		color: var(--th-player-ink);
		border-top: 1px solid color-mix(in srgb, var(--th-player-ink) 14%, transparent);
		/* Clear the home indicator and rounded corners on phones. */
		padding: 0 env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px);
		/* Stays put while pages cross-fade underneath it. */
		view-transition-name: th-player;
	}
	.inner {
		max-width: 1180px;
		margin: 0 auto;
		min-height: var(--th-player-height);
		padding: 10px 20px;
		display: grid;
		grid-template-columns: auto minmax(120px, 1.1fr) auto minmax(180px, 2fr) auto auto;
		align-items: center;
		gap: 16px;
	}
	.cover {
		border-radius: var(--th-radius-art);
		display: block;
		object-fit: cover;
	}
	.expand {
		position: relative;
		min-width: 44px;
		min-height: 44px;
	}
	.expand svg {
		position: absolute;
		right: -4px;
		bottom: -4px;
		width: 20px;
		height: 20px;
		padding: 3px;
		border-radius: 3px;
		background: var(--th-player-bg);
		fill: none;
		stroke: currentColor;
		stroke-width: 2.4;
	}
	.expand:hover svg {
		background: var(--th-player-ink);
		color: var(--th-player-bg);
	}
	.meta {
		min-width: 0;
		display: flex;
		flex-direction: column;
		line-height: 1.3;
	}
	.title {
		font-weight: 600;
		font-size: 0.92rem;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		text-decoration: none;
	}
	.title:hover {
		text-decoration: underline;
	}
	.show {
		font-size: 0.78rem;
		color: var(--th-player-muted);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.controls {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	button {
		background: none;
		border: 0;
		padding: 0;
	}
	.skip,
	.rate {
		min-width: 44px;
		height: 36px;
		border-radius: var(--th-radius-play);
		font-size: 0.8rem;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		color: var(--th-player-muted);
	}
	.skip:hover,
	.rate:hover,
	.close:hover {
		color: var(--th-player-ink);
		background: color-mix(in srgb, var(--th-player-ink) 12%, transparent);
	}
	.toggle {
		width: 44px;
		height: 44px;
		border-radius: var(--th-radius-play);
		background: var(--th-player-ink);
		color: var(--th-player-bg);
		display: grid;
		place-items: center;
	}
	.toggle svg {
		width: 24px;
		height: 24px;
		fill: currentColor;
	}
	.toggle {
		position: relative;
		transition: transform 80ms ease-out;
	}
	.toggle:active {
		transform: scale(0.94);
	}
	/* Buffering: a ring turns around the button until audio arrives. */
	.toggle.loading::after {
		content: '';
		position: absolute;
		inset: -4px;
		border-radius: inherit;
		border: 2px solid color-mix(in srgb, var(--th-player-ink) 25%, transparent);
		border-top-color: var(--th-player-accent);
		animation: th-spin 0.8s linear infinite;
	}
	@keyframes th-spin {
		to {
			transform: rotate(360deg);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.toggle.loading::after {
			animation: none;
		}
	}
	.timeline {
		min-width: 0;
	}
	.close {
		width: 36px;
		height: 36px;
		border-radius: var(--th-radius-play);
		display: grid;
		place-items: center;
		color: var(--th-player-muted);
	}
	.close svg {
		width: 18px;
		height: 18px;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
	}

	@media (max-width: 760px) {
		.spacer {
			height: calc(112px + env(safe-area-inset-bottom, 0px));
		}
		.inner {
			grid-template-columns: auto minmax(0, 1fr) auto auto;
			grid-template-areas: 'cover meta controls close' 'timeline timeline timeline rate';
			gap: 8px 12px;
			padding: 10px 14px;
		}
		.expand {
			grid-area: cover;
		}
		.cover {
			width: 40px;
			height: 40px;
		}
		.meta {
			grid-area: meta;
		}
		.controls {
			grid-area: controls;
		}
		.timeline {
			grid-area: timeline;
		}
		.rate {
			grid-area: rate;
		}
		.close {
			grid-area: close;
		}
		.skip {
			min-width: 38px;
		}
	}
</style>
