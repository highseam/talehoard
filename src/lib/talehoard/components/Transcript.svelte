<script lang="ts">
	import { isCurrent, play, player } from '../player.svelte';
	import { formatTime } from '../time';
	import type { TranscriptSegment } from '../transcript';
	import type { PlayerEpisode } from '../types';

	let {
		segments,
		episode,
		preview = 10
	}: { segments: TranscriptSegment[]; episode: PlayerEpisode | null; preview?: number } = $props();

	let expanded = $state(false);

	/** The line being spoken, when this episode is the one in the player. */
	const active = $derived.by(() => {
		if (!episode || !isCurrent(episode.slug)) return -1;
		let index = -1;
		for (let i = 0; i < segments.length; i++) {
			const start = segments[i].start;
			if (start !== null && start <= player.currentTime + 0.25) index = i;
		}
		return index;
	});
</script>

<!-- Every line is in the page for search engines and screen readers; the
     preview only limits how much is visible before "Show full transcript". -->
<div class="transcript" class:collapsed={!expanded && segments.length > preview}>
	{#each segments as segment, i (i)}
		<p class="line" class:active={i === active} class:hidden-line={!expanded && i >= preview}>
			{#if segment.start !== null && episode}
				<button
					type="button"
					class="time"
					onclick={() => play(episode, segment.start ?? 0)}
					aria-label="Play from {formatTime(segment.start)}"
				>
					{formatTime(segment.start)}
				</button>
			{:else if segment.start !== null}
				<span class="time">{formatTime(segment.start)}</span>
			{:else}
				<span class="time"></span>
			{/if}
			<span class="text">
				{#if segment.speaker}<strong>{segment.speaker}</strong>{/if}
				{segment.text}
			</span>
		</p>
	{/each}
</div>

{#if segments.length > preview}
	<button type="button" class="more" aria-expanded={expanded} onclick={() => (expanded = !expanded)}>
		{expanded ? 'Show less' : `Show full transcript (${segments.length} lines)`}
	</button>
{/if}

<style>
	.transcript {
		max-width: var(--th-measure);
	}
	.line {
		display: grid;
		grid-template-columns: 3.6em 1fr;
		gap: 12px;
		margin: 0;
		padding: 8px 8px;
		border-radius: 6px;
	}
	.hidden-line {
		display: none;
	}
	.time {
		font-variant-numeric: tabular-nums;
		font-size: 0.82rem;
		font-weight: 600;
		color: var(--th-accent);
		background: none;
		border: 0;
		padding: 3px 0 0;
		text-align: left;
		align-self: start;
	}
	button.time:hover {
		text-decoration: underline;
	}
	strong {
		margin-right: 0.35em;
	}
	.active {
		background: var(--th-accent-soft);
	}
	.more {
		margin-top: 14px;
		padding: 10px 18px;
		border-radius: 999px;
		border: 1px solid var(--th-line);
		background: var(--th-surface);
		font-weight: 600;
		font-size: 0.92rem;
	}
	.more:hover {
		border-color: var(--th-accent);
	}
</style>
