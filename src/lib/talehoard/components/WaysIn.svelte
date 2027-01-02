<script lang="ts">
	/**
	 * The two reasons to open the site of a show told in order: to begin, or to
	 * hear what is new. Then what is coming, if that has been announced.
	 */
	import Lock from './Lock.svelte';
	import PlayButton from './PlayButton.svelte';
	import { placeText } from '../seasons';
	import { formatDuration, releaseText, soonText } from '../time';
	import type { PlacedEpisode, ShowView, StoryView } from '../types';

	let { story, show }: { story: StoryView; show: ShowView } = $props();

	const same = $derived(story.first?.episode.id === story.latest?.episode.id);
	const where = (placed: PlacedEpisode) =>
		placed.episode.episodeType === 'bonus' ? show.bonusLabel : placeText({ season: placed.episode.season, number: placed.episode.number });
</script>

{#snippet way(placed: PlacedEpisode, title: string, label: string)}
	{@const { episode, playable } = placed}
	<section class="way">
		{#if episode.coverUrl ?? show.artworkUrl}
			<img src={episode.coverUrl ?? show.artworkUrl} alt="" width="132" height="132" decoding="async" />
		{/if}
		<div>
			<h2 class="th-label">{title}</h2>
			<h3 class="th-display"><a href="/episodes/{episode.slug}">{episode.title}</a></h3>
			<p class="meta th-muted th-num">
				<span>{where(placed)}</span>
				{#if episode.audio?.duration}<span>{formatDuration(episode.audio.duration)}</span>{/if}
			</p>
			{#if playable}<PlayButton episode={playable} {label} />{/if}
		</div>
	</section>
{/snippet}

{#if story.first || story.next}
	<div class="ways" class:two={!same}>
		{#if story.first}{@render way(story.first, 'New here? Start at the beginning', 'Start here')}{/if}
		{#if story.latest && !same}{@render way(story.latest, 'Latest episode', 'Play the latest')}{/if}
	</div>
	{#if story.next}
		<a class="next" href="/episodes/{story.next.slug}">
			<Lock />
			<span>
				<strong>Coming {releaseText(story.next.publishedAt, show.language, show.timeZone)}{soonText(story.next.inDays) ? `, ${soonText(story.next.inDays)}` : ''}:</strong>
				{story.next.title}
			</span>
		</a>
	{/if}
{/if}

<style>
	.ways {
		display: grid;
		gap: 28px 48px;
		padding: 28px 0;
		border-top: 1px solid var(--th-ink);
	}
	.two {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}
	.way {
		display: flex;
		gap: 24px;
		align-items: flex-start;
	}
	img {
		flex-shrink: 0;
		border-radius: var(--th-radius-art);
		object-fit: cover;
	}
	h3 {
		margin-top: 6px;
		font-size: var(--th-size-row);
		line-height: 1.2;
	}
	h3 a {
		text-decoration: none;
	}
	h3 a:hover {
		text-decoration: underline;
	}
	.meta {
		display: flex;
		flex-wrap: wrap;
		gap: 2px 14px;
		margin: 6px 0 14px;
		font-size: var(--th-size-small);
	}
	.next {
		display: flex;
		gap: 12px;
		align-items: center;
		padding: 14px 0;
		border-top: 1px solid var(--th-line);
		text-decoration: none;
	}
	.next:hover span {
		text-decoration: underline;
	}
	.next :global(svg) {
		flex-shrink: 0;
	}
	@media (max-width: 760px) {
		.two {
			grid-template-columns: 1fr;
		}
		img {
			width: 96px;
			height: 96px;
		}
		.way {
			gap: 18px;
		}
	}
</style>
