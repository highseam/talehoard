<script lang="ts">
	import type { PageData } from './$types';
	import DayChart from './DayChart.svelte';

	let { data }: { data: PageData } = $props();

	const count = new Intl.NumberFormat();
	const date = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
	const day = (value: string) => date.format(new Date(value.length === 10 ? `${value}T00:00:00Z` : value));

	const regions = (() => {
		try {
			return new Intl.DisplayNames(undefined, { type: 'region' });
		} catch {
			return null;
		}
	})();
	function countryName(code: string): string {
		if (!code) return 'Unknown';
		try {
			return regions?.of(code) ?? code;
		} catch {
			// Not a region code this browser knows: show it as it is.
			return code;
		}
	}

	const REASONS: Record<string, { label: string; why: string }> = {
		bot: { label: 'Bots and scripts', why: 'Crawlers, directory checks and command-line tools' },
		probe: { label: 'Two-byte probes', why: 'Apps testing the server before they stream' },
		datacentre: { label: 'Data centres', why: 'Requests from cloud hosting networks' },
		'no-agent': { label: 'No app named', why: 'Requests that did not say what they were' }
	};

	/** The biggest rows, with the long tail folded into one. */
	function leading<T extends { downloads: number }>(rows: T[], label: (row: T) => string, keep = 8) {
		const named = rows.slice(0, keep).map((row) => ({ label: label(row), downloads: row.downloads }));
		const rest = rows.slice(keep).reduce((sum, row) => sum + row.downloads, 0);
		return rest > 0 ? [...named, { label: 'Everything else', downloads: rest }] : named;
	}

	const report = $derived(data.available ? data.report : null);
	const rows = $derived(data.available ? data.rows : []);
	const apps = $derived(report ? leading(report.apps, (row) => row.app) : []);
	const countries = $derived(report ? leading(report.countries, (row) => countryName(row.country)) : []);
	const change = $derived.by(() => {
		if (!report || report.previous <= 0) return null;
		const percent = Math.round(((report.total - report.previous) / report.previous) * 100);
		const sign = percent > 0 ? '+' : percent < 0 ? '\u2212' : '';
		return `${sign}${Math.abs(percent)}% on the ${data.days} days before`;
	});
	const leftOut = $derived(report ? report.filtered.reduce((sum, row) => sum + row.requests, 0) : 0);
</script>

<svelte:head>
	<title>Downloads — Admin</title>
</svelte:head>

