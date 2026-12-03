<script lang="ts">
	import { isCurrent, player, toggle } from '../player.svelte';
	import type { PlayerEpisode } from '../types';

	let {
		episode,
		size = 'md',
		label
	}: { episode: PlayerEpisode; size?: 'sm' | 'md' | 'lg'; label?: string } = $props();

	const active = $derived(isCurrent(episode.slug) && player.playing);
</script>

<button
	type="button"
	class="play {size}"
	class:with-label={Boolean(label)}
	aria-label={active ? `Pause ${episode.title}` : `Play ${episode.title}`}
	aria-pressed={active}
	onclick={() => toggle(episode)}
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
		border: 0;
		border-radius: 999px;
		background: var(--th-accent);
		color: var(--th-on-accent);
		font-weight: 600;
		transition: transform 0.12s ease, filter 0.12s ease;
	}
	.play:hover {
		filter: brightness(1.08);
	}
	.play:active {
		transform: scale(0.96);
	}
	.play svg {
		fill: currentColor;
	}
	.sm {
		width: 40px;
		height: 40px;
	}
	.sm svg {
		width: 20px;
		height: 20px;
	}
	.md {
		width: 52px;
		height: 52px;
	}
	.md svg {
		width: 26px;
		height: 26px;
	}
	.lg {
		height: 56px;
		min-width: 56px;
	}
	.lg svg {
		width: 28px;
		height: 28px;
	}
	.with-label {
		width: auto;
		padding: 0 26px 0 20px;
	}
</style>
