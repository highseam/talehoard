<script lang="ts">
	/**
	 * The body of a page: writing in a readable column, with pictures, players,
	 * people and buttons between. Something a block points at that is not there
	 * (a draft, a deleted picture) is left out; in the admin's preview a note
	 * stands in for it, so the writer is not left wondering.
	 */
	import RichTextRenderer from 'highseam/RichTextRenderer.svelte';
	import { parseRatio } from 'highseam/core/media.js';
	import Embed from './Embed.svelte';
	import PlayButton from './PlayButton.svelte';
	import { sections, type Section } from '../pages';
	import { formatDate, formatTime } from '../time';
	import type { ImageView, PageRefs, PageView, PersonView, ShowView } from '../types';

	let { body, refs, show, preview = false }: { body: PageView['body']; refs: PageRefs; show: ShowView; preview?: boolean } = $props();

	const parts = $derived(sections(body));

	function episodeFor(part: Extract<Section, { kind: 'episode' }>) {
		return part.id ? refs.episodes[part.id] : refs[part.otherwise];
	}
	function peopleFor(part: Extract<Section, { kind: 'people' }>): PersonView[] {
		if (part.ids.length) return part.ids.map((id) => refs.people[id]).filter(Boolean);
		return part.otherwise === 'everyone' ? refs.everyone : show.hosts;
	}
	function ratio(aspect: string | null): string | undefined {
		const found = aspect ? parseRatio(aspect) : null;
		return found ? `${found.w} / ${found.h}` : undefined;
	}
</script>

