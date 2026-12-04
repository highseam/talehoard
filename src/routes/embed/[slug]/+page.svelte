<script lang="ts">
	/**
	 * The embeddable player: a self-contained page meant for an <iframe> on
	 * another site. It has its own audio element and does not share state with
	 * the main site's player.
	 */
	import '$lib/talehoard/themes/index.css';
	import { accentStyle } from '$lib/talehoard/themes';
	import { listenMeter, type ListenMeter } from '$lib/talehoard/listen';
	import { formatTime } from '$lib/talehoard/time';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	let audio: HTMLAudioElement | undefined = $state();
	let playing = $state(false);
	let current = $state(0);
	let duration = $state(0);
	const total = $derived(duration || data.episode.audio.duration || 0);

	// Report the play once a minute has been heard, so it counts as a download.
	let meter: ListenMeter | null | undefined;
	function tick() {
		if (!audio) return;
		current = audio.currentTime;
		if (meter === undefined) meter = listenMeter(data.episode.audio.path);
		meter?.tick(audio.currentTime, audio.duration);
	}

	function toggle() {
		if (!audio) return;
		if (audio.paused) audio.play().catch(() => (playing = false));
		else audio.pause();
	}
</script>

<svelte:head>
	<title>{data.episode.title} | {data.showTitle}</title>
	<meta name="robots" content="noindex" />
	<link rel="canonical" href="{data.origin}/episodes/{data.episode.slug}" />
</svelte:head>

<div class="th-embed" data-theme={data.theme} data-scheme={data.scheme} style={accentStyle(data.accent)}>
	<audio
		bind:this={audio}
		src={data.episode.audio.path}
		preload="none"
		ontimeupdate={tick}
		ondurationchange={() => audio && Number.isFinite(audio.duration) && (duration = audio.duration)}
		onplay={() => (playing = true)}
		onpause={() => (playing = false)}
		onended={() => (playing = false)}
	></audio>

	<div class="card">
		{#if data.coverUrl}<img src={data.coverUrl} alt="" width="120" height="120" />{/if}
		<div class="body">
			<p class="show">{data.showTitle}</p>
			<h1>
				<a href="{data.origin}/episodes/{data.episode.slug}" target="_blank" rel="noopener">{data.episode.title}</a>
			</h1>
			<div class="row">
				<button type="button" onclick={toggle} aria-label={playing ? 'Pause' : 'Play'}>
					<svg viewBox="0 0 24 24" aria-hidden="true">
						{#if playing}
							<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />
						{:else}
							<path d="M8 5.2v13.6a.6.6 0 0 0 .92.5l10.6-6.8a.6.6 0 0 0 0-1L8.92 4.7A.6.6 0 0 0 8 5.2z" />
						{/if}
					</svg>
				</button>
				<span class="time">{formatTime(current)}</span>
				<input
					type="range"
					min="0"
					max={total || 1}
					step="1"
					value={current}
					style:accent-color="var(--th-player-accent)"
					aria-label="Position"
					aria-valuetext="{formatTime(current)} of {formatTime(total)}"
					onchange={(event) => audio && (audio.currentTime = Number(event.currentTarget.value))}
				/>
				<span class="time">{formatTime(total)}</span>
			</div>
		</div>
	</div>
</div>

<style>
	:global(body) {
		margin: 0;
	}
	.th-embed {
		background: transparent;
	}
	.card {
		display: flex;
		gap: 16px;
		align-items: center;
		padding: 14px;
		background: var(--th-player-bg);
		color: var(--th-player-ink);
		border-radius: var(--th-radius);
		min-height: 148px;
	}
	img {
		width: 120px;
		height: 120px;
		border-radius: var(--th-radius-art);
		object-fit: cover;
		flex-shrink: 0;
	}
	.body {
		min-width: 0;
		flex: 1;
	}
	.show {
		margin: 0;
		font-size: 0.8125rem;
		color: var(--th-player-muted);
	}
	h1 {
		font-family: var(--th-font-display);
		font-weight: var(--th-display-weight);
		font-stretch: var(--th-display-stretch);
		text-transform: var(--th-display-transform);
		letter-spacing: var(--th-display-tracking);
		line-height: 1.2;
		font-size: 1.15rem;
		margin: 4px 0 14px;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	h1 a {
		color: inherit;
		text-decoration: none;
	}
	h1 a:hover {
		text-decoration: underline;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	button {
		width: 44px;
		height: 44px;
		border-radius: var(--th-radius-play);
		border: 0;
		background: var(--th-player-ink);
		color: var(--th-player-bg);
		display: grid;
		place-items: center;
		flex-shrink: 0;
	}
	button svg {
		width: 24px;
		height: 24px;
		fill: currentColor;
	}
	.time {
		font-size: 0.78rem;
		font-variant-numeric: tabular-nums;
		color: var(--th-player-muted);
		min-width: 2.8em;
		text-align: center;
	}
	input[type='range'] {
		flex: 1;
		min-width: 0;
	}
	@media (max-width: 420px) {
		img {
			width: 72px;
			height: 72px;
		}
	}
</style>
