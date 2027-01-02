<script lang="ts">
	/**
	 * The whole episode page below the <head>: used by the public episode
	 * route and by the admin's live preview, so the two cannot drift apart.
	 */
	import RichTextRenderer from 'highseam/RichTextRenderer.svelte';
	import Chapters from './Chapters.svelte';
	import Embed from './Embed.svelte';
	import Story from './Story.svelte';
	import PlayButton from './PlayButton.svelte';
	import Transcript from './Transcript.svelte';
	import { named } from '../chapters';
	import { platformLabel } from '../preset';
	import { placeText } from '../seasons';
	import { formatDate, formatTime } from '../time';
	import type { EpisodeView, PlayerEpisode, ShowView } from '../types';

	let {
		episode,
		show,
		origin,
		playable,
		startAt = null
	}: {
		episode: EpisodeView;
		show: ShowView;
		origin: string;
		playable: PlayerEpisode | null;
		/** Seconds to start from, when the page was opened with ?t=. */
		startAt?: number | null;
	} = $props();

	const people = $derived([
		...episode.hosts.map((person) => ({ person, label: person.role ?? (person.fictional ? null : 'Host') })),
		...episode.guests.map((person) => ({ person, label: person.role ?? (person.fictional ? null : 'Guest') }))
	]);
	const date = $derived(formatDate(episode.publishedAt, show.language, 'long', show.timeZone));

	const embedCode = $derived(
		`<iframe src="${origin}/embed/${episode.slug}" title="${episode.title.replace(/"/g, '&quot;')}" width="100%" height="180" frameborder="0" loading="lazy"></iframe>`
	);
	// Where the transcript goes is the show's choice. Tabs only make sense with
	// both notes and a transcript to switch between.
	// Chapters with pictures: the storybook takes the place of the small cover.
	const pictured = $derived(Boolean(playable) && episode.chapters.some((chapter) => chapter.image));
	const layout = $derived(show.transcriptLayout);
	const hasNotes = $derived(Boolean(episode.notes));
	const hasTranscript = $derived(episode.transcript.length > 0);
	const tabbed = $derived(layout === 'tabs' && hasNotes && hasTranscript);
	let tab = $state<'notes' | 'transcript'>('notes');
	$effect(() => {
		// A link to #transcript, or to a moment (?t=), opens on the transcript.
		if (tabbed && (location.hash === '#transcript' || startAt !== null)) tab = 'transcript';
	});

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
</script>

