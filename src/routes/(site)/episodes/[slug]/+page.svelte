<script lang="ts">
	import EpisodePage from '$lib/talehoard/components/EpisodePage.svelte';
	import TeaserPage from '$lib/talehoard/components/TeaserPage.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

{#if data.episode}
	<EpisodePage episode={data.episode} show={data.show} origin={data.origin} playable={data.playable} startAt={data.startAt} />
{:else if data.teaser}
	<TeaserPage teaser={data.teaser} show={data.show} origin={data.origin} previewing={data.preview !== null} />
{/if}
