<script lang="ts">
	/** The seasons of a show told in order. Links, so each has an address to share. Nothing at all when there is only one. */
	import type { SeasonTab } from '../types';

	let { tabs, current }: { tabs: SeasonTab[]; current: string | null } = $props();
</script>

{#if tabs.length > 1}
	<nav class="tabs" aria-label="Seasons">
		<ul>
			{#each tabs as tab (tab.key)}
				<li><a href={tab.href} aria-current={tab.key === current ? 'page' : undefined}>{tab.label}</a></li>
			{/each}
		</ul>
	</nav>
{/if}

<style>
	/* Many seasons on a narrow screen: the row slides, and the page does not. */
	.tabs {
		overflow-x: auto;
		scrollbar-width: thin;
		border-bottom: 1px solid var(--th-line);
	}
	ul {
		display: flex;
		gap: 28px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	a {
		display: block;
		padding: 12px 0 11px;
		border-bottom: 3px solid transparent;
		color: var(--th-muted);
		font-weight: 600;
		text-decoration: none;
		white-space: nowrap;
	}
	a:hover {
		color: var(--th-ink);
	}
	a[aria-current='page'] {
		color: var(--th-ink);
		border-bottom-color: var(--th-accent);
	}
</style>
