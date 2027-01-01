<script lang="ts">
	/**
	 * The storybook: for an episode whose chapters have pictures. One large
	 * picture that changes with the scene, the chapter's name and the line being
	 * spoken. Pictures further on than the listener has got are not shown, or
	 * they would give the story away.
	 */
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';
	import PlayButton from './PlayButton.svelte';
	import { chapterAt, pictureAt } from '../chapters';
	import { isCurrent, play, player } from '../player.svelte';
	import { reachedPosition, resumePosition } from '../playerStore';
	import type { TranscriptSegment } from '../transcript';
	import type { ChapterView, PlayerEpisode } from '../types';

	let {
		chapters,
		segments,
		episode,
		cover
	}: { chapters: ChapterView[]; segments: TranscriptSegment[]; episode: PlayerEpisode; cover: string | null } = $props();

	// Where an earlier visit left off. Only the browser knows, so the page arrives showing the cover.
	let left = $state(0);
	let before = $state(0);
	let calm = $state(false);
	onMount(() => {
		left = resumePosition(episode.slug, episode.duration) ?? 0;
		before = reachedPosition(episode.slug);
		calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
	});

	const here = $derived(isCurrent(episode.slug));
	const time = $derived(here ? player.currentTime : left);
	const started = $derived(here || left > 0);
	const reached = $derived(Math.max(before, left, here ? player.reached : 0, here ? player.currentTime : 0));
	const index = $derived(started ? chapterAt(chapters, time) : -1);
	const picture = $derived((started ? pictureAt(chapters, time) : null) ?? (cover ? { url: cover, alt: '' } : null));
	const line = $derived.by(() => {
		if (!started) return null;
		let found: TranscriptSegment | null = null;
		for (const segment of segments) if (segment.start !== null && segment.start <= time + 0.25) found = segment;
		return found;
	});

	let full = $state(false);
	$effect(() => {
		if (!full) return;
		const was = document.documentElement.style.overflow;
		document.documentElement.style.overflow = 'hidden';
		return () => {
			document.documentElement.style.overflow = was;
		};
	});
</script>

<svelte:window onkeydown={(event) => event.key === 'Escape' && (full = false)} />

<section class="story" class:full class:with-player={Boolean(player.episode)} aria-label="Storybook">
	<div class="picture">
		{#if picture}
			{#key picture.url}
				<img src={picture.url} alt={picture.alt} in:fade={{ duration: calm ? 0 : 700 }} out:fade={{ delay: calm ? 0 : 700, duration: 0 }} />
			{/key}
		{/if}
	</div>

	<div class="page">
		<div class="words">
			{#if index >= 0}
				<h2 class="th-display">{chapters[index].title}</h2>
				{#if line}
					<p class="line">{#if line.speaker}<strong>{line.speaker}</strong>{/if} {line.text}</p>
				{/if}
			{:else}
				<h2 class="th-display">A picture for every scene</h2>
				<p class="line">Press play, and the pictures turn with the story.</p>
			{/if}
		</div>
		<div class="tools">
			<!-- The page has a play button above, and the bar has one once it is playing. -->
			{#if full && !here}<PlayButton {episode} label={started ? 'Carry on' : 'Play'} />{/if}
			<button type="button" class="th-button" aria-pressed={full} onclick={() => (full = !full)}>{full ? 'Close storybook' : 'Fill the screen'}</button>
		</div>
		<ol class="strip" aria-label="Scenes so far">
			{#each chapters as chapter, i (chapter.start)}
				{#if chapter.image}
					<li>
						{#if chapter.start <= reached && started}
							<button type="button" class:now={i === index} aria-label="Play from {chapter.title}" title={chapter.title} onclick={() => play(episode, chapter.start)}>
								<img src={chapter.image.url} alt="" loading="lazy" />
							</button>
						{:else}
							<span class="later" aria-hidden="true"></span>
						{/if}
					</li>
				{/if}
			{/each}
		</ol>
	</div>
</section>

<style>
	.story {
		display: grid;
		grid-template-columns: minmax(0, 34rem) minmax(0, 1fr);
		gap: 40px;
		margin-top: 44px;
	}
	.picture {
		position: relative;
		aspect-ratio: 1;
		overflow: hidden;
		border-radius: var(--th-radius-art);
		background: var(--th-surface);
	}
	/* Stacked, so one picture fades into the next instead of through a gap. */
	.picture img {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.page {
		display: flex;
		flex-direction: column;
		gap: 24px;
		min-width: 0;
	}
	.words {
		flex: 1;
	}
	h2 {
		font-size: var(--th-size-feature);
	}
	.line {
		margin: 16px 0 0;
		max-width: 40ch;
		font-size: 1.15em;
		line-height: 1.5;
	}
	.line strong {
		margin-right: 0.3em;
	}
	.tools {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 12px;
	}
	.tools .th-button {
		min-height: 52px;
	}
	.strip {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(44px, 1fr));
		gap: 6px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.strip button,
	.later {
		display: block;
		width: 100%;
		aspect-ratio: 1;
		padding: 0;
		border: 0;
		border-radius: var(--th-radius);
		background: var(--th-surface);
		overflow: hidden;
	}
	.strip img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.strip .now {
		box-shadow: 0 0 0 3px var(--th-accent);
	}

	.full {
		position: fixed;
		inset: 0;
		z-index: 40;
		margin: 0;
		padding: 24px max(24px, env(safe-area-inset-right, 0px)) 24px max(24px, env(safe-area-inset-left, 0px));
		background: var(--th-bg);
		grid-template-columns: auto minmax(0, 1fr);
		overflow: auto;
	}
	.full.with-player {
		bottom: calc(var(--th-player-height) + env(safe-area-inset-bottom, 0px));
	}
	.full .picture {
		height: 100%;
		max-width: 62vw;
	}
	.full .line {
		font-size: 1.4em;
	}

	@media (max-width: 760px) {
		.story {
			grid-template-columns: minmax(0, 1fr);
			gap: 18px;
			margin-top: 32px;
		}
		/* Room for a long line, so the page below does not jump as they change. */
		.words {
			flex: none;
			min-height: 13.5em;
		}
		.line {
			margin-top: 10px;
		}
		.full {
			display: flex;
			flex-direction: column;
			margin: 0;
			padding: calc(12px + env(safe-area-inset-top, 0px)) 14px 14px;
		}
		.full.with-player {
			bottom: calc(112px + env(safe-area-inset-bottom, 0px));
		}
		.full .picture {
			flex: none;
			width: min(100%, 52vh);
			height: auto;
			max-width: none;
			margin: 0 auto;
		}
		.full .line {
			font-size: 1.15em;
		}
		.full .strip {
			display: none;
		}
		.full .words {
			flex: 1;
			min-height: 0;
		}
	}
</style>
