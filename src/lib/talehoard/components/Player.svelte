<script lang="ts">
	/**
	 * The persistent player. Mount it once, in the site layout: SvelteKit keeps
	 * layouts alive across client-side navigation, so the audio keeps playing
	 * while the visitor moves between pages.
	 */
	import { close, nextRate, player, seekBy } from '../player.svelte';
	import { formatTime } from '../time';

	let audio: HTMLAudioElement | undefined = $state();
	let scrubbing = $state(false);
	let scrubValue = $state(0);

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

	// Lock-screen and headphone controls.
	$effect(() => {
		const episode = player.episode;
		if (!episode || typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
		navigator.mediaSession.metadata = new MediaMetadata({
			title: episode.title,
			artist: episode.showTitle,
			artwork: episode.coverUrl ? [{ src: episode.coverUrl }] : []
		});
		navigator.mediaSession.setActionHandler('seekbackward', () => seekBy(-15));
		navigator.mediaSession.setActionHandler('seekforward', () => seekBy(30));
	});

	const shown = $derived(scrubbing ? scrubValue : player.currentTime);
	const total = $derived(player.duration || player.episode?.duration || 0);
</script>

{#if player.episode}
	<div class="spacer" aria-hidden="true"></div>
	<section class="bar" aria-label="Audio player">
		<audio
			bind:this={audio}
			src={player.episode.audioUrl}
			preload="metadata"
			ontimeupdate={() => audio && (player.currentTime = audio.currentTime)}
			ondurationchange={() => audio && Number.isFinite(audio.duration) && (player.duration = audio.duration)}
			onplay={() => (player.playing = true)}
			onpause={() => (player.playing = false)}
			onended={() => (player.playing = false)}
		></audio>

		<div class="inner">
			{#if player.episode.coverUrl}
				<img class="cover" src={player.episode.coverUrl} alt="" width="48" height="48" />
			{/if}

			<div class="meta">
				<a class="title" href="/episodes/{player.episode.slug}">{player.episode.title}</a>
				<span class="show">{player.episode.showTitle}</span>
			</div>

			<div class="controls">
				<button type="button" class="skip" onclick={() => seekBy(-15)} aria-label="Back 15 seconds">−15</button>
				<button
					type="button"
					class="toggle"
					onclick={() => (player.playing = !player.playing)}
					aria-label={player.playing ? 'Pause' : 'Play'}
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

			<div class="timeline">
				<span class="time">{formatTime(shown)}</span>
				<input
					type="range"
					min="0"
					max={total || 1}
					step="1"
					value={shown}
					style:--p="{total ? Math.min(100, (shown / total) * 100) : 0}%"
					aria-label="Position"
					aria-valuetext="{formatTime(shown)} of {formatTime(total)}"
					oninput={(event) => {
						scrubbing = true;
						scrubValue = Number(event.currentTarget.value);
					}}
					onchange={(event) => {
						player.pendingSeek = Number(event.currentTarget.value);
						scrubbing = false;
					}}
				/>
				<span class="time">{formatTime(total)}</span>
			</div>

			<button type="button" class="rate" onclick={nextRate} aria-label="Playback speed, {player.rate} times">
				{player.rate}×
			</button>
			<button type="button" class="close" onclick={close} aria-label="Close player">
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
			</button>
		</div>
	</section>
{/if}

<style>
	.spacer {
		height: var(--th-player-height);
	}
	.bar {
		position: fixed;
		inset: auto 0 0 0;
		z-index: 50;
		background: var(--th-player-bg);
		color: var(--th-player-ink);
		border-top: 1px solid color-mix(in srgb, var(--th-player-ink) 14%, transparent);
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
	.timeline {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
	}
	.time {
		font-size: 0.78rem;
		font-variant-numeric: tabular-nums;
		color: var(--th-player-muted);
		min-width: 3.2em;
		text-align: center;
	}
	input[type='range'] {
		flex: 1;
		min-width: 0;
		height: 20px;
		margin: 0;
		appearance: none;
		-webkit-appearance: none;
		background: transparent;
		cursor: pointer;
		--track: linear-gradient(
			to right,
			var(--th-player-accent) var(--p, 0%),
			color-mix(in srgb, var(--th-player-ink) 28%, transparent) var(--p, 0%)
		);
	}
	input[type='range']::-webkit-slider-runnable-track {
		height: 4px;
		border-radius: 2px;
		background: var(--track);
	}
	input[type='range']::-moz-range-track {
		height: 4px;
		border-radius: 2px;
		background: var(--track);
	}
	input[type='range']::-webkit-slider-thumb {
		-webkit-appearance: none;
		width: 12px;
		height: 12px;
		margin-top: -4px;
		border-radius: 50%;
		background: var(--th-player-ink);
	}
	input[type='range']::-moz-range-thumb {
		width: 12px;
		height: 12px;
		border: 0;
		border-radius: 50%;
		background: var(--th-player-ink);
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
			height: 112px;
		}
		.inner {
			grid-template-columns: auto minmax(0, 1fr) auto auto;
			grid-template-areas: 'cover meta controls close' 'timeline timeline timeline rate';
			gap: 8px 12px;
			padding: 10px 14px;
		}
		.cover {
			grid-area: cover;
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
