<script lang="ts">
	/**
	 * One line of the episode list, laid out like a track listing: number,
	 * play, title, date, running time. The thumbnail appears only when an
	 * episode has artwork of its own, so a show that reuses its cover does not
	 * get a column of identical pictures.
	 */
	import PlayButton from './PlayButton.svelte';
	import { formatDate, formatTime } from '../time';
	import type { EpisodeView, PlayerEpisode } from '../types';

	let {
		episode,
		playable,
		locale = 'en'
	}: { episode: EpisodeView; playable: PlayerEpisode | null; locale?: string } = $props();
</script>

<li class="row">
	<span class="number th-num th-muted" aria-hidden="true">{episode.number ?? ''}</span>
	<span class="action">
		{#if playable}<PlayButton episode={playable} quiet />{/if}
	</span>
	<div class="body">
		{#if episode.coverUrl}
			<img class="art" src={episode.coverUrl} alt="" width="56" height="56" loading="lazy" />
		{/if}
		<div class="text">
			<h3 class="th-display title"><a href="/episodes/{episode.slug}">{episode.title}</a></h3>
			{#if episode.excerpt}<p class="excerpt th-muted">{episode.excerpt}</p>{/if}
		</div>
	</div>
	<span class="date th-num th-muted">{formatDate(episode.publishedAt, locale)}</span>
	<span class="length th-num">{episode.audio?.duration ? formatTime(episode.audio.duration) : ''}</span>
</li>

<style>
	.row {
		display: grid;
		grid-template-columns: 2ch 40px minmax(0, 1fr) auto 4ch;
		column-gap: 18px;
		align-items: start;
		padding: 20px 0;
		border-top: 1px solid var(--th-line);
	}
	.number {
		padding-top: 9px;
		text-align: right;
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
