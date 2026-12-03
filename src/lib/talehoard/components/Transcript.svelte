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
<div class="transcript">
	{#each segments as segment, i (i)}
		<p class="line" class:active={i === active} class:folded={!expanded && i >= preview}>
			{#if segment.start !== null && episode}
				<button
					type="button"
					class="time th-num"
					onclick={() => play(episode, segment.start ?? 0)}
					aria-label="Play from {formatTime(segment.start)}"
				>
					{formatTime(segment.start)}
				</button>
			{:else if segment.start !== null}
				<span class="time th-num">{formatTime(segment.start)}</span>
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
	<button type="button" class="th-button more" aria-expanded={expanded} onclick={() => (expanded = !expanded)}>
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
		padding: 8px 10px 8px 14px;
		box-shadow: inset 3px 0 0 transparent;
	}
	.folded {
		display: none;
	}
	.time {
		color: var(--th-muted);
		font-size: var(--th-size-small);
		background: none;
		border: 0;
		padding: 0.2em 0 0;
		text-align: left;
		align-self: start;
	}
	button.time:hover {
		color: var(--th-ink);
		text-decoration: underline;
	}
	strong {
		margin-right: 0.4em;
	}
	.active {
		background: var(--th-mark);
		box-shadow: inset 3px 0 0 var(--th-accent);
	}
	.active .time {
		color: var(--th-ink);
	}
	.more {
		margin-top: 16px;
	}
</style>
