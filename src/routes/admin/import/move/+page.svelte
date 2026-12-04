<script lang="ts">
	import { onMount } from 'svelte';
	import type { PageData } from './$types';
	import type { MoveCandidate, MoveResult, RedirectState } from '$lib/talehoard/import/move';

	let { data }: { data: PageData } = $props();

	/** Episodes copied at once. Each is one request that lasts as long as its file takes. */
	const TOGETHER = 3;

	const number = new Intl.NumberFormat();
	const plural = (n: number, one: string, many = `${one}s`) => `${number.format(n)} ${n === 1 ? one : many}`;
	function size(bytes: number): string {
		if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
		return `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`;
	}

	async function call<T>(path: string, body?: unknown): Promise<T> {
		const response = await fetch(`/admin/import/move/${path}`, {
			method: body === undefined ? 'GET' : 'POST',
			headers: body === undefined ? undefined : { 'content-type': 'application/json' },
			body: body === undefined ? undefined : JSON.stringify(body)
		});
		if (!response.ok) {
			const problem = (await response.json().catch(() => null)) as { message?: string } | null;
			throw new Error(problem?.message ?? `The server answered ${response.status}.`);
		}
		return response.json() as Promise<T>;
	}

	// --- 1. The audio -----------------------------------------------------------
	let waiting = $state.raw<MoveCandidate[] | null>(null);
	let listError = $state('');
	let covers = $state(true);
	let running = $state(false);
	let stopping = $state(false);
	/** The last run ended because Stop was pressed, not because it ran out of episodes. */
	let stopped = $state(false);
	let total = $state(0);
	let moved = $state(0);
	let movedBytes = $state(0);
	let failed = $state.raw<{ title: string; message: string }[]>([]);
	let artworkNote = $state('');
	let queue: MoveCandidate[] = [];

	async function list() {
		try {
			waiting = (await call<{ episodes: MoveCandidate[] }>('list')).episodes;
		} catch (err) {
			listError = err instanceof Error ? err.message : String(err);
		}
	}
	onMount(list);

	const stated = $derived((waiting ?? []).reduce((sum, episode) => sum + episode.bytes, 0));
	const unsized = $derived((waiting ?? []).filter((episode) => !episode.bytes).length);
	const started = $derived(running || moved > 0 || failed.length > 0);
	const left = $derived(Math.max(0, total - moved - failed.length));

	async function worker() {
		for (;;) {
			const episode = stopping ? undefined : queue.shift();
			if (!episode) return;
			let result: MoveResult;
			try {
				result = await call<MoveResult>('episode', { id: episode.id, covers });
			} catch (err) {
				result = { status: 'failed', message: err instanceof Error ? err.message : String(err) };
			}
			if (result.status === 'failed') {
				failed = [...failed, { title: episode.title, message: result.message ?? 'It did not say why.' }];
			} else {
				moved += 1;
				movedBytes += result.bytes ?? 0;
			}
		}
	}

	async function run() {
		if (running || !waiting?.length) return;
		queue = [...waiting];
		total = queue.length;
		moved = 0;
		movedBytes = 0;
		failed = [];
		running = true;
		stopping = false;
		try {
			if (data.artworkElsewhere && !artworkNote) {
				const art = await call<{ copied: boolean }>('artwork', {}).catch(() => ({ copied: false }));
				artworkNote = art.copied ? 'Show artwork copied.' : 'The show artwork could not be copied; upload it in Show settings.';
			}
			await Promise.all(Array.from({ length: TOGETHER }, worker));
		} finally {
			stopped = stopping && queue.length > 0;
			running = false;
			stopping = false;
			await list();
		}
	}

	// --- 2. Listeners -----------------------------------------------------------
	let checking = $state(false);
	let redirect = $state.raw<{ state: RedirectState; lands: string | null } | null>(null);
	let checkError = $state('');
	// svelte-ignore state_referenced_locally — seeded from show settings; the buttons below change both
	let announced = $state(data.moved);
	// svelte-ignore state_referenced_locally
	let locked = $state(data.locked);
	let saving = $state(false);
	let copied = $state(false);

	async function check() {
		checking = true;
		checkError = '';
		try {
			redirect = await call<{ state: RedirectState; lands: string | null }>('check', {});
		} catch (err) {
			checkError = err instanceof Error ? err.message : String(err);
		} finally {
			checking = false;
		}
	}

	async function announce(changes: { moved?: boolean; locked?: boolean }) {
		saving = true;
		checkError = '';
		try {
			const saved = await call<{ moved: boolean; locked: boolean }>('announce', changes);
			announced = saved.moved;
			locked = saved.locked;
		} catch (err) {
			checkError = err instanceof Error ? err.message : String(err);
		} finally {
			saving = false;
		}
	}

	async function copyFeed() {
		await navigator.clipboard?.writeText(data.feedUrl).catch(() => {});
		copied = true;
		setTimeout(() => (copied = false), 1500);
	}

	const VERDICT: Record<RedirectState, string> = {
		moved: 'The old address now sends everyone here, for good. Apps pick that up the next time they check the feed.',
		temporary:
			'The old address sends people here, but as a temporary redirect, which apps read as “ask again later”. Ask the old host for a permanent (301) one.',
		elsewhere: 'The old address redirects somewhere that is not this site’s feed.',
		'not-yet': 'The old address still serves the old feed. Set the redirect at your old host, give it a few minutes, then check again.',
		unreachable: 'The old address could not be reached.'
	};

	const card = 'rounded-xl border border-(--color-border) bg-(--color-elevate) p-5';
	const primary =
		'inline-flex items-center gap-2 rounded-(--radius) bg-(--color-primary) px-4 py-2 text-sm font-medium text-(--color-primary-fg) disabled:opacity-40';
	const secondary =
		'inline-flex items-center gap-2 rounded-(--radius) border border-(--color-border) px-4 py-2 text-sm font-medium hover:border-(--color-fg) disabled:opacity-40';
