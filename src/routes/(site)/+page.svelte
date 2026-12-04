<script lang="ts">
	import EpisodeRow from '$lib/talehoard/components/EpisodeRow.svelte';
	import PlayButton from '$lib/talehoard/components/PlayButton.svelte';
	import { platformLabel } from '$lib/talehoard/preset';
	import { formatDate, formatTime } from '$lib/talehoard/time';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const show = $derived(data.show);
	const latest = $derived(data.episodes[0]);
	const rest = $derived(data.episodes.slice(1));
	const artwork = $derived(show.artworkUrl ? `${data.origin}${show.artworkUrl}` : null);

	const jsonLd = $derived(
		JSON.stringify({
			'@context': 'https://schema.org',
			'@type': 'PodcastSeries',
			name: show.title,
			description: show.description,
			url: data.origin,
			webFeed: `${data.origin}/feed.xml`,
			...(artwork ? { image: artwork } : {}),
			...(show.author ? { author: { '@type': 'Organization', name: show.author } } : {})
		}).replace(/</g, '\\u003c')
	);
</script>

<svelte:head>
	<title>{show.title}</title>
	<meta name="description" content={show.description} />
	<link rel="canonical" href="{data.origin}/" />
	<meta property="og:type" content="website" />
	<meta property="og:title" content={show.title} />
	<meta property="og:description" content={show.description} />
	{#if artwork}<meta property="og:image" content={artwork} />{/if}
	{@html `<script type="application/ld+json">${jsonLd}</` + `script>`}
</svelte:head>

<div class="th-wrap">
	<section class="hero" class:with-art={Boolean(show.artworkUrl)}>
		{#if show.artworkUrl}
			<img class="artwork" src={show.artworkUrl} alt="{show.title} cover art" width="240" height="240" />
		{/if}
		<div class="intro">
			<h1 class="th-display">{show.title}</h1>
			{#if show.description}<p class="lede">{show.description}</p>{/if}
			<p class="subscribe">
				<span class="th-muted">Listen in</span>
				{#each show.links as link (link.url)}
					<a href={link.url} rel="noopener">{platformLabel(link.platform)}</a>
				{/each}
				<a href="/feed.xml">any podcast app (RSS)</a>
			</p>
			{#if show.support[0]}
				<p class="back">
					<a class="th-button" href={show.support[0].url} rel="noopener">{show.support[0].label}</a>
				</p>
			{/if}
		</div>
	</section>

	{#if latest}
		<section class="latest" aria-labelledby="latest-label">
			<h2 class="th-label" id="latest-label">Latest episode</h2>
			<div class="feature">
				{#if latest.episode.coverUrl}
					<img class="feature-art" src={latest.episode.coverUrl} alt="" width="160" height="160" />
				{/if}
				<div>
					<h3 class="th-display feature-title">
						<a href="/episodes/{latest.episode.slug}">{latest.episode.title}</a>
					</h3>
					{#if latest.episode.excerpt}<p class="excerpt">{latest.episode.excerpt}</p>{/if}
					<div class="actions">
						{#if latest.playable}<PlayButton episode={latest.playable} label="Play episode" />{/if}
						<p class="meta th-muted th-num">
							{#if latest.episode.number}<span>Episode {latest.episode.number}</span>{/if}
							<span>{formatDate(latest.episode.publishedAt, show.language)}</span>
							{#if latest.episode.audio?.duration}<span>{formatTime(latest.episode.audio.duration)}</span>{/if}
						</p>
						<a class="more" href="/episodes/{latest.episode.slug}">Notes and transcript</a>
					</div>
				</div>
			</div>
		</section>

		{#if rest.length}
			<section aria-labelledby="earlier-label" class="earlier">
				<h2 class="th-label" id="earlier-label">Earlier episodes</h2>
				<ol class="list">
					{#each rest as item (item.episode.id)}
						<EpisodeRow episode={item.episode} playable={item.playable} locale={show.language} />
					{/each}
				</ol>
			</section>
		{/if}
	{:else}
		<section class="empty">
			<h2 class="th-display">No episodes yet</h2>
			<p>Publish your first one in the <a href="/admin">admin</a>. It will appear here and in the feed.</p>
		</section>
	{/if}
</div>

<style>
	.back {
		margin: 20px 0 0;
	}
	.hero {
		padding: 56px 0 64px;
	}
	.with-art {
		display: grid;
		grid-template-columns: 240px minmax(0, 1fr);
		gap: 40px;
		align-items: end;
	}
	.artwork {
		width: 100%;
		height: auto;
		display: block;
		border-radius: var(--th-radius-art);
	}
	h1 {
		font-size: var(--th-size-hero);
	}
	.lede {
		margin: 20px 0 0;
		max-width: 52ch;
		font-size: 1.15em;
		line-height: 1.45;
	}
	.subscribe {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 18px;
		margin: 20px 0 0;
	}

	.feature {
		display: flex;
		gap: 28px;
		padding: 24px 0 36px;
		border-top: 1px solid var(--th-ink);
	}
	.feature-art {
		flex-shrink: 0;
		border-radius: var(--th-radius-art);
		object-fit: cover;
	}
	.feature-title {
		font-size: var(--th-size-feature);
	}
	.feature-title a {
		text-decoration: none;
	}
	.feature-title a:hover {
		text-decoration: underline;
	}
	.excerpt {
		margin: 12px 0 0;
		max-width: 62ch;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 14px 24px;
		margin-top: 22px;
	}
	.meta {
		display: flex;
		gap: 18px;
		margin: 0;
		font-size: var(--th-size-small);
	}
	.more {
		font-size: var(--th-size-small);
		font-weight: 600;
	}

	.earlier {
		margin-top: 24px;
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		border-bottom: 1px solid var(--th-line);
	}
	.empty {
		padding: 24px 0 48px;
	}
	.empty h2 {
		font-size: var(--th-size-feature);
		margin-bottom: 12px;
	}

	@media (max-width: 720px) {
		.hero {
			padding: 28px 0 44px;
		}
		.with-art {
			grid-template-columns: 1fr;
			gap: 24px;
		}
		.artwork {
			max-width: 160px;
		}
		.feature {
			flex-direction: column;
			gap: 18px;
		}
	}
</style>
