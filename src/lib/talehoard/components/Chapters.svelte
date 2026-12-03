<script lang="ts">
	import { isCurrent, play, player } from '../player.svelte';
	import { formatTime } from '../time';
	import type { ChapterView, PlayerEpisode } from '../types';

	let { chapters, episode }: { chapters: ChapterView[]; episode: PlayerEpisode | null } = $props();

	/** Index of the chapter being played, when this episode is the one in the player. */
	const active = $derived.by(() => {
		if (!episode || !isCurrent(episode.slug)) return -1;
		let index = -1;
		for (let i = 0; i < chapters.length; i++) if (chapters[i].start <= player.currentTime + 0.25) index = i;
		return index;
	});
</script>

<ol class="chapters">
	{#each chapters as chapter, i (chapter.start)}
		<li class:active={i === active}>
			{#if episode}
				<button type="button" onclick={() => play(episode, chapter.start)} aria-current={i === active ? 'true' : undefined}>
					<span class="time">{formatTime(chapter.start)}</span>
					<span class="title">{chapter.title}</span>
				</button>
			{:else}
				<span class="row">
					<span class="time">{formatTime(chapter.start)}</span>
					<span class="title">{chapter.title}</span>
				</span>
			{/if}
		</li>
	{/each}
</ol>

<style>
	.chapters {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li + li {
		border-top: 1px solid var(--th-line);
	}
	button,
	.row {
		display: grid;
		grid-template-columns: 3.4em 1fr;
		gap: 10px;
		width: 100%;
		padding: 10px 8px;
		background: none;
		border: 0;
		border-radius: 6px;
		text-align: left;
	}
	button:hover {
		background: var(--th-accent-soft);
	}
	.time {
		font-variant-numeric: tabular-nums;
		font-size: 0.85rem;
		color: var(--th-accent);
		font-weight: 600;
		padding-top: 2px;
	}
	.active button {
		background: var(--th-accent-soft);
	}
	.active .title {
		font-weight: 600;
	}
</style>
