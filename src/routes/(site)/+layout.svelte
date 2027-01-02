<script lang="ts">
	import '$lib/talehoard/themes/index.css';
	import Player from '$lib/talehoard/components/Player.svelte';
	import PreviewBar from '$lib/talehoard/components/PreviewBar.svelte';
	import { onNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { accentStyle } from '$lib/talehoard/themes';
	import { FONT_PRELOAD } from '$lib/talehoard/themes/fonts';
	import type { LayoutData } from './$types';
	import type { Snippet } from 'svelte';

	let { data, children }: { data: LayoutData; children: Snippet } = $props();

	const font = $derived(FONT_PRELOAD[data.show.theme]);
	const scheme = $derived(data.show.scheme);

	// Pages cross-fade on navigation where the browser supports it. The player
	// bar has its own transition name, so it holds still while they do.
	onNavigate((navigation) => {
		if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		return new Promise((resolve) => {
			document.startViewTransition(async () => {
				resolve();
				await navigation.complete;
			});
		});
	});
</script>

<svelte:head>
	{#if data.show.hidden}<meta name="robots" content="noindex, nofollow" />{/if}
	<link rel="alternate" type="application/rss+xml" title={data.show.title} href={data.show.feedHref} />
	{#if font}<link rel="preload" as="font" type="font/woff2" href={font} crossorigin="anonymous" />{/if}
	<!-- The browser's own chrome matches the page on phones. -->
	{#if scheme === 'auto'}
		<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)" />
		<meta name="theme-color" content="#000000" media="(prefers-color-scheme: dark)" />
	{:else}
		<meta name="theme-color" content={scheme === 'dark' ? '#000000' : '#ffffff'} />
	{/if}
</svelte:head>

<div class="th-site" data-theme={data.show.theme} data-scheme={data.show.scheme} style={accentStyle(data.show.accent)}>
	<a class="skip" href="#main">Skip to content</a>
	{#if data.preview}<PreviewBar showing={data.preview} />{/if}
	<header class="site-header">
		<div class="th-wrap bar" class:with-pages={data.menu.length > 0}>
			<a class="brand" href="/">{data.show.title}</a>
			<nav aria-label="Site">
				<a href="/">Episodes</a>
				{#each data.menu as item (item.href)}
					<a href={item.href} aria-current={page.url.pathname === item.href ? 'page' : undefined}>{item.label}</a>
				{/each}
				<a class="rss" href={data.show.feedHref}>RSS</a>
				{#if data.show.support[0]}
					<a href={data.show.support[0].url} rel="noopener" title={data.show.support[0].label}>Support</a>
				{/if}
			</nav>
		</div>
	</header>

	<main id="main">
		{@render children()}
	</main>

	<footer class="site-footer">
		<div class="th-wrap foot th-muted">
			<span>{data.show.copyright ?? data.show.title}</span>
			<a href={data.show.feedHref}>Podcast feed</a>
		</div>
	</footer>

	<Player />
</div>

<style>
	:global(body) {
		margin: 0;
	}
	/* A quick cross-fade between pages; the default is slow enough to notice. */
	:global(::view-transition-old(root)),
	:global(::view-transition-new(root)) {
		animation-duration: 140ms;
	}
	.site-header,
	.site-footer {
		padding-left: env(safe-area-inset-left, 0px);
		padding-right: env(safe-area-inset-right, 0px);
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
	nav a[aria-current='page'] {
		text-decoration: underline;
		text-decoration-color: currentColor;
	}
	/* A show with pages of its own can have a long menu: it takes a second line rather than squeeze the name. */
	.with-pages {
		flex-wrap: wrap;
		gap: 0 32px;
		padding-top: 10px;
		padding-bottom: 10px;
	}
	.with-pages nav {
		flex-wrap: wrap;
		gap: 0 24px;
	}
	.brand:hover,
	nav a:hover {
		text-decoration: underline;
	}
	/* On a phone three links crowd the show's name. The feed is also linked
	   from the home page and the footer, so it is the one to give way. */
	@media (max-width: 480px) {
		nav a.rss {
			display: none;
		}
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
