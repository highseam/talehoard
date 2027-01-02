<script lang="ts">
	import EpisodeRow from '$lib/talehoard/components/EpisodeRow.svelte';
	import Lock from '$lib/talehoard/components/Lock.svelte';
	import PlayButton from '$lib/talehoard/components/PlayButton.svelte';
	import SeasonHeading from '$lib/talehoard/components/SeasonHeading.svelte';
	import SeasonList from '$lib/talehoard/components/SeasonList.svelte';
	import SeasonTabs from '$lib/talehoard/components/SeasonTabs.svelte';
	import WaysIn from '$lib/talehoard/components/WaysIn.svelte';
	import { about, summary } from '$lib/talehoard/about';
	import { platformLabel } from '$lib/talehoard/preset';
	import { formatDate, formatTime, releaseText, soonText } from '$lib/talehoard/time';
	import { absolute } from '$lib/talehoard/url';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const show = $derived(data.show);
	// Page 1 is the home page: the show, its latest episode, then the list.
	// Later pages are the archive, a plain list under a small heading.
	const first = $derived(data.page === 1);
	const latest = $derived(first ? data.episodes[0] : undefined);
	const rest = $derived(first ? data.episodes.slice(1) : data.episodes);
	const pageUrl = (page: number) => (page <= 1 ? '/' : `/?page=${page}`);
	// Room for the longest episode number in the list, so "7" and "1060" line up.
	const numberWidth = $derived(Math.max(2, ...rest.map((item) => String(item.episode.number ?? '').length)));
	// "1:03:37" needs more room than "59:05".
	const lengthWidth = $derived(rest.some((item) => (item.episode.audio?.duration ?? 0) >= 3600) ? 6 : 4);
	const artwork = $derived(show.artworkUrl ? absolute(data.origin, show.artworkUrl) : null);
	// The opening of the description sits with the title; the rest opens on request.
	const blurb = $derived(about(show.description));
	const oneLine = $derived(summary(show.description));
	// A list where only some episodes have a picture of their own: the others
	// take the show's cover, so every title starts at the same place.
	const mixedArt = $derived(
		rest.some((item) => item.episode.coverUrl) && rest.some((item) => !item.episode.coverUrl)
	);

	const jsonLd = $derived(
		JSON.stringify({
			'@context': 'https://schema.org',
			'@type': 'PodcastSeries',
			name: show.title,
			description: show.description,
			url: data.origin,
			webFeed: absolute(data.origin, show.feedHref),
			...(artwork ? { image: artwork } : {}),
			...(show.author ? { author: { '@type': 'Organization', name: show.author } } : {})
		}).replace(/</g, '\\u003c')
	);
</script>

