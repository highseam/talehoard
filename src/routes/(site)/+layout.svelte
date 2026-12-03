<script lang="ts">
	import '$lib/talehoard/themes/index.css';
	import Player from '$lib/talehoard/components/Player.svelte';
	import { accentStyle } from '$lib/talehoard/themes';
	import type { LayoutData } from './$types';
	import type { Snippet } from 'svelte';

	let { data, children }: { data: LayoutData; children: Snippet } = $props();
</script>

<svelte:head>
	<link rel="alternate" type="application/rss+xml" title={data.show.title} href="/feed.xml" />
</svelte:head>

<div class="th-site" data-theme={data.show.theme} data-scheme={data.show.scheme} style={accentStyle(data.show.accent)}>
	<a class="skip" href="#main">Skip to content</a>
	<header class="site-header">
		<div class="th-wrap bar">
			<a class="brand" href="/">{data.show.title}</a>
			<nav aria-label="Site">
				<a href="/">Episodes</a>
				<a href="/feed.xml">RSS</a>
			</nav>
		</div>
	</header>

	<main id="main">
		{@render children()}
	</main>

	<footer class="site-footer">
		<div class="th-wrap foot th-muted">
			<span>{data.show.copyright ?? data.show.title}</span>
			<a href="/feed.xml">Podcast feed</a>
		</div>
	</footer>

	<Player />
</div>

<style>
	:global(body) {
		margin: 0;
	}
	.th-site {
		display: flex;
		flex-direction: column;
	}
	main {
		flex: 1;
	}
	.skip {
		position: absolute;
		left: -9999px;
	}
	.skip:focus {
		left: 12px;
		top: 12px;
		z-index: 60;
		padding: 8px 14px;
		background: var(--th-ink);
		color: var(--th-bg);
	}
	.bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		min-height: 64px;
	}
	.brand {
		font-weight: 700;
		text-decoration: none;
	}
	nav {
		display: flex;
		gap: 24px;
	}
	nav a {
		text-decoration: none;
		padding: 8px 0;
	}
	.brand:hover,
	nav a:hover {
		text-decoration: underline;
	}
	.site-footer {
		margin-top: 96px;
		border-top: 1px solid var(--th-line);
		font-size: var(--th-size-small);
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 8px 24px;
		padding-top: 24px;
		padding-bottom: 32px;
	}
</style>
