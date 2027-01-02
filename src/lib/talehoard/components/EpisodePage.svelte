<script lang="ts">
	/** An episode that is out: its page, and what search engines and link previews are told about it. */
	import EpisodeDetail from './EpisodeDetail.svelte';
	import { absolute } from '../url';
	import type { EpisodeView, PlayerEpisode, ShowView } from '../types';

	let {
		episode,
		show,
		origin,
		playable,
		startAt
	}: { episode: EpisodeView; show: ShowView; origin: string; playable: PlayerEpisode | null; startAt: number | null } = $props();

	const url = $derived(`${origin}/episodes/${episode.slug}`);
	const title = $derived(episode.seoTitle ?? `${episode.title} | ${show.title}`);
	const description = $derived(episode.seoDescription ?? episode.excerpt ?? show.description);
	const cover = $derived(episode.coverUrl ?? show.artworkUrl);
	const image = $derived(cover ? absolute(origin, cover) : null);
	const jsonLd = $derived(
		JSON.stringify({
			'@context': 'https://schema.org',
			'@type': 'PodcastEpisode',
			name: episode.title,
			url,
			description,
			...(episode.publishedAt ? { datePublished: episode.publishedAt } : {}),
			...(episode.number ? { episodeNumber: episode.number } : {}),
			...(image ? { image } : {}),
			...(episode.audio
				? {
						...(episode.audio.duration ? { timeRequired: `PT${Math.round(episode.audio.duration)}S` } : {}),
						associatedMedia: {
							'@type': 'MediaObject',
							contentUrl: absolute(origin, episode.audio.path),
							encodingFormat: episode.audio.mimeType
						}
					}
				: {}),
			partOfSeries: { '@type': 'PodcastSeries', name: show.title, url: origin }
		}).replace(/</g, '\\u003c')
	);
</script>

<svelte:head>
	<title>{title}</title>
	<meta name="description" content={description} />
	<link rel="canonical" href={url} />
	{#if startAt}<meta name="robots" content="noindex" />{/if}
	<meta property="og:type" content="article" />
	<meta property="og:title" content={episode.title} />
	<meta property="og:description" content={description} />
	<meta property="og:url" content={url} />
	{#if image}<meta property="og:image" content={image} />{/if}
	<meta name="twitter:card" content="summary" />
	{@html `<script type="application/ld+json">${jsonLd}</` + `script>`}
</svelte:head>

<EpisodeDetail {episode} {show} {origin} {playable} {startAt} />
