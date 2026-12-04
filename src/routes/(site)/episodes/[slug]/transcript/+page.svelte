<script lang="ts">
	import PlayButton from '$lib/talehoard/components/PlayButton.svelte';
	import Transcript from '$lib/talehoard/components/Transcript.svelte';
	import { formatDate, formatTime } from '$lib/talehoard/time';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const episode = $derived(data.episode);
	const show = $derived(data.show);
	const episodeUrl = $derived(`${data.origin}/episodes/${episode.slug}`);
	// This page is the transcript's home only when the show keeps transcripts on
	// their own pages. Otherwise the same words are on the episode page, and
	// that is the address search engines should keep.
	const canonical = $derived(show.transcriptLayout === 'page' ? `${episodeUrl}/transcript` : episodeUrl);
	const date = $derived(formatDate(episode.publishedAt, show.language, 'long', show.timeZone));
</script>

<svelte:head>
	<title>Transcript: {episode.title} | {show.title}</title>
	<meta name="description" content="The full transcript of {episode.title}, from {show.title}." />
	<link rel="canonical" href={canonical} />
</svelte:head>

<article class="th-wrap page">
	<header>
		<p class="crumb"><a href="/episodes/{episode.slug}">{episode.title}</a></p>
		<h1 class="th-display">Transcript</h1>
		<p class="meta th-muted th-num">
			{#if episode.number}<span>Episode {episode.number}</span>{/if}
			{#if date}<span>{date}</span>{/if}
			{#if episode.audio?.duration}<span>{formatTime(episode.audio.duration)}</span>{/if}
		</p>
		{#if data.playable}
			<div class="actions"><PlayButton episode={data.playable} label="Play episode" /></div>
			<p class="th-muted hint">Choose a time to play from that line.</p>
		{/if}
	</header>
	<Transcript segments={episode.transcript} episode={data.playable} preview={Infinity} />
</article>

<style>
	.page {
		padding-bottom: 64px;
	}
	header {
		padding: 28px 0 24px;
	}
	.crumb {
		margin: 0 0 20px;
		font-size: var(--th-size-small);
	}
	h1 {
		font-size: var(--th-size-title);
		margin: 0 0 10px;
	}
	.meta {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 18px;
		margin: 0;
		font-size: var(--th-size-small);
	}
	.actions {
		margin-top: 20px;
	}
	.hint {
		margin: 12px 0 0;
		font-size: var(--th-size-small);
	}
</style>
