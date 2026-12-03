<script lang="ts">
	import { isCurrent, player, toggle } from '../player.svelte';
	import type { PlayerEpisode } from '../types';

	let {
		episode,
		label,
		quiet = false,
		at
	}: {
		episode: PlayerEpisode;
		/** Text beside the icon. Without it the button is icon-only. */
		label?: string;
		/** Outlined until it is playing: for lists, where a row of filled buttons would shout. */
		quiet?: boolean;
		/** Start from this many seconds in, the first time it is pressed. */
		at?: number;
	} = $props();

	const active = $derived(isCurrent(episode.slug) && player.playing);
</script>

<button
	type="button"
	class="play"
	class:quiet
	class:active
	class:labelled={Boolean(label)}
	aria-label={active ? `Pause ${episode.title}` : `Play ${episode.title}`}
	aria-pressed={active}
	onclick={() => toggle(episode, at)}
>
	<svg viewBox="0 0 24 24" aria-hidden="true">
		{#if active}
			<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />
		{:else}
			<path d="M8 5.2v13.6a.6.6 0 0 0 .92.5l10.6-6.8a.6.6 0 0 0 0-1L8.92 4.7A.6.6 0 0 0 8 5.2z" />
		{/if}
	</svg>
	{#if label}<span>{active ? 'Pause' : label}</span>{/if}
</button>

<style>
	.play {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 10px;
		flex-shrink: 0;
		width: 44px;
		height: 44px;
		padding: 0;
		border: 1px solid var(--th-accent);
		border-radius: var(--th-radius-play);
		background: var(--th-accent);
		color: var(--th-on-accent);
		font-weight: 700;
		-webkit-tap-highlight-color: transparent;
		transition: transform 80ms ease-out;
	}
	.play:active {
		transform: scale(0.96);
	}
	.play svg {
		width: 22px;
		height: 22px;
		fill: currentColor;
	}
	.play:hover {
		filter: brightness(0.92);
	}
	.labelled {
		width: auto;
		height: 52px;
		padding: 0 24px 0 18px;
		border-radius: var(--th-radius-play);
	}
	.quiet {
		width: 40px;
		height: 40px;
		border-color: var(--th-line);
		background: transparent;
		color: var(--th-ink);
	}
	.quiet:hover {
		border-color: var(--th-ink);
		filter: none;
	}
	.quiet svg {
		width: 18px;
		height: 18px;
	}
	/* Fingers need a bigger target than a cursor does. */
	@media (pointer: coarse) {
		.quiet {
			width: 44px;
			height: 44px;
		}
	}
	.quiet.active {
		border-color: var(--th-accent);
		background: var(--th-accent);
		color: var(--th-on-accent);
	}
</style>
