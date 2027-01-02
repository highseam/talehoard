<script lang="ts">
	/**
	 * One season, in order: episodes that are out, ones announced and still
	 * locked, and a pointer wherever a bonus episode fits.
	 */
	import EpisodeRow from './EpisodeRow.svelte';
	import Lock from './Lock.svelte';
	import { placeText } from '../seasons';
	import { releaseText, soonText } from '../time';
	import type { SeasonItem, ShowView } from '../types';

	let { items, show }: { items: SeasonItem[]; show: ShowView } = $props();

	const episodes = $derived(items.flatMap((item) => (item.kind === 'episode' ? [item.episode] : [])));
	const numberWidth = $derived(
		Math.max(2, ...items.map((item) => String((item.kind === 'episode' ? item.episode.number : item.kind === 'teaser' ? item.teaser.number : '') ?? '').length))
	);
	const lengthWidth = $derived(episodes.some((e) => (e.audio?.duration ?? 0) >= 3600) ? 6 : 4);
	const mixedArt = $derived(episodes.some((e) => e.coverUrl) && episodes.some((e) => !e.coverUrl));
</script>

<ol class="list" style:--th-number-ch={numberWidth} style:--th-length-ch={lengthWidth}>
	{#each items as item (item.kind === 'episode' ? item.episode.id : item.kind === 'teaser' ? item.teaser.slug : `detour-${item.slug}`)}
		{#if item.kind === 'episode'}
			<EpisodeRow
				episode={item.episode}
				playable={item.playable}
				locale={show.language}
				zone={show.timeZone}
				art={mixedArt ? (show.artworkUrl ?? '') : null}
				fits={item.episode.episodeType === 'bonus' && item.episode.after ? `Best after ${placeText(item.episode.after).toLowerCase()}` : null}
			/>
		{:else if item.kind === 'teaser'}
			<li class="coming">
				<span class="number th-num th-muted" aria-hidden="true">{item.teaser.number ?? ''}</span>
				<span class="lock th-muted"><Lock /></span>
				<div>
					<h3 class="th-display title"><a href="/episodes/{item.teaser.slug}">{item.teaser.title}</a></h3>
					{#if item.teaser.excerpt}<p class="excerpt th-muted">{item.teaser.excerpt}</p>{/if}
					<p class="when">Out {releaseText(item.teaser.publishedAt, show.language, show.timeZone)}{soonText(item.teaser.inDays) ? `, ${soonText(item.teaser.inDays)}` : ''}</p>
				</div>
			</li>
		{:else}
			<li class="detour"><span class="th-muted">{show.bonusLabel}:</span> <a href="/episodes/{item.slug}">{item.title}</a></li>
		{/if}
	{/each}
</ol>

<style>
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		border-bottom: 1px solid var(--th-line);
	}
	.coming {
		display: grid;
		grid-template-columns: calc(var(--th-number-ch, 2) * 1ch) 40px minmax(0, 1fr);
		column-gap: 18px;
		align-items: start;
		padding: 20px 0;
		border-top: 1px solid var(--th-line);
	}
	.number {
		padding-top: 9px;
		text-align: right;
	}
	.lock {
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
	}
	.title {
		padding-top: 7px;
		font-size: var(--th-size-row);
		line-height: 1.25;
	}
	.title a {
		text-decoration: none;
	}
	.title a:hover {
		text-decoration: underline;
	}
	.excerpt,
	.when {
		margin: 6px 0 0;
		max-width: 60ch;
		font-size: var(--th-size-small);
		line-height: 1.5;
	}
	.when {
		font-weight: 600;
	}
	.detour {
		padding: 10px 0 10px calc(var(--th-number-ch, 2) * 1ch + 76px);
		border-top: 1px dashed var(--th-line);
		font-size: var(--th-size-small);
	}
	@media (max-width: 640px) {
		.coming {
			grid-template-columns: 40px minmax(0, 1fr);
			column-gap: 14px;
		}
		.number {
			display: none;
		}
		.detour {
			padding-left: 54px;
		}
	}
</style>