<article class="th-wrap episode">
	<header class="head" class:with-art={Boolean(episode.coverUrl) && !pictured}>
		<p class="crumb"><a href="/">All episodes</a></p>
		<!-- An episode's own picture sits beside its title. One that has none
		     keeps the page as it was: the show's cover is on the home page. -->
		{#if episode.coverUrl && !pictured}
			<img class="cover" src={episode.coverUrl} alt="" width="240" height="240" decoding="async" />
		{/if}
		<div class="words">
		<p class="meta th-muted th-num">
			{#if episode.episodeType === 'bonus' && show.order === 'story'}<span>{show.bonusLabel}</span>
			{:else if show.order === 'story' && episode.season !== null}<span>{placeText(episode)}</span>
			{:else if episode.number}<span>Episode {episode.number}</span>{/if}
			{#if date}<span>{date}</span>{/if}
			{#if episode.audio?.duration}<span>{formatTime(episode.audio.duration)}</span>{/if}
		</p>
		<h1 class="th-display">{episode.title}</h1>
		{#if episode.excerpt}<p class="lede">{episode.excerpt}</p>{/if}
		{#if episode.after && placeText(episode.after)}
			<p class="fits">
				Best after {#if episode.after.slug}<a href="/episodes/{episode.after.slug}">{placeText(episode.after).toLowerCase()}</a>{:else}{placeText(episode.after).toLowerCase()}{/if}
			</p>
		{/if}

		<div class="actions">
			{#if playable}
				<PlayButton
					episode={playable}
					at={startAt ?? undefined}
					label={startAt ? `Play from ${formatTime(startAt)}` : 'Play episode'}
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
		</div>
	</header>

	{#if pictured && playable}
		<Story chapters={episode.chapters} segments={episode.transcript} episode={playable} cover={episode.coverUrl ?? show.artworkUrl} />
	{/if}

	{#if episode.embed}
		<div class="embed"><Embed embed={episode.embed} /></div>
	{/if}

	<div class="columns">
		<div class="main">
			{#if tabbed}
				<!-- Both panels stay in the page, for search engines and for find-in-page; one is hidden. -->
				<div class="tabs" role="tablist" aria-label="Show notes and transcript">
					<button type="button" role="tab" id="tab-notes" aria-controls="panel-notes" aria-selected={tab === 'notes'} onclick={() => (tab = 'notes')}>
						Show notes
					</button>
					<button
						type="button"
						role="tab"
						id="tab-transcript"
						aria-controls="panel-transcript"
						aria-selected={tab === 'transcript'}
						onclick={() => (tab = 'transcript')}
					>
						Transcript
					</button>
				</div>
				<div role="tabpanel" id="panel-notes" aria-labelledby="tab-notes" hidden={tab !== 'notes'}>
					<div class="th-prose"><RichTextRenderer content={episode.notes as never} /></div>
				</div>
				<div role="tabpanel" id="panel-transcript" aria-labelledby="tab-transcript" hidden={tab !== 'transcript'}>
					<Transcript segments={episode.transcript} episode={playable} preview={Infinity} />
				</div>
			{:else}
				{#if hasNotes}
					<section aria-labelledby="notes-title">
						<h2 class="th-label" id="notes-title">Show notes</h2>
						<div class="th-prose"><RichTextRenderer content={episode.notes as never} /></div>
					</section>
				{/if}

				{#if hasTranscript}
					<section aria-labelledby="transcript-title" id="transcript">
						<h2 class="th-label" id="transcript-title">Transcript</h2>
						{#if layout === 'page'}
							<!-- The opening lines here; the whole of it on its own page. -->
							<Transcript segments={episode.transcript} episode={playable} preview={4} moreHref="/episodes/{episode.slug}/transcript" />
						{:else if layout === 'tabs'}
							<Transcript segments={episode.transcript} episode={playable} preview={Infinity} />
						{:else}
							<Transcript segments={episode.transcript} episode={playable} />
						{/if}
					</section>
				{/if}
			{/if}
		</div>

		<aside class="side">
			{#if named(episode.chapters).length}
				<section aria-labelledby="chapters-title">
					<h2 class="th-label" id="chapters-title">Chapters</h2>
					<Chapters chapters={episode.chapters} episode={playable} />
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
									{#if person.slug}
										<a class="name" href="/people/{person.slug}">{person.name}</a>
									{:else}
										<strong>{person.name}</strong>
									{/if}
									{#if label}<span class="th-muted role">{label}</span>{/if}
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

			{#if show.support.length}
				<section aria-labelledby="support-title">
					<h2 class="th-label" id="support-title">Support the show</h2>
					<ul class="support">
						{#each show.support as link, index (link.url)}
							<li><a class:th-button={index === 0} href={link.url} rel="noopener">{link.label}</a></li>
						{/each}
					</ul>
				</section>
			{/if}

			{#if playable}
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
	.support {
		display: grid;
		gap: 10px;
		justify-items: start;
		margin: 0;
		padding: 0;
		list-style: none;
		font-size: var(--th-size-small);
	}
	.episode {
		padding-top: 28px;
	}
	.crumb {
		margin: 0 0 40px;
		font-size: var(--th-size-small);
	}
	.with-art {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 240px;
		column-gap: 56px;
		align-items: start;
	}
	.with-art .crumb {
		grid-column: 1 / -1;
	}
	.with-art .words {
		grid-column: 1;
		grid-row: 2;
	}
	.cover {
		grid-column: 2;
		grid-row: 2;
		display: block;
		width: 100%;
		height: auto;
		aspect-ratio: 1;
		object-fit: cover;
		border-radius: var(--th-radius-art);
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
	.fits {
		margin: 14px 0 0;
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
	.tabs {
		display: flex;
		gap: 24px;
		border-bottom: 1px solid var(--th-line);
		margin-bottom: 20px;
	}
	.tabs button {
		appearance: none;
		background: none;
		border: 0;
		border-bottom: 3px solid transparent;
		margin-bottom: -1px;
		padding: 0 0 10px;
		font: inherit;
		font-size: var(--th-label-size);
		font-weight: var(--th-label-weight);
		color: var(--th-muted);
		cursor: pointer;
	}
	.tabs button:hover {
		color: var(--th-ink);
	}
	.tabs button[aria-selected='true'] {
		color: var(--th-ink);
		border-bottom-color: var(--th-accent);
	}
	.people a.name {
		font-weight: 700;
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
		/* A narrow screen: the picture goes above the words, small enough to
		   leave the title on the first screen. */
		.with-art {
			display: block;
		}
		.cover {
			width: 128px;
			margin-bottom: 22px;
		}
	}
</style>
