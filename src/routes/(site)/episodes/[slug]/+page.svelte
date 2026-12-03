<script lang="ts">
	import RichTextRenderer from 'highseam/RichTextRenderer.svelte';
	import Chapters from '$lib/talehoard/components/Chapters.svelte';
	import Embed from '$lib/talehoard/components/Embed.svelte';
	import PlayButton from '$lib/talehoard/components/PlayButton.svelte';
	import Transcript from '$lib/talehoard/components/Transcript.svelte';
	import { platformLabel } from '$lib/talehoard/preset';
	import { formatDate, formatTime } from '$lib/talehoard/time';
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
	const date = $derived(formatDate(episode.publishedAt, show.language, 'long'));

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
	{#if data.startAt}<meta name="robots" content="noindex" />{/if}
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
		<p class="meta th-muted th-num">
			{#if episode.number}<span>Episode {episode.number}</span>{/if}
			{#if date}<span>{date}</span>{/if}
			{#if episode.audio?.duration}<span>{formatTime(episode.audio.duration)}</span>{/if}
		</p>
		<h1 class="th-display">{episode.title}</h1>
		{#if episode.excerpt}<p class="lede">{episode.excerpt}</p>{/if}

		<div class="actions">
			{#if data.playable}
				<PlayButton
					episode={data.playable}
					at={data.startAt ?? undefined}
					label={data.startAt ? `Play from ${formatTime(data.startAt)}` : 'Play episode'}
				/>
			{/if}
			{#if episode.listenLinks.length}
				<p class="links">
					<span class="th-muted">Also on</span>
					{#each episode.listenLinks as link (link.url)}
						<a href={link.url} rel="noopener">{platformLabel(link.platform)}</a>
					{/each}
				</p>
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
					<h2 class="th-label" id="notes-title">Show notes</h2>
					<div class="th-prose"><RichTextRenderer content={episode.notes as never} /></div>
				</section>
			{/if}

			{#if episode.transcript.length}
				<section aria-labelledby="transcript-title">
					<h2 class="th-label" id="transcript-title">Transcript</h2>
					<Transcript segments={episode.transcript} episode={data.playable} />
				</section>
			{/if}
		</div>

		<aside class="side">
			{#if episode.chapters.length}
				<section aria-labelledby="chapters-title">
					<h2 class="th-label" id="chapters-title">Chapters</h2>
					<Chapters chapters={episode.chapters} episode={data.playable} />
				</section>
			{/if}

			{#if people.length}
				<section aria-labelledby="people-title">
					<h2 class="th-label" id="people-title">In this episode</h2>
					<ul class="people">
						{#each people as { person, label } (person.id)}
							<li>
								{#if person.photoUrl}
									<img src={person.photoUrl} alt="" width="40" height="40" />
								{/if}
								<span>
									<strong>{person.name}</strong>
									<span class="th-muted role">{label}</span>
								</span>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			{#if episode.topics.length}
				<section aria-labelledby="topics-title">
					<h2 class="th-label" id="topics-title">Topics</h2>
					<p class="topics th-muted">{episode.topics.join(', ')}</p>
				</section>
			{/if}

			{#if data.playable}
				<section aria-labelledby="share-title">
					<h2 class="th-label" id="share-title">Embed this episode</h2>
					<textarea readonly rows="4" aria-label="Embed code" onfocus={(event) => event.currentTarget.select()}
						>{embedCode}</textarea
					>
					<button type="button" class="th-button copy" onclick={copyEmbed}>{copied ? 'Copied' : 'Copy embed code'}</button>
				</section>
			{/if}
		</aside>
	</div>
</article>

<style>
	.episode {
		padding-top: 28px;
	}
	.crumb {
		margin: 0 0 40px;
		font-size: var(--th-size-small);
	}
	.meta {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 18px;
		margin: 0 0 14px;
		font-size: var(--th-size-small);
	}
	h1 {
		font-size: var(--th-size-title);
		max-width: 20ch;
	}
	.lede {
		margin: 20px 0 0;
		max-width: 56ch;
		font-size: 1.15em;
		line-height: 1.45;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 14px 28px;
		margin-top: 28px;
	}
	.links {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 16px;
		margin: 0;
	}
	.embed {
		margin-top: 36px;
		max-width: 820px;
	}
	.columns {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 300px;
		gap: 64px;
		margin-top: 48px;
		padding-top: 32px;
		border-top: 1px solid var(--th-ink);
	}
	.main section + section,
	.side section + section {
		margin-top: 44px;
	}
	/* Chapters stay in view beside a long transcript, where there is room. */
	@media (min-width: 901px) and (min-height: 820px) {
		.side {
			position: sticky;
			top: 24px;
			align-self: start;
		}
	}
	.people {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.people li {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 6px 0;
	}
	.people img {
		width: 40px;
		height: 40px;
		border-radius: var(--th-radius-play);
		object-fit: cover;
		flex-shrink: 0;
	}
	.role {
		margin-left: 8px;
		font-size: var(--th-size-small);
	}
	.topics {
		margin: 0;
	}
	textarea {
		display: block;
		width: 100%;
		padding: 10px 12px;
		border: 1px solid var(--th-line);
		border-radius: var(--th-radius);
		background: var(--th-surface);
		color: var(--th-muted);
		font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
		font-size: 0.75rem;
		line-height: 1.45;
		resize: vertical;
	}
	.copy {
		margin-top: 10px;
	}

	@media (max-width: 900px) {
		.columns {
			grid-template-columns: 1fr;
			gap: 44px;
		}
		.side {
			order: -1;
		}
		.crumb {
			margin-bottom: 28px;
		}
	}
</style>
