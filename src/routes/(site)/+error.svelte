<script lang="ts">
	import { page } from '$app/state';

	const missing = $derived(page.status === 404);
</script>

<svelte:head>
	<title>{missing ? 'Page not found' : 'Something went wrong'}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="th-wrap error">
	<p class="th-muted th-num status">{page.status}</p>
	<h1 class="th-display">{missing ? 'This page is not here' : 'This page could not be loaded'}</h1>
	<p class="lede">
		{#if missing}
			The link may be old, or the episode may have been taken down.
		{:else}
			That is a problem at our end. Try again in a moment.
		{/if}
	</p>
	<p><a href="/">See all episodes</a></p>
</div>

<style>
	.error {
		padding-top: 72px;
		padding-bottom: 48px;
	}
	.status {
		margin: 0 0 12px;
		font-size: var(--th-size-small);
	}
	h1 {
		font-size: var(--th-size-title);
	}
	.lede {
		margin: 20px 0 24px;
		max-width: 48ch;
		font-size: 1.15em;
	}
</style>