<svelte:head>
	<title>{first ? show.title : `All episodes, page ${data.page} | ${show.title}`}</title>
	<meta name="description" content={oneLine} />
	<link rel="canonical" href="{data.origin}{pageUrl(data.page)}" />
	{#if data.page > 1}<link rel="prev" href="{data.origin}{pageUrl(data.page - 1)}" />{/if}
	{#if data.hasNextPage}<link rel="next" href="{data.origin}{pageUrl(data.page + 1)}" />{/if}
	<meta property="og:type" content="website" />
	<meta property="og:title" content={show.title} />
	<meta property="og:description" content={oneLine} />
	{#if artwork}<meta property="og:image" content={artwork} />{/if}
	{@html `<script type="application/ld+json">${jsonLd}</` + `script>`}
</svelte:head>

<div class="th-wrap">
	{#if !first}
		<header class="archive">
			<p class="th-muted"><a href="/">{show.title}</a></p>
			<h1 class="th-display">All episodes</h1>
			<p class="th-muted th-num">Page {data.page} of {data.pages}</p>
		</header>
	{:else}
	<section class="hero" class:with-art={Boolean(show.artworkUrl)}>
		{#if show.artworkUrl}
			<img class="artwork" src={show.artworkUrl} alt="{show.title} cover art" width="240" height="240" />
		{/if}
		<div class="intro">
			<h1 class="th-display">{show.title}</h1>
			{#each blurb.lede as paragraph, index (index)}
				<p class="lede">{paragraph}</p>
			{/each}
			{#if blurb.more.length}
				<details class="about">
					<summary>More about the show</summary>
					{#each blurb.more as paragraph, index (index)}
						<p>{paragraph}</p>
					{/each}
				</details>
			{/if}
			<p class="subscribe">
				<span class="th-muted">Listen in</span>
				{#each show.links as link (link.url)}
					<a href={link.url} rel="noopener">{platformLabel(link.platform)}</a>
				{/each}
				<a href={show.feedHref}>any podcast app (RSS)</a>
			</p>
			{#if show.support[0]}
				<p class="back">
					<a class="th-button" href={show.support[0].url} rel="noopener">{show.support[0].label}</a>
				</p>
			{/if}
		</div>
	</section>
	{/if}

	{#if data.story}
		<WaysIn story={data.story} {show} />
		<SeasonTabs tabs={data.story.tabs} current={data.story.current?.key ?? null} />
		{#if data.story.current}
			<SeasonHeading season={data.story.current} />
			<SeasonList items={data.story.items} {show} />
		{/if}
	{/if}

	{#if data.teasers.length}
		<section class="coming" aria-labelledby="coming-label">
			<h2 class="th-label" id="coming-label">Coming soon</h2>
			<ul>
				{#each data.teasers as teaser (teaser.slug)}
					<li>
						<Lock />
						<div>
							<h3><a href="/episodes/{teaser.slug}">{teaser.title}</a></h3>
							{#if teaser.excerpt}<p class="th-muted">{teaser.excerpt}</p>{/if}
							<p>Out {releaseText(teaser.publishedAt, show.language, show.timeZone)}{soonText(teaser.inDays) ? `, ${soonText(teaser.inDays)}` : ''}</p>
						</div>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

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
							<span>{formatDate(latest.episode.publishedAt, show.language, 'short', show.timeZone)}</span>
							{#if latest.episode.audio?.duration}<span>{formatTime(latest.episode.audio.duration)}</span>{/if}
						</p>
						<a class="more" href="/episodes/{latest.episode.slug}">Notes and transcript</a>
					</div>
				</div>
			</div>
		</section>

	{/if}

	{#if rest.length}
		<section aria-label={first ? 'Earlier episodes' : 'Episodes'} class="earlier">
			{#if first}<h2 class="th-label">Earlier episodes</h2>{/if}
			<ol class="list" style:--th-number-ch={numberWidth} style:--th-length-ch={lengthWidth}>
				{#each rest as item (item.episode.id)}
					<EpisodeRow
						episode={item.episode}
						playable={item.playable}
						locale={show.language}
						zone={show.timeZone}
						art={mixedArt ? (show.artworkUrl ?? '') : null}
					/>
				{/each}
			</ol>
		</section>
	{/if}

	{#if data.page > 1 || data.hasNextPage}
		<nav class="pages" aria-label="More episodes">
			{#if data.page > 1}
				<a rel="prev" href={pageUrl(data.page - 1)}>Newer episodes</a>
			{:else}
				<span></span>
			{/if}
			<span class="th-muted th-num">Page {data.page} of {data.pages}</span>
			{#if data.hasNextPage}
				<a rel="next" href={pageUrl(data.page + 1)}>Older episodes</a>
			{:else}
				<span></span>
			{/if}
		</nav>
	{/if}

	{#if first && show.hosts.length}
		<section aria-labelledby="hosts-label" class="hosts">
			<h2 class="th-label" id="hosts-label">{show.hosts.length === 1 ? 'Your host' : 'Your hosts'}</h2>
			<ul>
				{#each show.hosts as host (host.id)}
					<li>
						{#if host.photoUrl}
							<img src={host.photoUrl} alt="" width="96" height="96" loading="lazy" />
						{/if}
						<div>
							<h3>
								{#if host.slug}<a href="/people/{host.slug}">{host.name}</a>{:else}{host.name}{/if}
							</h3>
							{#if host.bio}<p class="th-muted">{host.bio}</p>{/if}
						</div>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	{#if first && !latest && !data.story?.items.length && !data.teasers.length}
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
		/* The cover starts level with the show's name, however long the text under the name runs. */
		align-items: start;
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
		/* A description is typed as plain text: its line breaks are its lists. */
		white-space: pre-line;
	}
	.lede + .lede {
		margin-top: 0.7em;
	}
	.about {
		margin: 14px 0 0;
		max-width: 60ch;
	}
	.about summary {
		display: inline-block;
		cursor: pointer;
		font-size: var(--th-size-small);
		font-weight: 600;
		text-decoration: underline;
		text-underline-offset: 0.2em;
		list-style: none;
	}
	.about summary::-webkit-details-marker {
		display: none;
	}
	.about summary::after {
		content: ' +';
	}
	.about[open] summary::after {
		content: ' \2212';
	}
	.about p {
		margin: 0.8em 0 0;
		line-height: 1.55;
		white-space: pre-line;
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

	.coming {
		padding-bottom: 32px;
	}
	.coming ul {
		list-style: none;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--th-line);
	}
	.coming li {
		display: flex;
		gap: 16px;
		padding: 16px 0;
		border-bottom: 1px solid var(--th-line);
	}
	.coming li :global(svg) {
		flex-shrink: 0;
		margin-top: 2px;
	}
	.coming h3 {
		margin: 0;
		font-size: var(--th-size-row);
	}
	.coming li p {
		margin: 4px 0 0;
		max-width: 60ch;
		font-size: var(--th-size-small);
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
	.archive {
		padding: 40px 0 8px;
	}
	.archive h1 {
		font-size: var(--th-size-feature);
		margin: 6px 0;
	}
	.archive p {
		margin: 0;
		font-size: var(--th-size-small);
	}
	.pages {
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		align-items: baseline;
		gap: 16px;
		padding: 28px 0 8px;
		font-size: var(--th-size-small);
	}
	.pages a {
		font-weight: 600;
	}
	.pages > :last-child {
		text-align: right;
	}
	.hosts {
		padding: 44px 0 8px;
	}
	.hosts ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr));
		gap: 24px 40px;
		border-top: 1px solid var(--th-line);
		padding-top: 24px;
	}
	.hosts li {
		display: flex;
		gap: 20px;
		align-items: flex-start;
	}
	.hosts img {
		width: 96px;
		height: 96px;
		border-radius: 50%;
		object-fit: cover;
		flex-shrink: 0;
	}
	.hosts h3 {
		margin: 6px 0 4px;
		font-size: var(--th-size-row);
	}
	.hosts p {
		margin: 0;
		font-size: var(--th-size-small);
		max-width: 44ch;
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
