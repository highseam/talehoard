<script lang="ts">
	/**
	 * An episode that has been announced and is not out. It holds the episode's
	 * address, so a link shared early still works on the day, and turns into the
	 * episode by itself if the page is open at the time.
	 */
	import { invalidateAll } from '$app/navigation';
	import Lock from './Lock.svelte';
	import { platformLabel } from '../preset';
	import { placeText } from '../seasons';
	import { releaseText, soonText } from '../time';
	import { absolute } from '../url';
	import type { ShowView, TeaserView } from '../types';

	let { teaser, show, origin, previewing = false }: { teaser: TeaserView; show: ShowView; origin: string; previewing?: boolean } = $props();

	const url = $derived(`${origin}/episodes/${teaser.slug}`);
	const when = $derived(releaseText(teaser.publishedAt, show.language, show.timeZone));
	const soon = $derived(soonText(teaser.inDays));
	const description = $derived(`Out ${when}. ${teaser.excerpt ?? ''}`.trim());
	const where = $derived(teaser.episodeType === 'bonus' ? show.bonusLabel : placeText({ season: show.order === 'story' ? teaser.season : null, number: teaser.number }));

	$effect(() => {
		if (previewing) return;
		let timer: ReturnType<typeof setTimeout>;
		const opens = Date.parse(teaser.publishedAt);
		const wait = () => {
			const left = opens - Date.now();
			// A browser's timer runs out at about 24 days; this page can be left open longer. A clock that runs
			// fast asks early and is told no, so it goes on asking, gently.
			timer = setTimeout(() => (Date.now() >= opens ? void invalidateAll().then(wait) : wait()), left > 0 ? Math.min(left + 2000, 86_400_000) : 20_000);
		};
		wait();
		return () => clearTimeout(timer);
	});
</script>

<svelte:head>
	<title>{teaser.title} | {show.title}</title>
	<meta name="description" content={description} />
	<link rel="canonical" href={url} />
	<meta property="og:type" content="article" />
	<meta property="og:title" content="{teaser.title} (coming soon)" />
	<meta property="og:description" content={description} />
	<meta property="og:url" content={url} />
	{#if show.artworkUrl}<meta property="og:image" content={absolute(origin, show.artworkUrl)} />{/if}
	<meta name="twitter:card" content="summary" />
</svelte:head>

<article class="th-wrap teaser">
	<p class="crumb"><a href="/">All episodes</a></p>
	<p class="meta th-muted th-num">{#if where}<span>{where}</span>{/if}<span>Coming soon</span></p>
	<h1 class="th-display">{teaser.title}</h1>
	{#if teaser.excerpt}<p class="lede">{teaser.excerpt}</p>{/if}
	<div class="lock">
		<Lock />
		<p><strong>Out {when}{soon ? `, ${soon}` : ''}.</strong> It opens here on the day, and in your podcast app if you follow the show.</p>
	</div>
	<p class="follow">
		{#each show.links as link (link.url)}<a href={link.url} rel="noopener">{platformLabel(link.platform)}</a>{/each}
		<a href={show.feedHref}>Follow in a podcast app (RSS)</a>
	</p>
</article>

<style>
	.teaser {
		padding-top: 28px;
	}
	.crumb {
		margin: 0 0 40px;
		font-size: var(--th-size-small);
	}
	.meta {
		display: flex;
		gap: 18px;
		margin: 0 0 14px;
		font-size: var(--th-size-small);
	}
	h1 {
		max-width: 20ch;
		font-size: var(--th-size-title);
	}
	.lede {
		margin: 20px 0 0;
		max-width: 56ch;
		font-size: 1.15em;
		line-height: 1.45;
	}
	.lock {
		display: flex;
		gap: 14px;
		align-items: flex-start;
		max-width: 62ch;
		margin-top: 32px;
		padding: 18px 20px;
		border: 1px solid var(--th-line);
		border-radius: var(--th-radius);
		background: var(--th-surface);
	}
	.lock p {
		margin: 0;
	}
	.lock :global(svg) {
		flex-shrink: 0;
		margin-top: 2px;
	}
	.follow {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 18px;
		margin: 20px 0 0;
	}
</style>
