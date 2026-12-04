<script lang="ts">
	import EpisodeDetail from '$lib/talehoard/components/EpisodeDetail.svelte';
	import { absolute } from '$lib/talehoard/url';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const episode = $derived(data.episode);
	const show = $derived(data.show);
	const url = $derived(`${data.origin}/episodes/${episode.slug}`);
	const title = $derived(episode.seoTitle ?? `${episode.title} | ${show.title}`);
	const description = $derived(episode.seoDescription ?? episode.excerpt ?? show.description);
	const cover = $derived(episode.coverUrl ?? show.artworkUrl);
	const image = $derived(cover ? absolute(data.origin, cover) : null);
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
							contentUrl: absolute(data.origin, episode.audio.path),
							encodingFormat: episode.audio.mimeType
						}
					}
				: {}),
			partOfSeries: { '@type': 'PodcastSeries', name: show.title, url: data.origin }
		}).replace(/</g, '\\u003c')
	);
</script>

<svelte:head>
	<title>{title}</title>
	<meta name="description" content={description} />
	<link rel="canonical" href={url} />
	{#if data.startAt}<meta name="robots" content="noindex" />{/if}
	<meta property="og:type" content="article" />
	<meta property="og:title" content={episode.title} />
	<meta property="og:description" content={description} />
	<meta property="og:url" content={url} />
	{#if image}<meta property="og:image" content={image} />{/if}
	<meta name="twitter:card" content="summary" />
	{@html `<script type="application/ld+json">${jsonLd}</` + `script>`}
</svelte:head>

<EpisodeDetail {episode} {show} origin={data.origin} playable={data.playable} startAt={data.startAt} />
