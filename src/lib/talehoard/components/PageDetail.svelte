<script lang="ts">
	/** A whole page: title, opening line, picture, body. Used by the site and by the admin's preview. */
	import PageBody from './PageBody.svelte';
	import type { PageRefs, PageView, ShowView } from '../types';

	let { page, refs, show, preview = false }: { page: PageView; refs: PageRefs; show: ShowView; preview?: boolean } = $props();
</script>

<article class="th-wrap page">
	<header>
		<h1 class="th-display">{page.title}</h1>
		{#if page.intro}<p class="intro">{page.intro}</p>{/if}
	</header>
	{#if page.image}
		<img class="lead" src={page.image.url} alt={page.image.alt} style:object-position={page.image.position} />
	{/if}
	<PageBody body={page.body} {refs} {show} {preview} />
</article>

<style>
	.page {
		padding-bottom: 64px;
	}
	header {
		padding: 48px 0 32px;
	}
	h1 {
		font-size: var(--th-size-title);
	}
	.intro {
		margin: 18px 0 0;
		max-width: 52ch;
		font-size: 1.15em;
		line-height: 1.45;
	}
	.lead {
		display: block;
		width: 100%;
		max-height: 440px;
		margin: 0 0 40px;
		object-fit: cover;
		border-radius: var(--th-radius-art);
	}
	@media (max-width: 720px) {
		header {
			padding: 28px 0 24px;
		}
	}
</style>
