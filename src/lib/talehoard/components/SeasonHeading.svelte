<script lang="ts">
	import type { StoryView } from '../types';

	let { season, main = false }: { season: NonNullable<StoryView['current']>; /** It is the page's own title. */ main?: boolean } = $props();
</script>

<header class="season" class:with-art={Boolean(season.imageUrl)}>
	{#if season.imageUrl}<img src={season.imageUrl} alt="" width="160" height="160" decoding="async" />{/if}
	<div>
		<svelte:element this={main ? 'h1' : 'h2'} class="th-display title">{season.label}{season.name ? `: ${season.name}` : ''}</svelte:element>
		{#if season.intro}<p>{season.intro}</p>{/if}
	</div>
</header>

<style>
	.season {
		padding: 32px 0 24px;
	}
	.with-art {
		display: flex;
		gap: 28px;
		align-items: center;
	}
	img {
		flex-shrink: 0;
		border-radius: var(--th-radius-art);
		object-fit: cover;
	}
	.title {
		font-size: var(--th-size-feature);
	}
	p {
		margin: 12px 0 0;
		max-width: 60ch;
		white-space: pre-line;
	}
	@media (max-width: 560px) {
		.with-art {
			display: block;
		}
		img {
			width: 112px;
			height: 112px;
			margin-bottom: 18px;
		}
	}
</style>
