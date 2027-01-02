<script lang="ts">
	/**
	 * The storybook: for an episode whose chapters have pictures. One large
	 * picture that changes with the scene, the chapter's name and the line being
	 * spoken. Pictures further on than the listener has got are not shown, or
	 * they would give the story away.
	 */
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';
	import { captions, roomFor } from '../captions';
	import { chapterAt, comingUp, fadeAt, named, pictureAt } from '../chapters';
	import { openNowPlaying } from '../nowPlaying';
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
	const scenes = $derived(named(chapters));
	const index = $derived(started ? chapterAt(scenes, time) : -1);
	const pictures = $derived(chapters.filter((chapter) => chapter.image));
	const shown = $derived(started ? chapterAt(pictures, time) : -1);
	const picture = $derived((started ? pictureAt(chapters, time) : null) ?? (cover ? { url: cover, alt: '' } : null));
	const turn = $derived(calm ? 0 : fadeAt(chapters, time));
	// Fetched ahead while it plays, so a quick change of picture never waits for the network. Nothing is shown early.
	const ahead = $derived(here && player.playing ? comingUp(chapters, time).map((image) => image.url).join('\n') : '');
	$effect(() => {
		for (const url of ahead.split('\n')) if (url) new Image().src = url;
	});
	let wide = $state(0);
	let words: HTMLElement | undefined = $state();
	const limit = $derived(wide && words ? roomFor(Math.min(wide, 480), parseFloat(getComputedStyle(words).fontSize) * 1.15, 4) : 120);
	const pages = $derived(captions(segments, limit));
	const line = $derived(started ? (pages[chapterAt(pages, time)] ?? null) : null);

	/** The same pictures, filling the screen. Starts the episode if something else, or nothing, is playing. */
	function fill() {
		if (!here) play(episode);
		openNowPlaying();
	}
</script>

<section class="story" aria-label="Storybook">
	<div class="picture">
		{#if picture}
			{#key picture.url}
				<img src={picture.url} alt={picture.alt} in:fade={{ duration: turn }} out:fade={{ delay: turn, duration: 0 }} />
			{/key}
		{/if}
	</div>

	<div class="page">
		<div class="words" bind:this={words} bind:clientWidth={wide}>
			{#if index >= 0}
				<h2 class="th-display">{scenes[index].title}</h2>
				{#if line}
					<p class="line">{#if line.speaker}<strong>{line.speaker}</strong>{/if} {line.text}</p>
				{/if}
			{:else}
				<h2 class="th-display">A picture for every scene</h2>
				<p class="line">Press play, and the pictures turn with the story.</p>
			{/if}
		</div>
		<div class="tools">
			<button type="button" class="th-button" onclick={fill}>Fill the screen</button>
		</div>
		<ol class="strip" aria-label="Scenes so far">
			{#each pictures as item, i (item.start)}
				<li>
					{#if item.start <= reached && started}
						<button type="button" class:now={i === shown} aria-label="Play from {item.image?.alt || item.title}" title={item.title || undefined} onclick={() => play(episode, item.start)}>
							<img src={item.image?.url} alt="" loading="lazy" />
						</button>
					{:else}
						<span class="later" aria-hidden="true"></span>
					{/if}
				</li>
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

	@media (max-width: 760px) {
		.story {
			grid-template-columns: minmax(0, 1fr);
			gap: 18px;
			margin-top: 32px;
		}
		/* Room for a full page of text, so the page below does not jump as they turn. */
		.words {
			flex: none;
			min-height: 11em;
		}
		.line {
			margin-top: 10px;
		}
	}
</style>
