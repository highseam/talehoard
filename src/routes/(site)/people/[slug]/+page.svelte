<script lang="ts">
	import EpisodeRow from '$lib/talehoard/components/EpisodeRow.svelte';
	import { absolute } from '$lib/talehoard/url';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const person = $derived(data.person);
	const show = $derived(data.show);
	const url = $derived(`${data.origin}/people/${person.slug}`);
	const description = $derived(person.bio ?? `${person.name}, ${person.role ?? 'on'} ${show.title}.`);
	const count = $derived(data.episodes.length);
	const numberWidth = $derived(Math.max(2, ...data.episodes.map((item) => String(item.episode.number ?? '').length)));
	const lengthWidth = $derived(data.episodes.some((item) => (item.episode.audio?.duration ?? 0) >= 3600) ? 6 : 4);
	const jsonLd = $derived(
		JSON.stringify({
			'@context': 'https://schema.org',
			// schema.org's Person covers fictional people; the work says which story they belong to.
			'@type': 'Person',
			...(person.fictional ? { subjectOf: { '@type': 'PodcastSeries', name: show.title, url: data.origin } } : {}),
			name: person.name,
			url,
			...(person.bio ? { description: person.bio } : {}),
			...(person.photoUrl ? { image: absolute(data.origin, person.photoUrl) } : {}),
			...(person.links.length && !person.fictional ? { sameAs: person.links.map((link) => link.url) } : {})
		}).replace(/</g, '\\u003c')
	);
</script>

<svelte:head>
	<title>{person.name} | {show.title}</title>
	<meta name="description" content={description} />
	<link rel="canonical" href={url} />
	<meta property="og:title" content="{person.name} | {show.title}" />
	<meta property="og:description" content={description} />
	{#if person.photoUrl}<meta property="og:image" content={absolute(data.origin, person.photoUrl)} />{/if}
	{@html `<script type="application/ld+json">${jsonLd}</` + `script>`}
</svelte:head>

<div class="th-wrap page">
	<header class="who" class:with-photo={Boolean(person.photoUrl)}>
		{#if person.photoUrl}
			<img src={person.photoUrl} alt="" width="168" height="168" />
		{/if}
		<div>
			<p class="crumb"><a href="/">{show.title}</a></p>
			<h1 class="th-display">{person.name}</h1>
			{#if person.role}<p class="role th-muted">{person.role}</p>{/if}
			{#if person.bio}<p class="bio">{person.bio}</p>{/if}
			{#if person.links.length}
				<p class="links">
					{#each person.links as link (link.url)}
						<a href={link.url} rel={person.fictional ? 'noopener' : 'noopener me'}>{link.label}</a>
					{/each}
				</p>
			{/if}
		</div>
	</header>

	<section aria-labelledby="episodes-label">
		<h2 class="th-label" id="episodes-label">
			{count === 0 ? 'No episodes yet' : count === 1 ? 'On one episode' : `On ${count} episodes`}
		</h2>
		{#if count}
			<ol class="list" style:--th-number-ch={numberWidth} style:--th-length-ch={lengthWidth}>
				{#each data.episodes as item (item.episode.id)}
					<EpisodeRow episode={item.episode} playable={item.playable} locale={show.language} zone={show.timeZone} />
				{/each}
			</ol>
		{/if}
	</section>
</div>

<style>
	.page {
		padding-bottom: 64px;
	}
	.who {
		display: grid;
		gap: 28px;
		align-items: start;
		padding: 36px 0 40px;
	}
	.who.with-photo {
		grid-template-columns: 168px minmax(0, 1fr);
	}
	.who img {
		width: 168px;
		height: 168px;
		border-radius: 50%;
		object-fit: cover;
	}
	.crumb {
		margin: 0 0 12px;
		font-size: var(--th-size-small);
	}
	h1 {
		font-size: var(--th-size-title);
		margin: 0;
	}
	.role {
		margin: 6px 0 0;
	}
	.bio {
		max-width: var(--th-measure);
		margin: 16px 0 0;
	}
	.links {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 18px;
		margin: 16px 0 0;
		font-size: var(--th-size-small);
		font-weight: 600;
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	@media (max-width: 560px) {
		.who.with-photo {
			grid-template-columns: 1fr;
		}
		.who img {
			width: 112px;
			height: 112px;
		}
	}
</style>
