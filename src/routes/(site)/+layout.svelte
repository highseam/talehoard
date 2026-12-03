<script lang="ts">
	import '$lib/talehoard/theme.css';
	import Player from '$lib/talehoard/components/Player.svelte';
	import type { LayoutData } from './$types';
	import type { Snippet } from 'svelte';

	let { data, children }: { data: LayoutData; children: Snippet } = $props();
</script>

<svelte:head>
	<link rel="alternate" type="application/rss+xml" title={data.show.title} href="/feed.xml" />
</svelte:head>

<div class="th-site">
	<a class="skip" href="#main">Skip to content</a>
	<header class="site-header">
		<div class="th-wrap bar">
			<a class="brand" href="/">
				{#if data.show.artworkUrl}
					<img src={data.show.artworkUrl} alt="" width="36" height="36" />
				{/if}
				<span>{data.show.title}</span>
			</a>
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
		<div class="th-wrap">
			<p>
				{data.show.copyright ?? data.show.title}
				<span aria-hidden="true">·</span>
				<a href="/feed.xml">Podcast feed</a>
				<span aria-hidden="true">·</span>
				Runs on Talehoard
			</p>
		</div>
	</footer>

	<Player />
</div>

<style>
	:global(body) {
		margin: 0;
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
		border-radius: 6px;
	}
	.site-header {
		border-bottom: 1px solid var(--th-line);
	}
	.bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		min-height: 64px;
	}
	.brand {
		display: inline-flex;
		align-items: center;
		gap: 12px;
		font-family: var(--th-font-display);
		font-size: 1.2rem;
		font-weight: 600;
		text-decoration: none;
	}
	.brand img {
		border-radius: 6px;
		display: block;
	}
	nav {
		display: flex;
		gap: 22px;
		font-size: 0.95rem;
		font-weight: 500;
	}
	nav a {
		text-decoration: none;
		padding: 8px 0;
	}
	nav a:hover {
		text-decoration: underline;
		text-decoration-color: var(--th-accent);
	}
	.site-footer {
		margin-top: 72px;
		padding: 28px 0 36px;
		border-top: 1px solid var(--th-line);
		color: var(--th-muted);
		font-size: 0.9rem;
	}
	.site-footer p {
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
</style>
