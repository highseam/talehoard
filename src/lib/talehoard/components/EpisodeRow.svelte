<script lang="ts">
	/**
	 * One line of the episode list, laid out like a track listing: number,
	 * play, title, date, running time. The thumbnail appears only when an
	 * episode has artwork of its own, so a show that reuses its cover does not
	 * get a column of identical pictures.
	 *
	 * A list where some episodes have a picture and some do not passes `art`:
	 * the picture to stand in for the missing ones (the show's cover), or an
	 * empty string to keep the space when there is none. Without it the titles
	 * of such a list start at two different places.
	 */
	import PlayButton from './PlayButton.svelte';
	import { isCurrent, player } from '../player.svelte';
	import { formatDate, formatTime } from '../time';
	import type { EpisodeView, PlayerEpisode } from '../types';

	let {
		episode,
		playable,
		locale = 'en',
		zone = 'UTC',
		art = null,
		fits = null
	}: { episode: EpisodeView; playable: PlayerEpisode | null; locale?: string; zone?: string; art?: string | null; /** Where a bonus episode belongs. */ fits?: string | null } = $props();

	const current = $derived(isCurrent(episode.slug));
</script>

<li class="row">
	<span class="number th-num th-muted" aria-hidden="true">
		{#if current}
			<span class="bars" class:moving={player.playing}><i></i><i></i><i></i></span>
		{:else}
			{episode.number ?? ''}
		{/if}
	</span>
	<span class="action">
		{#if playable}<PlayButton episode={playable} quiet />{/if}
	</span>
	<div class="body">
		{#if episode.coverUrl || art}
			<img class="art" src={episode.coverUrl ?? art} alt="" width="56" height="56" loading="lazy" />
		{:else if art !== null}
			<span class="art gap" aria-hidden="true"></span>
		{/if}
		<div class="text">
			<h3 class="th-display title"><a href="/episodes/{episode.slug}">{episode.title}</a></h3>
			{#if episode.excerpt}<p class="excerpt th-muted">{episode.excerpt}</p>{/if}
			{#if fits}<p class="excerpt">{fits}</p>{/if}
		</div>
	</div>
	<span class="date th-num th-muted">{formatDate(episode.publishedAt, locale, 'short', zone)}</span>
	<span class="length th-num">{episode.audio?.duration ? formatTime(episode.audio.duration) : ''}</span>
</li>

<style>
	.row {
		display: grid;
		/* The list sets the two widths from its longest number and running time, so every row lines up. */
		grid-template-columns: calc(var(--th-number-ch, 2) * 1ch) 40px minmax(0, 1fr) auto calc(var(--th-length-ch, 4) * 1ch);
		column-gap: 18px;
		align-items: start;
		padding: 20px 0;
		border-top: 1px solid var(--th-line);
	}
	.number {
		padding-top: 9px;
		text-align: right;
	}
	/* The row that is in the player: three level bars, moving while it plays. */
	.bars {
		display: inline-flex;
		align-items: flex-end;
		gap: 2px;
		height: 14px;
	}
	.bars i {
		width: 3px;
		height: 40%;
		background: var(--th-accent);
		transform-origin: bottom;
	}
	.bars i:nth-child(2) {
		height: 100%;
	}
	.bars i:nth-child(3) {
		height: 65%;
	}
	.bars.moving i {
		animation: th-level 0.9s ease-in-out infinite alternate;
	}
	.bars.moving i:nth-child(2) {
		animation-delay: -0.45s;
	}
	.bars.moving i:nth-child(3) {
		animation-delay: -0.2s;
	}
	@keyframes th-level {
		from {
			transform: scaleY(0.35);
		}
		to {
			transform: scaleY(1);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.bars.moving i {
			animation: none;
		}
	}
	.art {
		border-radius: var(--th-radius-art);
		object-fit: cover;
		display: block;
	}
	.body {
		display: flex;
		gap: 16px;
		min-width: 0;
	}
	.art {
		flex-shrink: 0;
	}
	.gap {
		width: 56px;
		height: 56px;
	}
	.text {
		min-width: 0;
	}
	.title {
		font-size: var(--th-size-row);
		line-height: 1.25;
		letter-spacing: calc(var(--th-display-tracking) * 0.5);
		padding-top: 7px;
	}
	.title a {
		text-decoration: none;
	}
	.title a:hover {
		text-decoration: underline;
	}
	.excerpt {
		margin: 6px 0 0;
		max-width: 60ch;
		font-size: var(--th-size-small);
		line-height: 1.5;
	}
	.date,
	.length {
		padding-top: 9px;
		font-size: var(--th-size-small);
		white-space: nowrap;
	}
	.length {
		text-align: right;
	}

	@media (max-width: 640px) {
		.row {
			grid-template-columns: 40px minmax(0, 1fr) auto;
			column-gap: 14px;
		}
		.number,
		.date {
			display: none;
		}
	}
</style>
