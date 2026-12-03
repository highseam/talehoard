<script lang="ts">
	import RichTextRenderer from 'highseam/RichTextRenderer.svelte';
	import Chapters from '$lib/talehoard/components/Chapters.svelte';
	import Embed from '$lib/talehoard/components/Embed.svelte';
	import PlayButton from '$lib/talehoard/components/PlayButton.svelte';
	import Transcript from '$lib/talehoard/components/Transcript.svelte';
	import { platformLabel } from '$lib/talehoard/preset';
	import { formatDuration } from '$lib/talehoard/time';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const episode = $derived(data.episode);
	const show = $derived(data.show);
	const url = $derived(`${data.origin}/episodes/${episode.slug}`);
	const title = $derived(episode.seoTitle ?? `${episode.title} | ${show.title}`);
	const description = $derived(episode.seoDescription ?? episode.excerpt ?? show.description);
	const cover = $derived(episode.coverUrl ?? show.artworkUrl);
	const image = $derived(cover ? `${data.origin}${cover}` : null);
	const people = $derived([
		...episode.hosts.map((person) => ({ person, label: person.role ?? 'Host' })),
		...episode.guests.map((person) => ({ person, label: person.role ?? 'Guest' }))
	]);
	const date = $derived(
		episode.publishedAt
			? new Intl.DateTimeFormat(show.language, {
					day: 'numeric',
					month: 'long',
					year: 'numeric',
					timeZone: 'UTC'
				}).format(new Date(episode.publishedAt))
			: ''
	);
	const meta = $derived(
		[episode.number ? `Episode ${episode.number}` : null, date, formatDuration(episode.audio?.duration)]
			.filter(Boolean)
			.join(' · ')
	);

	const embedCode = $derived(
		`<iframe src="${data.origin}/embed/${episode.slug}" title="${episode.title.replace(/"/g, '&quot;')}" width="100%" height="180" frameborder="0" loading="lazy"></iframe>`
	);
	let copied = $state(false);
	async function copyEmbed() {
		try {
			await navigator.clipboard.writeText(embedCode);
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {
			copied = false;
		}
	}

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
							contentUrl: `${data.origin}${episode.audio.path}`,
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
	<meta property="og:type" content="article" />
	<meta property="og:title" content={episode.title} />
	<meta property="og:description" content={description} />
	<meta property="og:url" content={url} />
	{#if image}<meta property="og:image" content={image} />{/if}
	<meta name="twitter:card" content="summary" />
	{@html `<script type="application/ld+json">${jsonLd}</` + `script>`}
</svelte:head>

<article class="th-wrap episode">
	<header class="head">
		<p class="crumb"><a href="/">All episodes</a></p>
		<p class="th-eyebrow">{meta}</p>
		<h1>{episode.title}</h1>
		{#if episode.excerpt}<p class="lede">{episode.excerpt}</p>{/if}

		<div class="actions">
			{#if data.playable}
				<PlayButton episode={data.playable} size="lg" label="Play episode" />
			{/if}
			{#if episode.listenLinks.length}
				<ul class="links" aria-label="Listen elsewhere">
					{#each episode.listenLinks as link (link.url)}
						<li><a href={link.url} rel="noopener">{platformLabel(link.platform)}</a></li>
					{/each}
				</ul>
			{/if}
		</div>
	</header>

	{#if episode.embed}
		<div class="embed"><Embed embed={episode.embed} /></div>
	{/if}

	<div class="columns">
		<div class="main">
			{#if episode.notes}
				<section aria-labelledby="notes-title">
					<h2 class="th-section-title" id="notes-title">Show notes</h2>
					<div class="th-prose"><RichTextRenderer content={episode.notes as never} /></div>
				</section>
			{/if}

			{#if episode.transcript.length}
				<section aria-labelledby="transcript-title">
					<h2 class="th-section-title" id="transcript-title">Transcript</h2>
					<Transcript segments={episode.transcript} episode={data.playable} />
				</section>
			{/if}
		</div>

		<aside class="side">
			{#if episode.chapters.length}
				<section aria-labelledby="chapters-title">
					<h2 class="th-section-title" id="chapters-title">Chapters</h2>
					<Chapters chapters={episode.chapters} episode={data.playable} />
				</section>
			{/if}

			{#if people.length}
				<section aria-labelledby="people-title">
					<h2 class="th-section-title" id="people-title">In this episode</h2>
					<ul class="people">
						{#each people as { person, label } (person.id)}
							<li>
								{#if person.photoUrl}
									<img src={person.photoUrl} alt="" width="44" height="44" />
								{:else}
									<span class="initial" aria-hidden="true">{person.name.slice(0, 1)}</span>
								{/if}
								<span>
									<strong>{person.name}</strong>
									<span class="role">{label}</span>
								</span>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			{#if episode.topics.length}
				<section aria-labelledby="topics-title">
					<h2 class="th-section-title" id="topics-title">Topics</h2>
					<ul class="topics">
						{#each episode.topics as topic (topic)}<li>{topic}</li>{/each}
					</ul>
				</section>
			{/if}

			{#if data.playable}
				<section aria-labelledby="share-title">
					<h2 class="th-section-title" id="share-title">Embed this episode</h2>
					<textarea readonly rows="4" aria-label="Embed code" onfocus={(event) => event.currentTarget.select()}
						>{embedCode}</textarea
					>
					<button type="button" class="copy" onclick={copyEmbed}>{copied ? 'Copied' : 'Copy embed code'}</button>
				</section>
			{/if}
		</aside>
	</div>
</article>

<style>
	.episode {
		padding-top: 36px;
	}
	.crumb {
		margin: 0 0 22px;
		font-size: 0.9rem;
		font-weight: 600;
	}
	.crumb a::before {
		content: '← ';
	}
	.th-eyebrow {
		margin: 0;
	}
	h1 {
		font-size: clamp(2rem, 5vw, 3.2rem);
		margin: 10px 0 16px;
		max-width: 22ch;
	}
	.lede {
		font-size: 1.18rem;
		max-width: 60ch;
		color: var(--th-muted);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 20px;
		margin-top: 22px;
	}
	.links {
		list-style: none;
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		margin: 0;
		padding: 0;
	}
	.links a {
		display: inline-block;
		padding: 9px 16px;
		border: 1px solid var(--th-line);
		border-radius: 999px;
		background: var(--th-surface);
		font-size: 0.9rem;
		font-weight: 600;
		text-decoration: none;
	}
	.links a:hover {
		border-color: var(--th-accent);
	}
	.embed {
		margin-top: 32px;
		max-width: 820px;
	}
	.columns {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 320px;
		gap: 56px;
		margin-top: 44px;
		padding-top: 36px;
		border-top: 1px solid var(--th-line);
	}
	.main section + section,
	.side section + section {
		margin-top: 40px;
	}
	.people,
	.topics {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.people li {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 8px 0;
	}
	.people img,
	.initial {
		width: 44px;
		height: 44px;
		border-radius: 999px;
		object-fit: cover;
		flex-shrink: 0;
	}
	.initial {
		display: grid;
		place-items: center;
		background: var(--th-accent-soft);
		color: var(--th-accent);
		font-family: var(--th-font-display);
		font-size: 1.2rem;
		font-weight: 600;
	}
	.people strong {
		display: block;
		line-height: 1.2;
	}
	.role {
		font-size: 0.85rem;
		color: var(--th-muted);
	}
	.topics {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.topics li {
		padding: 5px 12px;
		border-radius: 999px;
		background: var(--th-accent-soft);
		font-size: 0.85rem;
		font-weight: 500;
	}
	textarea {
		width: 100%;
		padding: 10px 12px;
		border: 1px solid var(--th-line);
		border-radius: var(--th-radius);
		background: var(--th-surface);
		color: var(--th-muted);
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 0.76rem;
		line-height: 1.45;
		resize: vertical;
	}
	.copy {
		margin-top: 8px;
		padding: 8px 16px;
		border-radius: 999px;
		border: 1px solid var(--th-line);
		background: var(--th-surface);
		font-size: 0.88rem;
		font-weight: 600;
	}
	.copy:hover {
		border-color: var(--th-accent);
	}

	@media (max-width: 900px) {
		.columns {
			grid-template-columns: 1fr;
			gap: 40px;
		}
		.side {
			order: -1;
		}
	}
</style>
