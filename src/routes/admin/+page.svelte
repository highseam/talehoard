<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const remaining = $derived(data.steps.filter((step) => !step.done).length);
	const others = $derived(data.collections.filter((c) => c.slug !== 'episodes'));

	// Release dates are days in the show's time zone. A new show has none, so
	// the first person to open the admin lends it their browser's.
	onMount(() => {
		if (!data.needsTimeZone) return;
		const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
		if (zone) void fetch('/admin/timezone', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ zone }) }).catch(() => {});
	});

	let adopting = $state(false);
	let adoptError = $state('');
	async function adopt() {
		adopting = true;
		adoptError = '';
		try {
			const res = await fetch('/admin/site-address', { method: 'POST' });
			if (!res.ok) throw new Error((await res.json().catch(() => null))?.message ?? 'That did not save.');
			await invalidateAll();
		} catch (err) {
			adoptError = err instanceof Error ? err.message : 'That did not save.';
		} finally {
			adopting = false;
		}
	}

	let copied = $state(false);
	async function copyFeed() {
		try {
			await navigator.clipboard.writeText(data.feedUrl);
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {
			copied = false;
		}
	}

	function when(iso: string | null): string {
		if (!iso) return '';
		return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(
			new Date(iso)
		);
	}
</script>

<div class="mb-8 flex flex-wrap items-center justify-between gap-4">
	<div class="flex items-center gap-4">
		{#if data.show.artworkUrl}
			<img src={data.show.artworkUrl} alt="" width="56" height="56" class="h-14 w-14 rounded-(--radius) object-cover" />
		{/if}
		<div>
			<h1 class="text-2xl font-semibold tracking-tight">{data.show.title}</h1>
			<p class="mt-0.5 text-sm text-(--color-muted)">
				{data.episodes.inFeed.toLocaleString()}
				{data.episodes.inFeed === 1 ? 'episode' : 'episodes'} in the feed{#if data.episodes.drafts > 0}, {data.episodes.drafts}
					in draft{/if}
			</p>
		</div>
	</div>
	<div class="flex flex-wrap gap-2">
		<a
			href="/"
			target="_blank"
			rel="noopener"
			class="rounded-(--radius) border border-(--color-border) px-3 py-2 text-sm font-medium hover:border-(--color-fg)"
		>
			View site
		</a>
		<a
			href="/admin/episodes/create"
			class="rounded-(--radius) bg-(--color-primary) px-3 py-2 text-sm font-semibold text-(--color-primary-fg) hover:opacity-90"
		>
			New episode
		</a>
	</div>
</div>

{#if data.follows}
	<section class="mb-8 rounded-xl border border-(--color-border) bg-(--color-elevate) p-5" aria-labelledby="follows-title">
		<h2 id="follows-title" class="font-semibold">This site follows the show at {data.follows.host}</h2>
		<p class="mt-2 max-w-prose text-sm text-(--color-muted)">
			The show is published there, and that is the feed podcast apps use. Episodes published there appear here by
			themselves, about an hour later at most once someone visits. There is no feed here to submit anywhere: this
			site’s feed address sends people to the host’s.
		</p>
		<p class="mt-3 text-sm">
			<a class="font-medium underline decoration-(--color-border) underline-offset-4 hover:decoration-(--color-fg)" href="/admin/import">
				See when it last checked, or check now
			</a>
		</p>
		{#if data.hidden}
			<p class="mt-4 rounded-(--radius) border border-(--color-border) bg-(--color-bg) px-3 py-2 text-sm">
				<strong class="font-medium">This site is being kept out of search.</strong>
				A website for the show is meant to be found: turn that off in
				<a class="underline" href="/admin/globals/show">Show settings</a> when you are ready.
			</p>
		{/if}
	</section>
{:else}
<section class="mb-8 rounded-xl border border-(--color-border) bg-(--color-elevate) p-5" aria-labelledby="setup-title">
	<div class="flex flex-wrap items-baseline justify-between gap-2">
		<h2 id="setup-title" class="font-semibold">
			{data.ready ? 'Ready for podcast apps' : 'Before you submit to podcast apps'}
		</h2>
		<p class="text-sm text-(--color-muted)">
			{data.ready ? 'Everything directories ask for is in place.' : `${remaining} of ${data.steps.length} left`}
		</p>
	</div>

	<ol class="mt-4 divide-y divide-(--color-border) border-y border-(--color-border)">
		{#each data.steps as step (step.label)}
			<li class="flex items-center gap-3 py-2.5 text-sm">
				<span
					class="grid h-5 w-5 shrink-0 place-items-center rounded-full border text-[11px] font-bold {step.done
						? 'border-(--color-success) bg-(--color-success) text-white'
						: 'border-(--color-border) text-transparent'}"
					aria-hidden="true">✓</span
				>
				<span class="flex-1">
					{#if step.done}
						<span class="text-(--color-muted)">{step.label}</span>
						<span class="sr-only">, done</span>
					{:else}
						<a href={step.href} class="font-medium underline decoration-(--color-border) underline-offset-4 hover:decoration-(--color-fg)">
							{step.label}
						</a>
						<span class="ml-2 text-(--color-muted)">{step.hint}</span>
					{/if}
				</span>
			</li>
		{/each}
	</ol>

	<div class="mt-4 flex flex-wrap items-center gap-3">
		<label for="feed-url" class="text-sm font-medium">Your feed</label>
		<input
			id="feed-url"
			readonly
			value={data.feedUrl}
			onfocus={(event) => event.currentTarget.select()}
			class="min-w-0 flex-1 rounded-(--radius) border border-(--color-border) bg-(--color-bg) px-3 py-2 font-mono text-xs"
		/>
		<button
			type="button"
			onclick={copyFeed}
			class="rounded-(--radius) border border-(--color-border) px-3 py-2 text-sm font-medium hover:border-(--color-fg)"
		>
			{copied ? 'Copied' : 'Copy'}
		</button>
	</div>
	<p class="mt-2 text-xs text-(--color-muted)">
		{#if data.ready}
			Paste this address into Apple Podcasts Connect and Spotify for Creators to list the show. You only do it once.
		{:else}
			This is the address you will give Apple Podcasts and Spotify once the steps above are done.
		{/if}
	</p>
	{#if data.address.canAdopt}
		<div class="mt-4 rounded-(--radius) border border-(--color-primary) px-3 py-3 text-sm">
			<p>
				<strong class="font-medium">You are using this site at {data.address.here.replace(/^https?:\/\//, '')}.</strong>
				Make that the show's address, and visitors and podcast apps that arrive anywhere else are sent here. The feed above moves with it.
			</p>
			<button
				type="button"
				onclick={adopt}
				disabled={adopting}
				class="mt-3 rounded-(--radius) bg-(--color-fg) px-3 py-2 text-sm font-medium text-(--color-bg) disabled:opacity-60"
			>
				{adopting ? 'Saving…' : "Make this the show's address"}
			</button>
			{#if adoptError}<p class="mt-2 text-(--color-danger)" role="alert">{adoptError}</p>{/if}
		</div>
	{:else if data.address.own && data.address.own !== data.address.here}
		<p class="mt-4 rounded-(--radius) border border-(--color-border) bg-(--color-bg) px-3 py-2 text-sm">
			<strong class="font-medium">The show's address is {data.address.own.replace(/^https?:\/\//, '')}.</strong>
			You are in the admin at {data.address.here.replace(/^https?:\/\//, '')}, which keeps working. Visitors and podcast apps that come here are sent on.
			<a class="underline" href="{data.address.own}/admin">Open the admin there</a>.
		</p>
	{:else if data.address.own}
		<p class="mt-2 text-xs text-(--color-muted)">
			<strong class="font-medium text-(--color-fg)">{data.address.own.replace(/^https?:\/\//, '')} is the show's address.</strong>
			Visitors and podcast apps that arrive at any other address are sent here. Change it in
			<a class="underline" href="/admin/globals/show">Show settings</a>.
		</p>
	{:else if data.address.free}
		<p class="mt-2 text-xs text-(--color-muted)">
			This is the free address every site starts with. To use a domain of your own, add it to this site in
			<a class="underline" href="https://dash.cloudflare.com/?to=/:account/workers-and-pages" target="_blank" rel="noopener">Cloudflare</a>
			(choose this site, then Domains), then open this admin at the new address: there will be one button to press here. Best done before you submit the
			feed anywhere.
		</p>
	{/if}
	{#if data.hidden}
		<p class="mt-4 rounded-(--radius) border border-(--color-border) bg-(--color-bg) px-3 py-2 text-sm">
			<strong class="font-medium">This site is being kept out of search.</strong>
			Its pages and feed ask search engines and podcast directories not to list them. Turn that off in
			<a class="underline" href="/admin/globals/show">Show settings</a> before you submit the feed.
		</p>
	{:else if !data.ready}
		<p class="mt-2 text-xs text-(--color-muted)">
			Not ready to be found yet? <a class="underline" href="/admin/globals/show">Show settings</a> has a switch, "Keep this site out of search", for
			a site that is live while you set it up.
		</p>
	{/if}
</section>
{/if}

<section class="mb-8" aria-labelledby="recent-title">
	<div class="mb-3 flex items-baseline justify-between">
		<h2 id="recent-title" class="font-semibold">Recently edited</h2>
		<a href="/admin/episodes" class="text-sm text-(--color-muted) hover:text-(--color-fg)">All episodes</a>
	</div>
	{#if data.recent.length}
		<ul class="divide-y divide-(--color-border) rounded-xl border border-(--color-border) bg-(--color-elevate)">
			{#each data.recent as episode (episode.id)}
				<li>
					<a href="/admin/episodes/{episode.id}" class="flex items-center gap-3 px-4 py-3 text-sm hover:bg-(--color-elevate-2)">
						<span class="min-w-0 flex-1 truncate font-medium">{episode.title}</span>
						<span
							class="shrink-0 rounded-full border px-2 py-0.5 text-xs {episode.status === 'Published'
								? 'border-(--color-success) text-(--color-success)'
								: 'border-(--color-border) text-(--color-muted)'}"
						>
							{episode.status}
						</span>
						<span class="hidden w-36 shrink-0 text-right text-xs text-(--color-muted) sm:block">{when(episode.updatedAt)}</span>
					</a>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="rounded-xl border border-dashed border-(--color-border) p-6 text-sm text-(--color-muted)">
			No episodes yet. <a href="/admin/episodes/create" class="font-medium text-(--color-fg) underline underline-offset-4">Create the first one</a>:
			a title, an audio file and a sentence about it are enough to publish.
		</p>
	{/if}
</section>

<div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
	{#if data.downloads !== null}
		<a
			href="/admin/stats"
			class="rounded-xl border border-(--color-border) bg-(--color-elevate) p-4 transition-colors hover:border-(--color-fg)"
		>
			<div class="flex items-baseline justify-between">
				<h2 class="font-medium">Downloads</h2>
				<span class="text-lg font-semibold tabular-nums">{new Intl.NumberFormat().format(data.downloads)}</span>
			</div>
			<p class="mt-1.5 text-xs text-(--color-muted)">In the last 7 days. Open for episodes, apps and countries.</p>
		</a>
	{/if}
	{#each others as col (col.slug)}
		<a
			href="/admin/{col.slug}"
			class="rounded-xl border border-(--color-border) bg-(--color-elevate) p-4 transition-colors hover:border-(--color-fg)"
		>
			<div class="flex items-baseline justify-between">
				<h2 class="font-medium">{col.labels.plural}</h2>
				<span class="text-lg font-semibold tabular-nums">{data.counts[col.slug] >= 0 ? data.counts[col.slug] : ''}</span>
			</div>
			{#if col.description}
				<p class="mt-1.5 text-xs text-(--color-muted)">{col.description}</p>
			{/if}
		</a>
	{/each}
</div>