<div class="mb-6 flex flex-wrap items-end justify-between gap-4">
	<div>
		<h1 class="text-2xl font-semibold tracking-tight">Downloads</h1>
		<p class="mt-0.5 text-sm text-(--color-muted)">
			Counted by this site from its own audio requests. Days are in UTC.
		</p>
		{#if data.follows}
			<p class="mt-2 max-w-prose rounded-(--radius) border border-(--color-border) bg-(--color-elevate) px-3 py-2 text-sm">
				This site follows a show hosted elsewhere (its feed is at {data.follows}). The audio is served by that host,
				which is where the downloads are counted. Nothing is counted here for an episode that plays from there.
			</p>
		{/if}
	</div>
	<nav class="flex rounded-(--radius) border border-(--color-border) p-0.5 text-sm" aria-label="Period">
		{#each data.periods as period (period)}
			<a
				href="?days={period}"
				data-sveltekit-noscroll
				data-sveltekit-keepfocus
				aria-current={data.days === period ? 'true' : undefined}
				class="rounded-[calc(var(--radius)-2px)] px-3 py-1.5 {data.days === period
					? 'bg-(--color-fg) font-medium text-(--color-bg)'
					: 'text-(--color-muted) hover:text-(--color-fg)'}"
			>
				{period} days
			</a>
		{/each}
	</nav>
</div>

{#if !report}
	<p class="rounded-xl border border-dashed border-(--color-border) p-6 text-sm text-(--color-muted)">
		Downloads are stored in the site's D1 database, and this server is running without one. Start it with
		<code class="font-mono text-(--color-fg)">pnpm dev</code> or deploy it to Cloudflare and the counts appear here.
	</p>
{:else}
	<dl class="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
		<div class="rounded-xl border border-(--color-border) bg-(--color-elevate) p-4">
			<dt class="text-sm text-(--color-muted)">Last {data.days} days</dt>
			<dd class="mt-1 text-3xl font-semibold tabular-nums">{count.format(report.total)}</dd>
			<dd class="mt-1 text-xs text-(--color-muted)">{change ?? 'Nothing earlier to compare with yet'}</dd>
		</div>
		<div class="rounded-xl border border-(--color-border) bg-(--color-elevate) p-4">
			<dt class="text-sm text-(--color-muted)">Today so far</dt>
			<dd class="mt-1 text-3xl font-semibold tabular-nums">{count.format(report.today)}</dd>
			<dd class="mt-1 text-xs text-(--color-muted)">{day(report.to)}</dd>
		</div>
		<div class="rounded-xl border border-(--color-border) bg-(--color-elevate) p-4">
			<dt class="text-sm text-(--color-muted)">All time</dt>
			<dd class="mt-1 text-3xl font-semibold tabular-nums">{count.format(report.allTime)}</dd>
			<dd class="mt-1 text-xs text-(--color-muted)">
				{report.since ? `Since ${day(report.since)}` : 'Counting starts with the first download'}
			</dd>
		</div>
	</dl>

	{#if report.allTime === 0}
		<p class="mb-6 rounded-xl border border-dashed border-(--color-border) p-6 text-sm text-(--color-muted)">
			No downloads counted yet. A download is counted when a podcast app fetches at least a minute of an episode, or
			when someone plays a minute on this site. Your own plays while logged in here are left out, so open the site in
			a private window to try it.
		</p>
	{/if}

	<section class="mb-6 rounded-xl border border-(--color-border) bg-(--color-elevate) p-5" aria-labelledby="per-day">
		<h2 id="per-day" class="mb-3 font-semibold">Downloads per day</h2>
		<DayChart days={report.days} />
		<details class="mt-3 text-sm">
			<summary class="cursor-pointer text-(--color-muted) hover:text-(--color-fg)">Show as a table</summary>
			<table class="mt-3 w-full max-w-sm text-left tabular-nums">
				<thead class="text-xs text-(--color-muted)">
					<tr><th class="py-1 font-medium">Day</th><th class="py-1 text-right font-medium">Downloads</th></tr>
				</thead>
				<tbody class="divide-y divide-(--color-border)">
					{#each report.days.toReversed() as entry (entry.day)}
						<tr><td class="py-1">{day(entry.day)}</td><td class="py-1 text-right">{count.format(entry.downloads)}</td></tr>
					{/each}
				</tbody>
			</table>
		</details>
	</section>

	<section class="mb-6" aria-labelledby="by-episode">
		<h2 id="by-episode" class="mb-3 font-semibold">By episode</h2>
		{#if rows.length}
			<div class="overflow-x-auto rounded-xl border border-(--color-border) bg-(--color-elevate)">
				<table class="w-full text-left text-sm">
					<thead class="border-b border-(--color-border) text-xs text-(--color-muted)">
						<tr>
							<th class="px-4 py-2.5 font-medium">Episode</th>
							<th class="hidden px-4 py-2.5 font-medium sm:table-cell">Released</th>
							<th class="px-4 py-2.5 text-right font-medium whitespace-nowrap">Last {data.days} days</th>
							<th class="px-4 py-2.5 text-right font-medium whitespace-nowrap">All time</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-(--color-border)">
						{#each rows as row, index (row.episodeId ?? `file-${index}`)}
							<tr>
								<td class="max-w-0 truncate px-4 py-2.5 font-medium" style:width="60%">
									{#if row.episodeId}
										<a href="/admin/episodes/{row.episodeId}" class="hover:underline hover:underline-offset-4">{row.title}</a>
									{:else}
										<span class="text-(--color-muted)">{row.title}</span>
										<span class="ml-1 text-xs font-normal text-(--color-muted)">(no longer on an episode)</span>
									{/if}
								</td>
								<td class="hidden px-4 py-2.5 whitespace-nowrap text-(--color-muted) sm:table-cell">
									{row.publishedAt ? day(row.publishedAt) : ''}
								</td>
								<td class="px-4 py-2.5 text-right tabular-nums">{count.format(row.downloads)}</td>
								<td class="px-4 py-2.5 text-right tabular-nums">{count.format(row.allTime)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{:else}
			<p class="rounded-xl border border-dashed border-(--color-border) p-6 text-sm text-(--color-muted)">
				Episodes with audio show up here once they exist.
			</p>
		{/if}
	</section>

	<div class="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
		{#each [{ id: 'by-app', title: 'Where people listen', rows: apps, empty: 'Apps appear once downloads are counted.' }, { id: 'by-country', title: 'Countries', rows: countries, empty: 'Countries appear once the site is on Cloudflare.' }] as panel (panel.id)}
			{@const most = Math.max(1, ...panel.rows.map((row) => row.downloads))}
			<section class="rounded-xl border border-(--color-border) bg-(--color-elevate) p-5" aria-labelledby={panel.id}>
				<h2 id={panel.id} class="mb-3 font-semibold">{panel.title}</h2>
				{#if panel.rows.length}
					<ul class="space-y-2 text-sm">
						{#each panel.rows as row (row.label)}
							<li class="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_4.5rem] items-center gap-3">
								<span class="truncate">{row.label}</span>
								<span class="h-2" aria-hidden="true">
									<span
										class="block h-2 rounded-r bg-(--color-primary)"
										style:width="{Math.max(1, (row.downloads / most) * 100)}%"
									></span>
								</span>
								<span class="text-right tabular-nums">{count.format(row.downloads)}</span>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="text-sm text-(--color-muted)">{panel.empty}</p>
				{/if}
			</section>
		{/each}
	</div>

	<section class="rounded-xl border border-(--color-border) bg-(--color-elevate) p-5" aria-labelledby="method">
		<h2 id="method" class="font-semibold">How these are counted</h2>
		<div class="mt-2 max-w-prose space-y-2 text-sm text-(--color-muted)">
			<p>
				One listener counts once per episode per day, and only after at least a minute of audio. A listener is an
				internet address together with an app, turned into an anonymous code that changes every day. Addresses are
				never stored.
			</p>
			<p>
				Plays on this site count once a minute has been heard. Everything else is counted from the audio the app asked
				for, which can be a little more than it played.
			</p>
			<p>
				These rules follow the podcast industry's published measurement guidelines, but the numbers are this site's
				own and are not certified. For figures an advertiser will accept, add a tracking prefix in
				<a href="/admin/globals/show" class="text-(--color-fg) underline underline-offset-4">Show settings</a>.
			</p>
		</div>

		<h3 class="mt-5 text-sm font-medium">
			Left out in the last {data.days} days: {count.format(leftOut)}
			{leftOut === 1 ? 'request' : 'requests'}
		</h3>
		{#if report.filtered.length}
			<ul class="mt-2 divide-y divide-(--color-border) border-y border-(--color-border) text-sm">
				{#each report.filtered as row (row.reason)}
					<li class="flex items-baseline gap-3 py-2">
						<span class="min-w-0 flex-1">
							<span class="font-medium">{REASONS[row.reason]?.label ?? row.reason}</span>
							<span class="ml-1 text-(--color-muted)">{REASONS[row.reason]?.why ?? ''}</span>
						</span>
						<span class="tabular-nums">{count.format(row.requests)}</span>
					</li>
				{/each}
			</ul>
		{/if}
	</section>
{/if}
