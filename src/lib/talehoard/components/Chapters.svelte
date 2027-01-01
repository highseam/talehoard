<script lang="ts">
	import { isCurrent, play, player } from '../player.svelte';
	import { chapterAt, named } from '../chapters';
	import { formatTime } from '../time';
	import type { ChapterView, PlayerEpisode } from '../types';

	let { chapters: all, episode }: { chapters: ChapterView[]; episode: PlayerEpisode | null } = $props();
	const chapters = $derived(named(all));

	/** Index of the chapter being played, when this episode is the one in the player. */
	const active = $derived.by(() => {
		if (!episode || !isCurrent(episode.slug)) return -1;
		return chapterAt(chapters, player.currentTime);
	});
</script>

<ol class="chapters">
	{#each chapters as chapter, i (chapter.start)}
		<li class:active={i === active}>
			{#if episode}
				<button type="button" onclick={() => play(episode, chapter.start)} aria-current={i === active ? 'true' : undefined}>
					<span class="time th-num">{formatTime(chapter.start)}</span>
					<span class="title">{chapter.title}</span>
				</button>
			{:else}
				<span class="item">
					<span class="time th-num">{formatTime(chapter.start)}</span>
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
		border-bottom: 1px solid var(--th-line);
	}
	li {
		border-top: 1px solid var(--th-line);
		/* The marker bar: transparent until this chapter is playing. */
		box-shadow: inset 3px 0 0 transparent;
	}
	button,
	.item {
		display: grid;
		grid-template-columns: 3.6em 1fr;
		gap: 10px;
		width: 100%;
		padding: 11px 10px 11px 14px;
		background: none;
		border: 0;
		text-align: left;
		line-height: 1.4;
	}
	button:hover {
		background: var(--th-surface);
	}
	.time {
		color: var(--th-muted);
		font-size: var(--th-size-small);
		padding-top: 2px;
	}
	.active {
		background: var(--th-mark);
		box-shadow: inset 3px 0 0 var(--th-accent);
	}
	.active .title {
		font-weight: 700;
	}
	.active .time {
		color: var(--th-ink);
	}
</style>
