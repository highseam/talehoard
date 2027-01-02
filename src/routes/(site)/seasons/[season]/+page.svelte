<script lang="ts">
	import SeasonHeading from '$lib/talehoard/components/SeasonHeading.svelte';
	import SeasonList from '$lib/talehoard/components/SeasonList.svelte';
	import SeasonTabs from '$lib/talehoard/components/SeasonTabs.svelte';
	import { absolute } from '$lib/talehoard/url';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const show = $derived(data.show);
	const title = $derived(`${data.current.label}${data.current.name ? `: ${data.current.name}` : ''} | ${show.title}`);
	const description = $derived(data.current.intro ?? `${data.current.label} of ${show.title}.`);
	const picture = $derived(data.current.imageUrl ?? show.artworkUrl);
</script>

<svelte:head>
	<title>{title}</title>
	<meta name="description" content={description} />
	<link rel="canonical" href="{data.origin}/seasons/{data.current.key}" />
	<meta property="og:type" content="website" />
	<meta property="og:title" content={title} />
	<meta property="og:description" content={description} />
	{#if picture}<meta property="og:image" content={absolute(data.origin, picture)} />{/if}
</svelte:head>

<div class="th-wrap page">
	<SeasonTabs tabs={data.story.tabs} current={data.current.key} />
	<SeasonHeading season={data.current} main />
	<SeasonList items={data.story.items} {show} />
</div>

<style>
	.page {
		padding-top: 28px;
	}
</style>
