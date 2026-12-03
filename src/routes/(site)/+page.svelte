<script lang="ts">
	import EpisodeCard from '$lib/talehoard/components/EpisodeCard.svelte';
	import PlayButton from '$lib/talehoard/components/PlayButton.svelte';
	import { platformLabel } from '$lib/talehoard/preset';
	import { formatDuration } from '$lib/talehoard/time';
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

<section class="hero">
	<div class="th-wrap hero-grid">
		{#if show.artworkUrl}
			<img class="artwork" src={show.artworkUrl} alt="{show.title} cover art" width="320" height="320" />
		{/if}
		<div>
			<p class="th-eyebrow">A podcast{show.author ? ` by ${show.author}` : ''}</p>
			<h1>{show.title}</h1>
			<p class="lede">{show.description}</p>
			<ul class="subscribe" aria-label="Subscribe">
				{#each show.links as link (link.url)}
					<li><a href={link.url} rel="noopener">{platformLabel(link.platform)}</a></li>
				{/each}
				<li><a href="/feed.xml">RSS feed</a></li>
			</ul>
		</div>
	</div>
</section>

<div class="th-wrap">
	{#if latest}
		<section class="latest" aria-labelledby="latest-title">
			<p class="th-section-title" id="latest-title">Latest episode</p>
			<div class="latest-card">
				<div>
					<p class="th-eyebrow">
						{latest.episode.number ? `Episode ${latest.episode.number}` : 'New'}
						{#if latest.episode.audio?.duration}· {formatDuration(latest.episode.audio.duration)}{/if}
					</p>
					<h2><a href="/episodes/{latest.episode.slug}">{latest.episode.title}</a></h2>
					{#if latest.episode.excerpt}<p class="excerpt">{latest.episode.excerpt}</p>{/if}
					<div class="actions">
						{#if latest.playable}<PlayButton episode={latest.playable} size="lg" label="Play episode" />{/if}
						<a class="text-link" href="/episodes/{latest.episode.slug}">Notes and transcript</a>
					</div>
				</div>
			</div>
		</section>

		{#if rest.length}
			<section aria-labelledby="all-title" class="all">
				<p class="th-section-title" id="all-title">Earlier episodes</p>
				{#each rest as item (item.episode.id)}
					<EpisodeCard episode={item.episode} playable={item.playable} locale={show.language} />
				{/each}
			</section>
		{/if}
	{:else}
		<section class="empty">
			<h2>No episodes yet</h2>
			<p>Publish your first one in the <a href="/admin">admin</a> and it will appear here and in the feed.</p>
		</section>
	{/if}
</div>

<style>
	.hero {
		padding: 56px 0 48px;
	}
	.hero-grid {
		display: grid;
		grid-template-columns: minmax(0, 300px) 1fr;
		gap: 44px;
		align-items: center;
	}
	.artwork {
		width: 100%;
		height: auto;
		border-radius: 14px;
		display: block;
		box-shadow: 0 18px 40px -18px rgb(29 26 22 / 0.5);
	}
	h1 {
		font-size: clamp(2.4rem, 6vw, 4rem);
		margin: 10px 0 16px;
	}
	.lede {
		font-size: 1.15rem;
		max-width: 54ch;
		color: var(--th-muted);
	}
	.subscribe {
		list-style: none;
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		padding: 0;
		margin: 22px 0 0;
	}
	.subscribe a {
		display: inline-block;
		padding: 9px 16px;
		border: 1px solid var(--th-line);
		border-radius: 999px;
		background: var(--th-surface);
		font-size: 0.9rem;
		font-weight: 600;
		text-decoration: none;
	}
	.subscribe a:hover {
		border-color: var(--th-accent);
	}
	.latest-card {
		background: var(--th-surface);
		border: 1px solid var(--th-line);
		border-radius: 14px;
		padding: 28px 30px 30px;
	}
	.latest-card h2 {
		font-size: clamp(1.6rem, 3.4vw, 2.2rem);
		margin: 8px 0 10px;
	}
	.latest-card h2 a {
		text-decoration: none;
	}
	.latest-card h2 a:hover {
		text-decoration: underline;
		text-decoration-color: var(--th-accent);
	}
	.excerpt {
		max-width: 62ch;
		color: var(--th-muted);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 22px;
		margin-top: 20px;
	}
	.text-link {
		font-weight: 600;
	}
	.all {
		margin-top: 48px;
	}
	.empty {
		padding: 48px 0;
	}
	.th-eyebrow {
		margin: 0;
	}

	@media (max-width: 720px) {
		.hero {
			padding: 32px 0;
		}
		.hero-grid {
			grid-template-columns: 1fr;
			gap: 24px;
		}
		.artwork {
			max-width: 200px;
		}
		.latest-card {
			padding: 22px 20px;
		}
	}
</style>