</script>

<svelte:head>
	<title>Move a show here — Admin</title>
</svelte:head>

<div class="max-w-3xl">
	<a href="/admin/import" class="text-sm text-(--color-muted) hover:text-(--color-fg)">← Import</a>
	<h1 class="mt-1 text-2xl font-semibold tracking-tight">Move a show here</h1>
	<p class="mt-2 max-w-prose text-sm text-(--color-muted)">
		Import brought the episodes across; this brings their audio. Each file is copied from its old host into this
		site's own storage and the episode is pointed at the copy. Then the old feed is sent here, and the show lives on
		this site from then on.
	</p>

	<section class="{card} mt-6" aria-labelledby="audio-title" aria-live="polite">
		<h2 id="audio-title" class="font-semibold">1. Bring the audio here</h2>

		{#if !data.storage}
			<p class="mt-2 text-sm text-(--color-muted)">
				Audio is kept in the site's R2 bucket, and this server is running without one. Start it with
				<code class="font-mono text-(--color-fg)">pnpm dev</code> or deploy it to Cloudflare.
			</p>
		{:else if listError}
			<p class="mt-2 text-sm text-(--color-danger)" role="alert">{listError}</p>
		{:else if waiting === null}
			<p class="mt-2 text-sm text-(--color-muted)">Looking for episodes that play from another host…</p>
		{:else}
			<p class="mt-2 text-sm text-(--color-muted)">
				{#if running}
					{number.format(moved)} of {number.format(total)} moved{movedBytes ? `, ${size(movedBytes)} so far` : ''}. Keep this
					page open; closing it only pauses the move.
				{:else if started && !waiting.length}
					Done. {plural(moved, 'episode')} moved, {size(movedBytes)}. Every episode now plays from this site.
				{:else if started}
					{plural(moved, 'episode')} moved{movedBytes ? `, ${size(movedBytes)}` : ''}.
					{#if stopped}
						Stopped with {number.format(waiting.length)} still to go.
					{:else}
						{plural(waiting.length, 'episode')} could not be moved and still {waiting.length === 1 ? 'plays' : 'play'} from the
						old host.
					{/if}
				{:else if waiting.length}
					{plural(waiting.length, 'episode')} still {waiting.length === 1 ? 'plays' : 'play'} from another host{#if stated > 0}, about {size(stated)} by the old feed's own figures{unsized
							? ` (${number.format(unsized)} with no size stated)`
							: ''}{:else}. The old feed does not say how big the files are{/if}.
				{:else}
					Every episode's audio is stored here. Nothing to move.
				{/if}
			</p>

			{#if total > 0 && (running || started)}
				<div
					class="mt-3 h-1.5 overflow-hidden rounded-full bg-(--color-elevate-2)"
					role="progressbar"
					aria-label="Move progress"
					aria-valuemin="0"
					aria-valuemax={total}
					aria-valuenow={moved}
				>
					<div class="h-full rounded-full bg-(--color-primary) transition-[width] duration-300" style:width="{(moved / total) * 100}%"></div>
				</div>
			{/if}
			{#if artworkNote}<p class="mt-3 text-sm text-(--color-muted)">{artworkNote}</p>{/if}

			{#if waiting.length || running}
				<label class="mt-4 flex gap-3 text-sm">
					<input type="checkbox" class="mt-0.5 h-4 w-4 shrink-0 accent-(--color-primary)" bind:checked={covers} disabled={running} />
					<span>
						<span class="font-medium">Bring episode covers too</span>
						<span class="block text-(--color-muted)">An episode with its own picture gets a copy of it in Media.</span>
					</span>
				</label>
				<div class="mt-4 flex flex-wrap items-center gap-2">
					{#if running}
						<button type="button" class={secondary} disabled={stopping} onclick={() => (stopping = true)}>
							{stopping ? `Stopping after ${left > TOGETHER ? 'these' : 'the last'}` : 'Stop'}
						</button>
					{:else}
						<button type="button" class={primary} onclick={run}>
							{started ? `Carry on with ${plural(waiting.length, 'episode')}` : `Move ${plural(waiting.length, 'episode')}`}
						</button>
					{/if}
				</div>
			{/if}

			{#if failed.length}
				<details class="mt-4 text-sm" open={failed.length <= 5}>
					<summary class="cursor-pointer font-medium">{plural(failed.length, 'episode')} not moved</summary>
					<p class="mt-1 text-(--color-muted)">They still play from the old host. Carry on to try them again.</p>
					<ul class="mt-2 space-y-1.5 text-(--color-muted)">
						{#each failed as item, index (index)}
							<li><span class="text-(--color-fg)">{item.title}</span>: {item.message}</li>
						{/each}
					</ul>
				</details>
			{/if}

			{#if !started && waiting.length}
				<ul class="mt-5 max-w-prose list-disc space-y-1.5 border-t border-(--color-border) pt-4 pl-5 text-sm text-(--color-muted)">
					<li>Nothing is deleted at the old host, and an episode only switches to its copy once the whole file is here.</li>
					<li>
						The copy is the file the old address serves today. If that host adds adverts to the audio as it is
						downloaded, they will be in the copy: upload your own original over it, or switch the adverts off there first.
					</li>
					<li>From then on downloads of a moved episode are counted here, and storage for it is on your Cloudflare account.</li>
				</ul>
			{/if}
		{/if}
	</section>

	<section class="{card} mt-6" aria-labelledby="listeners-title">
		<h2 id="listeners-title" class="font-semibold">2. Send listeners here</h2>
		{#if !data.importedFrom}
			<p class="mt-2 text-sm text-(--color-muted)">
				This show was not imported from a feed, so there is no old address to redirect.
			</p>
		{:else}
			<p class="mt-2 max-w-prose text-sm text-(--color-muted)">
				Podcast apps and directories keep asking the old address until it tells them the show has moved. That is
				set at your old host, not here: look for “redirect feed” or “leaving” in its settings and give it this address.
				{#if waiting?.length}Do it once the audio above is here.{/if}
			</p>
			<div class="mt-3 flex flex-wrap items-center gap-2">
				<label for="new-feed" class="sr-only">This site's feed</label>
				<input
					id="new-feed"
					readonly
					value={data.feedUrl}
					onfocus={(event) => event.currentTarget.select()}
					class="min-w-0 flex-1 rounded-(--radius) border border-(--color-border) bg-(--color-bg) px-3 py-2 font-mono text-xs"
				/>
				<button type="button" class={secondary} onclick={copyFeed}>{copied ? 'Copied' : 'Copy'}</button>
			</div>

			<div class="mt-4 flex flex-wrap items-center gap-3">
				<button type="button" class={secondary} disabled={checking} onclick={check}>
					{checking ? 'Checking…' : 'Check the redirect'}
				</button>
				<span class="min-w-0 font-mono text-xs break-all text-(--color-muted)">{data.importedFrom}</span>
			</div>
			{#if redirect}
				<p class="mt-3 max-w-prose text-sm {redirect.state === 'moved' ? '' : 'text-(--color-muted)'}" role="status">
					{VERDICT[redirect.state]}
					{#if redirect.state === 'elsewhere' && redirect.lands}
						<span class="font-mono text-xs break-all">{redirect.lands}</span>
					{/if}
				</p>
			{/if}
			{#if checkError}<p class="mt-3 text-sm text-(--color-danger)" role="alert">{checkError}</p>{/if}

			<div class="mt-5 space-y-4 border-t border-(--color-border) pt-4 text-sm">
				<div class="flex flex-wrap items-start justify-between gap-3">
					<p class="max-w-md">
						<span class="font-medium">Say so from this end too</span>
						<span class="block text-(--color-muted)">
							Adds this address to the feed as the show's new home. Apple Podcasts asks for this and the redirect
							together, kept for at least four weeks.
						</span>
					</p>
					<button type="button" class={announced || waiting?.length ? secondary : primary} disabled={saving} onclick={() => announce({ moved: !announced })}>
						{announced ? 'On. Turn off' : 'Turn on'}
					</button>
				</div>
				<div class="flex flex-wrap items-start justify-between gap-3">
					<p class="max-w-md">
						<span class="font-medium">Lock the feed</span>
						<span class="block text-(--color-muted)">
							Asks other hosts not to import the show from this feed.
						</span>
					</p>
					<button type="button" class={secondary} disabled={saving} onclick={() => announce({ locked: !locked })}>
						{locked ? 'Locked. Unlock' : 'Lock'}
					</button>
				</div>
			</div>
		{/if}
	</section>
</div>
