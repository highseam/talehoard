<script lang="ts">
	// Admin styles (Tailwind + highseam theme) load here, not in the root layout,
	// so the public site does not carry them.
	import '../../highseam.css';
	import { page } from '$app/state';
	import CommandPalette from 'highseam/admin/CommandPalette.svelte';
	import Toasts from 'highseam/admin/Toasts.svelte';
	import type { LayoutData } from './$types';
	import type { Snippet } from 'svelte';

	let { data, children }: { data: LayoutData; children: Snippet } = $props();

	function isActive(slug: string): boolean {
		return page.url.pathname.startsWith(`/admin/${slug}`);
	}

	// This frame is Talehoard's own, not highseam's AdminShell (1.9.0): the shell
	// has no place for an app's own pages (Overview, Downloads, Import, AI connection). Its
	// jump-to palette is a separate component, so that much is used here.
	let paletteOpen = $state(false);

	// On a phone the sidebar becomes a menu under the top bar. Going anywhere closes it.
	let menuOpen = $state(false);
	$effect(() => {
		void page.url.pathname;
		menuOpen = false;
	});
</script>

<svelte:head>
	<title>{data.title} — Admin</title>
</svelte:head>

<div data-hs-theme={data.theme} class="min-h-screen bg-(--color-bg) text-(--color-fg)">
<Toasts />
{#if data.user}<CommandPalette bind:open={paletteOpen} collections={data.collections} globals={data.globals} />{/if}
{#snippet links()}
				{#each [{ href: '/admin', label: 'Overview', active: page.url.pathname === '/admin' }, { href: '/admin/preview', label: 'Preview', active: isActive('preview') }, { href: '/admin/stats', label: 'Downloads', active: isActive('stats') }, { href: '/admin/import', label: 'Import', active: isActive('import') }, { href: '/admin/ai', label: 'AI connection', active: isActive('ai') }] as link (link.href)}
					<a
						href={link.href}
						aria-current={link.active ? 'page' : undefined}
						class="block rounded-(--radius) px-3 py-2 text-sm transition-colors {link.active
							? 'bg-(--color-elevate-2) font-medium text-(--color-primary)'
							: 'text-(--color-fg) hover:bg-(--color-elevate-2)'}"
					>
						{link.label}
					</a>
				{/each}
				<p class="px-2 pt-2 pb-1 text-[10px] font-semibold tracking-widest text-(--color-muted) uppercase">
					Collections
				</p>
				{#each data.collections as col (col.slug)}
					<a
						href="/admin/{col.slug}"
						class="block rounded-(--radius) px-3 py-2 text-sm transition-colors {isActive(col.slug)
							? 'bg-(--color-elevate-2) font-medium text-(--color-primary)'
							: 'text-(--color-fg) hover:bg-(--color-elevate-2)'}"
					>
						{col.labels.plural}
					</a>
				{/each}
				{#if data.globals.length > 0}
					<p class="px-2 pt-4 pb-1 text-[10px] font-semibold tracking-widest text-(--color-muted) uppercase">
						Globals
					</p>
					{#each data.globals as g (g.slug)}
						<a
							href="/admin/globals/{g.slug}"
							class="block rounded-(--radius) px-3 py-2 text-sm transition-colors {isActive(`globals/${g.slug}`)
								? 'bg-(--color-elevate-2) font-medium text-(--color-primary)'
								: 'text-(--color-fg) hover:bg-(--color-elevate-2)'}"
						>
							{g.label}
						</a>
					{/each}
				{/if}
{/snippet}

{#snippet account()}
			<div class="border-t border-(--color-border) p-3">
				<p class="truncate px-2 pb-2 text-xs text-(--color-muted)">{data.user?.email}</p>
				<form method="POST" action="/admin/logout">
					<button
						class="w-full rounded-(--radius) border border-(--color-border) px-3 py-1.5 text-left text-sm text-(--color-muted) hover:text-(--color-fg)"
					>
						Log out
					</button>
				</form>
			</div>
{/snippet}

{#if data.user}
	<div class="flex min-h-screen flex-col md:flex-row">
		<header class="flex items-center justify-between border-b border-(--color-border) bg-(--color-elevate) px-4 py-3 md:hidden">
			<a href="/admin" class="flex items-center gap-2">
				<span class="inline-block h-2.5 w-2.5 rounded-full bg-(--color-primary)"></span>
				<span class="font-semibold tracking-tight">{data.title}</span>
			</a>
			<button
				type="button"
				aria-expanded={menuOpen}
				aria-controls="admin-menu"
				onclick={() => (menuOpen = !menuOpen)}
				class="rounded-(--radius) border border-(--color-border) px-3 py-1.5 text-sm font-medium"
			>
				{menuOpen ? 'Close' : 'Menu'}
			</button>
		</header>
		{#if menuOpen}
			<div id="admin-menu" class="border-b border-(--color-border) bg-(--color-elevate) md:hidden">
				<nav class="space-y-0.5 p-3">
					{@render links()}
				</nav>
				{@render account()}
			</div>
		{/if}
		<aside class="hidden w-60 shrink-0 flex-col border-r border-(--color-border) bg-(--color-elevate) md:sticky md:top-0 md:flex md:h-screen">
			<a href="/admin" class="flex items-center gap-2 border-b border-(--color-border) px-5 py-4">
				<span class="inline-block h-2.5 w-2.5 rounded-full bg-(--color-primary)"></span>
				<span class="font-semibold tracking-tight">{data.title}</span>
			</a>
			<div class="px-3 pt-3">
				<button
					type="button"
					onclick={() => (paletteOpen = true)}
					class="flex w-full items-center gap-2 rounded-(--radius) border border-(--color-border) bg-(--color-bg) px-3 py-1.5 text-left text-sm text-(--color-muted) hover:border-(--color-primary) hover:text-(--color-fg)"
				>
					<span class="flex-1">Jump to…</span>
					<kbd class="rounded border border-(--color-border) px-1 text-[10px]">⌘K</kbd>
				</button>
			</div>
			<nav class="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-3">
				{@render links()}
			</nav>
			{@render account()}
		</aside>
		<main class="min-w-0 flex-1 p-4 md:p-8">
			{@render children()}
		</main>
	</div>
{:else}
	<main class="flex min-h-screen items-center justify-center p-6">
		{@render children()}
	</main>
{/if}
</div>
