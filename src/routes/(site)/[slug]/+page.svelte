<script lang="ts">
	import PageDetail from '$lib/talehoard/components/PageDetail.svelte';
	import { absolute } from '$lib/talehoard/url';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const page = $derived(data.page);
	const title = $derived(page.seoTitle ?? `${page.title} | ${data.show.title}`);
	const description = $derived(page.seoDescription ?? page.intro ?? `${page.title}, from ${data.show.title}.`);
	const url = $derived(`${data.origin}/${page.slug}`);
	const image = $derived(page.image?.url ?? data.show.artworkUrl);
</script>

<svelte:head>
	<title>{title}</title>
	<meta name="description" content={description} />
	<link rel="canonical" href={url} />
	<meta property="og:type" content="website" />
	<meta property="og:url" content={url} />
	<meta property="og:title" content={title} />
	<meta property="og:description" content={description} />
	{#if image}<meta property="og:image" content={absolute(data.origin, image)} />{/if}
</svelte:head>

<PageDetail {page} refs={data.refs} show={data.show} />
