<script lang="ts">
	import PlayButton from './PlayButton.svelte';
	import { formatDuration } from '../time';
	import type { EpisodeView, PlayerEpisode } from '../types';

	let {
		episode,
		playable,
		locale = 'en'
	}: { episode: EpisodeView; playable: PlayerEpisode | null; locale?: string } = $props();

	const date = $derived(
		episode.publishedAt
			? new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
					new Date(episode.publishedAt)
				)
			: ''
	);
	const meta = $derived(
		[episode.number ? `Episode ${episode.number}` : null, date, formatDuration(episode.audio?.duration)]
			.filter(Boolean)
			.join(' · ')
	);
</script>

<article class="card">
	<div class="action">
		{#if playable}
			<PlayButton episode={playable} size="sm" />
		{:else}
			<span class="external" aria-hidden="true">↗</span>
		{/if}
	</div>
	<div class="body">
		<p class="th-eyebrow">{meta}</p>
		<h3><a href="/episodes/{episode.slug}">{episode.title}</a></h3>
		{#if episode.excerpt}<p class="excerpt">{episode.excerpt}</p>{/if}
	</div>
</article>

<style>
	.card {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 18px;
		padding: 22px 0;
		border-top: 1px solid var(--th-line);
	}
	.action {
		padding-top: 4px;
	}
	.external {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		border-radius: 999px;
		border: 1px solid var(--th-line);
		color: var(--th-muted);
	}
	h3 {
		font-size: 1.35rem;
		margin: 4px 0 6px;
	}
	h3 a {
		text-decoration: none;
	}
	h3 a:hover {
		text-decoration: underline;
		text-decoration-color: var(--th-accent);
	}
	.excerpt {
		margin: 0;
		color: var(--th-muted);
		max-width: 62ch;
	}
	.th-eyebrow {
		margin: 0;
	}
</style>