{#snippet picture(image: ImageView, aspect: string | undefined, alt: string, caption: string | null)}
	<figure>
		<img src={image.url} {alt} loading="lazy" class:crop={Boolean(aspect)} style:aspect-ratio={aspect} style:object-position={aspect ? image.position : undefined} />
		{#if caption || image.credit}
			<figcaption class="th-muted">{caption ?? ''}{#if image.credit}<span class="credit">{image.credit}</span>{/if}</figcaption>
		{/if}
	</figure>
{/snippet}

{#snippet absent(note: string)}
	{#if preview}<p class="absent th-muted">{note}</p>{/if}
{/snippet}

<div class="body">
	{#each parts as part, index (index)}
		{#if part.kind === 'prose'}
			<div class="th-prose prose"><RichTextRenderer content={part.nodes} /></div>
		{:else if part.kind === 'image'}
			{@const image = refs.images[part.id]}
			{#if image}
				<div class="single">{@render picture(image, ratio(part.aspect), image.alt, image.caption)}</div>
			{:else}
				{@render absent('A picture goes here. It appears once the draft is saved.')}
			{/if}
		{:else if part.kind === 'gallery'}
			<div class="gallery">
				{#each part.items as item (item.id)}
					{@const image = refs.images[item.id]}
					{#if image}{@render picture(image, '3 / 2', item.alt ?? image.alt, item.caption ?? image.caption)}{/if}
				{/each}
			</div>
		{:else if part.kind === 'embed'}
			{#if part.embed}
				<div class="single"><Embed embed={part.embed} /></div>
			{:else if part.url}
				<p><a href={part.url} rel="noopener">{part.url}</a></p>
			{/if}
		{:else if part.kind === 'episode'}
			{@const placed = episodeFor(part)}
			{#if placed}
				{@const { episode, playable } = placed}
				<section class="episode" aria-label={episode.title}>
					{#if episode.coverUrl}<img src={episode.coverUrl} alt="" width="120" height="120" loading="lazy" />{/if}
					<div>
						<h3 class="th-display"><a href="/episodes/{episode.slug}">{episode.title}</a></h3>
						{#if episode.excerpt}<p class="excerpt">{episode.excerpt}</p>{/if}
						<div class="actions">
							{#if playable}<PlayButton episode={playable} label="Play episode" />{/if}
							<p class="meta th-muted th-num">
								{#if episode.number}<span>Episode {episode.number}</span>{/if}
								<span>{formatDate(episode.publishedAt, show.language, 'short', show.timeZone)}</span>
								{#if episode.audio?.duration}<span>{formatTime(episode.audio.duration)}</span>{/if}
							</p>
						</div>
					</div>
				</section>
			{:else}
				{@render absent(part.id ? 'An episode goes here. It appears once this draft is saved and the episode is out.' : 'An episode goes here, once the show has one out.')}
			{/if}
		{:else if part.kind === 'people'}
			{@const people = peopleFor(part)}
			{#if people.length}
				<ul class="people">
					{#each people as person (person.id)}
						<li>
							{#if person.photoUrl}<img src={person.photoUrl} alt="" width="96" height="96" loading="lazy" />{/if}
							<div>
								<h3>{#if person.slug}<a href="/people/{person.slug}">{person.name}</a>{:else}{person.name}{/if}</h3>
								{#if person.role}<p class="th-muted">{person.role}</p>{/if}
								{#if part.bios && person.bio}<p class="bio">{person.bio}</p>{/if}
							</div>
						</li>
					{/each}
				</ul>
			{:else}
				{@render absent(part.ids.length ? 'People go here. They appear once the draft is saved.' : 'People go here, once the show has some. Add them under People.')}
			{/if}
		{:else if part.kind === 'button'}
			<p class="press"><a class="th-button" href={part.href} rel={part.href.startsWith('http') ? 'noopener' : undefined}>{part.label}</a></p>
		{/if}
	{/each}
</div>

<style>
	.body > :global(* + *) {
		margin-top: 36px;
	}
	/* The writing's own margins do not add to the space around a block. */
	.prose :global(.rt > :first-child) {
		margin-top: 0;
	}
	.prose :global(.rt > :last-child) {
		margin-bottom: 0;
	}
	/* A heading belongs to the block that follows it. */
	.prose:has(:global(.rt > :is(h2, h3):last-child)) + :global(*) {
		margin-top: 16px;
	}
	.single {
		max-width: 52rem;
	}
	figure {
		margin: 0;
	}
	figure img {
		display: block;
		max-width: 100%;
		height: auto;
		border-radius: var(--th-radius-art);
	}
	figure img.crop {
		width: 100%;
		object-fit: cover;
	}
	figcaption {
		margin-top: 8px;
		font-size: var(--th-size-small);
	}
	.credit:not(:first-child) {
		margin-left: 0.6em;
	}
	.gallery {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 240px), 1fr));
		gap: 20px;
	}
	.episode {
		display: flex;
		gap: 24px;
		padding: 24px 0;
		border-top: 1px solid var(--th-line);
		border-bottom: 1px solid var(--th-line);
	}
	.episode > img {
		flex-shrink: 0;
		border-radius: var(--th-radius-art);
		object-fit: cover;
	}
	.episode h3 {
		font-size: var(--th-size-feature);
	}
	h3 a {
		text-decoration: none;
	}
	h3 a:hover {
		text-decoration: underline;
	}
	.excerpt {
		margin: 10px 0 0;
		max-width: 60ch;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 14px 24px;
		margin-top: 18px;
	}
	.meta {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 18px;
		margin: 0;
		font-size: var(--th-size-small);
	}
	.people {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr));
		gap: 32px 40px;
	}
	.people li {
		display: flex;
		gap: 20px;
		align-items: flex-start;
	}
	.people img {
		width: 96px;
		height: 96px;
		border-radius: 50%;
		object-fit: cover;
		flex-shrink: 0;
	}
	.people h3 {
		margin: 6px 0 2px;
		font-size: var(--th-size-row);
	}
	.people p {
		margin: 0;
		font-size: var(--th-size-small);
	}
	.people .bio {
		margin-top: 8px;
		max-width: 48ch;
	}
	.press {
		margin-bottom: 0;
	}
	.absent {
		margin-bottom: 0;
		padding: 16px 20px;
		border: 1px dashed var(--th-line);
		font-size: var(--th-size-small);
	}
	@media (max-width: 560px) {
		.episode {
			flex-direction: column;
			gap: 16px;
		}
	}
</style>
