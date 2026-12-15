<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import type { PageData } from './$types';
	import { candidatesFromApple, lead } from '$lib/talehoard/import/find';
	import type { ImportOptions } from '$lib/talehoard/import/plan';
	import type { FeedEpisode, FeedShow } from '$lib/talehoard/import/rss';
	import type { EpisodeResult, ShowResult } from '$lib/talehoard/import/server';

	let { data }: { data: PageData } = $props();

	interface Candidate {
		title: string;
		author: string | null;
		artwork: string | null;
		feedUrl: string;
	}

	interface Choices {
		candidates: Candidate[];
		from: 'apple' | 'page';
	}

	interface Reading {
		locked: boolean;
		feedUrl: string | null;
		/** How the feed was found, when what was typed was not the feed itself. */
		via?: 'apple' | 'page' | null;
		show: FeedShow;
		episodes: FeedEpisode[];
		count: number;
		skipped: number;
		existing: string[];
	}

	/** Episodes sent per request. */
	const BATCH = 10;

	const number = new Intl.NumberFormat();
	const dateFormat = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
	const day = (iso: string | null) => (iso ? dateFormat.format(new Date(iso)) : '');
	const plural = (n: number, one: string, many = `${one}s`) => `${number.format(n)} ${n === 1 ? one : many}`;

	async function post<T>(path: string, body: unknown, raw = false): Promise<T> {
		const response = await fetch(`/admin/import/${path}`, {
			method: 'POST',
			headers: { 'content-type': raw ? 'application/xml' : 'application/json' },
			body: raw ? (body as Blob) : JSON.stringify(body)
		});
		if (!response.ok) {
			const problem = (await response.json().catch(() => null)) as { message?: string } | null;
			throw new Error(problem?.message ?? `The server answered ${response.status}.`);
		}
		return response.json() as Promise<T>;
	}

	// --- 1. The feed ----------------------------------------------------------
	// svelte-ignore state_referenced_locally — seeded once from where the show last came from
	let address = $state(data.importedFrom);
	let reading = $state(false);
	let readError = $state('');
	let feed = $state.raw<Reading | null>(null);
	let fileInput: HTMLInputElement | undefined = $state();
	/** Shows that might be the one meant, when a name was typed. */
	let candidates = $state.raw<Candidate[]>([]);
	let candidatesFrom = $state<'apple' | 'page'>('apple');

	async function read(source: { url: string } | File) {
		if (reading || running) return;
		reading = true;
		readError = '';
		feed = null;
		candidates = [];
		results = [];
		showResult = null;
		done = 0;
		finished = false;
		try {
			const answer = source instanceof File ? await post<Reading | Choices>('read', source, true) : await post<Reading | Choices>('read', source);
			if ('candidates' in answer) {
				// A name, or a page with several feeds: the person says which show is theirs.
				candidates = answer.candidates;
				candidatesFrom = answer.from;
				return;
			}
			feed = answer;
			// A feed read from a file still says where it lives; show that, ready for next time.
			if (answer.feedUrl) address = answer.feedUrl;
			blankAtRead = data.blankShow;
			useDetails = blankAtRead;
			limit = 0;
		} catch (err) {
			readError = err instanceof Error ? err.message : String(err);
		} finally {
			reading = false;
			if (fileInput) fileInput.value = '';
		}
	}

	function submitAddress(event: SubmitEvent) {
		event.preventDefault();
		const typed = address.trim();
		if (!typed) return;
		void findShow(typed);
	}

	/**
	 * Apple's podcast directory, asked from this browser. Apple turns away the
	 * same question when a site's server asks it (403 from a Worker, seen on the
	 * first real import), and answers a person's browser. Null means it could
	 * not be asked from here, and the server should try.
	 */
	async function askApple(by: { id: string } | { term: string }): Promise<Candidate[] | null> {
		const url =
			'id' in by
				? `https://itunes.apple.com/lookup?id=${encodeURIComponent(by.id)}&entity=podcast`
				: `https://itunes.apple.com/search?media=podcast&entity=podcast&limit=8&term=${encodeURIComponent(by.term)}`;
		try {
			const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
			return response.ok ? candidatesFromApple(await response.json()) : null;
		} catch {
			return null;
		}
	}

	let looking = $state(false);
	/** Set when the feed was found by asking Apple from this browser. */
	let viaHere = $state<'apple' | null>(null);

	/** From whatever was typed (a name, an Apple link, a website, a feed address) to the feed. */
	async function findShow(typed: string) {
		if (reading || running || looking) return;
		viaHere = null;
		const found = lead(typed);
		if (found?.kind === 'apple' || found?.kind === 'name') {
			looking = true;
			readError = '';
			candidates = [];
			feed = null;
			const shows = await askApple(found.kind === 'apple' ? { id: found.id } : { term: found.term });
			looking = false;
			if (shows && !shows.length) {
				readError =
					found.kind === 'apple'
						? 'Apple lists that show without a feed address, so it cannot be read from there. Paste the feed address from your current host instead.'
						: `Nothing called “${found.term}” turned up in Apple’s directory. Paste the show’s website or its feed address instead.`;
				return;
			}
			if (shows && found.kind === 'name') {
				candidates = shows;
				candidatesFrom = 'apple';
				return;
			}
			if (shows) {
				viaHere = 'apple';
				address = shows[0].feedUrl;
				return read({ url: shows[0].feedUrl });
			}
			// Apple could not be asked from this browser: let the server try.
		}
		// Sent as typed: the server works out whether it is a feed or a page that names one.
		return read({ url: typed });
	}

	// --- 2. What to bring across ----------------------------------------------
	/** Whether the show was still untouched when the feed was read; the import itself changes that. */
	let blankAtRead = $state(false);
	let useDetails = $state(false);
	/**
	 * What the site is for. `move`: a new home for the show; until it moves, this copy is kept out of
	 * search, because the show is already public somewhere else. `website`: the show stays at its host
	 * and this is its website, which follows that feed and is meant to be found.
	 * `move` unless the person says otherwise: it is the one that publishes nothing new to the world.
	 */
	let purpose = $state<'move' | 'website'>('move');
	/**
	 * The question is asked once, on the first import. A show that has been imported before has
	 * its answer in Show settings, and importing again must not undo it: a site made visible since
	 * would be hidden again.
	 */
	// svelte-ignore state_referenced_locally — as the show stood when the page opened; the import itself changes it
	const firstImport = !data.importedFrom;
	const keepHidden = $derived(firstImport && purpose === 'move');
	/** Bring episodes that are already here into step with the feed, as well as adding new ones. */
	let refresh = $state(false);
	let publish = $state(true);
	let chaptersFromNotes = $state(true);
	let fetchExtras = $state(true);
	/** 0 = everything new; otherwise only the newest so many. */
	let limit = $state(0);

	const fresh = $derived.by(() => {
		if (!feed) return [];
		const here = new Set(feed.existing);
		return feed.episodes.filter((episode) => !here.has(episode.guid));
	});
	const stale = $derived.by(() => {
		if (!feed) return [];
		const here = new Set(feed.existing);
		return feed.episodes.filter((episode) => here.has(episode.guid));
	});
	const chosen = $derived([...(limit > 0 ? fresh.slice(0, limit) : fresh), ...(refresh ? stale : [])]);
	const withExtras = $derived(fresh.filter((e) => e.transcripts.length > 0 || (e.chaptersUrl && !e.chapters.length)).length);
	const span = $derived.by(() => {
		const dated = (feed?.episodes ?? []).filter((e) => e.publishedAt);
		if (!dated.length) return '';
		const first = day(dated[dated.length - 1].publishedAt);
		const last = day(dated[0].publishedAt);
		return first === last ? first : `${first} to ${last}`;
	});

	// --- 3. Import --------------------------------------------------------------
	let running = $state(false);
	let stopping = $state(false);
	let finished = $state(false);
	let done = $state(0);
	let total = $state(0);
	let results = $state.raw<EpisodeResult[]>([]);
	let showResult = $state.raw<ShowResult | null>(null);
	let runError = $state('');
	let queue: FeedEpisode[] = [];

	const added = $derived(results.filter((r) => r.status === 'added'));
	const failed = $derived(results.filter((r) => r.status === 'failed'));
	const already = $derived(results.filter((r) => r.status === 'exists').length);
	const updated = $derived(results.filter((r) => r.status === 'updated'));
	const keptHere = $derived(results.filter((r) => r.kept?.length));
	const titles = $derived(new Map((feed?.episodes ?? []).map((e) => [e.guid, e.title])));

	async function run(restart: boolean) {
		if (running || !feed) return;
		const options: ImportOptions = { publish, chaptersFromNotes, fetchExtras };
		if (restart) {
			queue = [...chosen];
			total = queue.length;
			done = 0;
			results = [];
			showResult = null;
		}
		running = true;
		stopping = false;
		finished = false;
		runError = '';
		try {
			if (!showResult) {
				showResult = await post<ShowResult>('show', {
					show: feed.show,
					feedUrl: feed.feedUrl,
					details: useDetails,
					hide: keepHidden,
					follow: firstImport && purpose === 'website' && Boolean(feed.feedUrl)
				});
			}
			while (queue.length && !stopping) {
				const batch = queue.slice(0, BATCH);
				const request = { episodes: batch, options, update: refresh };
				type Answer = { results: EpisodeResult[] };
				// One quiet retry. An episode saved by a request whose answer was lost is
				// simply reported as already here the second time.
				const answer = await post<Answer>('episodes', request).catch(() => post<Answer>('episodes', request));
				results = [...results, ...answer.results];
				queue = queue.slice(batch.length);
				done += batch.length;
			}
			finished = queue.length === 0;
			if (finished) await invalidateAll();
		} catch (err) {
			runError = err instanceof Error ? err.message : String(err);
		} finally {
			running = false;
			stopping = false;
		}
	}

	// --- Following the feed -----------------------------------------------------
	let checking = $state(false);
	let checkError = $state('');
	let checked = $state.raw<{ ok: boolean; message: string; results: EpisodeResult[] } | null>(null);
	let switching = $state(false);
	const followedHost = $derived.by(() => {
		try {
			return new URL(data.importedFrom).host;
		} catch {
			return '';
		}
	});

	async function checkNow() {
		if (checking) return;
		checking = true;
		checkError = '';
		try {
			checked = await post<{ ok: boolean; message: string; results: EpisodeResult[] }>('check', {});
			await invalidateAll();
		} catch (err) {
			checkError = err instanceof Error ? err.message : String(err);
		} finally {
			checking = false;
		}
	}

	async function setFollowing(on: boolean) {
		if (switching) return;
		switching = true;
		checkError = '';
		try {
			await post('follow', { on });
			await invalidateAll();
		} catch (err) {
			checkError = err instanceof Error ? err.message : String(err);
		} finally {
			switching = false;
		}
	}

	const card = 'rounded-xl border border-(--color-border) bg-(--color-elevate) p-5';
	const primary =
		'inline-flex items-center gap-2 rounded-(--radius) bg-(--color-primary) px-4 py-2 text-sm font-medium text-(--color-primary-fg) disabled:opacity-40';
	const secondary =
		'inline-flex items-center gap-2 rounded-(--radius) border border-(--color-border) px-4 py-2 text-sm font-medium hover:border-(--color-fg) disabled:opacity-40';
	const field =
		'w-full rounded-(--radius) border border-(--color-border) bg-(--color-bg) px-3 py-2 text-sm focus:border-(--color-fg) focus:outline-none';
	const check = 'mt-0.5 h-4 w-4 shrink-0 accent-(--color-primary)';
	const started = $derived(running || done > 0);
</script>

<svelte:head>
	<title>Import a show — Admin</title>
</svelte:head>

<div class="max-w-3xl">
	<div class="flex flex-wrap items-baseline justify-between gap-3">
		<h1 class="text-2xl font-semibold tracking-tight">Import a show</h1>
		{#if data.importedFrom}
			<a href="/admin/import/move" class="text-sm font-medium underline decoration-(--color-border) underline-offset-4 hover:decoration-(--color-fg)">
				Move the audio here
			</a>
		{/if}
	</div>
	<p class="mt-2 max-w-prose text-sm text-(--color-muted)">
		Bring a podcast in from its RSS feed: the show's details and every episode, with its notes, release date, chapters
		and credits. The audio stays where it is for now, so nothing changes for anyone already listening. Episodes
		already here are left alone, which makes it safe to run again later for new ones.
	</p>

	{#if data.importedFrom && followedHost}
		<section class="{card} mt-6" aria-labelledby="following-title">
			<div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
				<h2 id="following-title" class="font-semibold">
					{data.follows ? `Following the show at ${followedHost}` : `Imported from ${followedHost}`}
				</h2>
				<p class="min-w-0 truncate font-mono text-xs text-(--color-muted)" title={data.importedFrom}>{data.importedFrom}</p>
			</div>
			{#if data.follows}
				<p class="mt-2 max-w-prose text-sm text-(--color-muted)">
					The show is published at {followedHost}, and this site is its website. About once an hour it looks at that feed:
					new episodes are added, and a title, notes, date, audio or cover changed there is changed here too, unless you
					have edited that field on this site. Subscribe buttons here point at that feed.
				</p>
				{#if data.hidden}
					<p class="mt-2 max-w-prose rounded-(--radius) border border-(--color-border) bg-(--color-bg) px-3 py-2 text-sm">
						This site is still kept out of search. A website for the show is meant to be found: turn that off in
						<a class="underline underline-offset-4" href="/admin/globals/show">Show settings</a> when you are ready.
					</p>
				{/if}
			{:else}
				<p class="mt-2 max-w-prose text-sm text-(--color-muted)">
					New episodes published at {followedHost} do not appear here by themselves. Check now picks them up once. If the
					show is staying at {followedHost} and this site is its website, follow the feed and it will look about once an
					hour.
				</p>
			{/if}
			<p class="mt-3 text-sm">
				{#if checked}
					<span class={checked.ok ? '' : 'text-(--color-danger)'} role="status">{checked.message}</span>
				{:else if data.lastCheck}
					<span class="text-(--color-muted)">Last checked {data.lastCheck.when}.</span>
					<span class={data.lastCheck.ok ? '' : 'text-(--color-danger)'}>{data.lastCheck.message}</span>
				{:else}
					<span class="text-(--color-muted)">Not checked since the import.</span>
				{/if}
			</p>
			{#if checked?.results.length}
				<ul class="mt-2 max-w-prose space-y-1 text-sm text-(--color-muted)">
					{#each checked.results as result (result.guid)}
						<li>
							<span class="text-(--color-fg)">{result.title ?? result.guid}</span>:
							{#if result.status === 'added'}added{:else if result.status === 'updated'}{result.changed?.join(', ')} updated{:else if result.status === 'failed'}{result.message}{:else}left as it is{/if}{#if result.kept?.length}{' '}(kept as edited here: {result.kept.join(', ')}){/if}
						</li>
					{/each}
				</ul>
			{/if}
			{#if checkError}
				<p class="mt-2 text-sm text-(--color-danger)" role="alert">{checkError}</p>
			{/if}
			<div class="mt-3 flex flex-wrap items-center gap-2">
				<button type="button" class={secondary} disabled={checking || running} onclick={checkNow}>
					{checking ? 'Checking…' : 'Check now'}
				</button>
				{#if data.follows}
					<button type="button" class={secondary} disabled={switching} onclick={() => setFollowing(false)}>Stop following</button>
				{:else}
					<button type="button" class={secondary} disabled={switching} onclick={() => setFollowing(true)}>Follow this feed</button>
				{/if}
			</div>
		</section>
	{/if}

	<section class="{card} mt-6" aria-labelledby="feed-title">
		<h2 id="feed-title" class="font-semibold">1. The feed</h2>
		<form class="mt-3 flex flex-wrap gap-2" onsubmit={submitAddress}>
			<label class="sr-only" for="feed-address">Your show: its feed address, Apple Podcasts link, website or name</label>
			<input
				id="feed-address"
				class="{field} min-w-0 flex-1"
				type="text"
				autocomplete="off"
				spellcheck="false"
				placeholder="Your show's name, or a link to it"
				bind:value={address}
				disabled={reading || running}
			/>
			<button type="submit" class={feed ? secondary : primary} disabled={reading || looking || running || !address.trim()}>
				{reading || looking ? 'Looking…' : feed ? 'Read again' : 'Find the show'}
			</button>
		</form>
		<p class="mt-3 text-sm text-(--color-muted)">
			Type the show's name, or paste its Apple Podcasts link, its website or its feed address: any of them leads to the feed. A feed saved
			as a file works too:
			<label class="cursor-pointer underline decoration-(--color-border) underline-offset-4 hover:text-(--color-fg)">
				choose a file<input
					bind:this={fileInput}
					type="file"
					accept=".xml,.rss,application/rss+xml,application/xml,text/xml"
					class="sr-only"
					disabled={reading || running}
					onchange={(event) => {
						const file = event.currentTarget.files?.[0];
						if (file) void read(file);
					}}
				/></label
			>.
		</p>
		{#if readError}
			<p class="mt-3 text-sm text-(--color-danger)" role="alert">{readError}</p>
		{/if}
		{#if candidates.length}
			<p class="mt-4 text-sm font-medium">{candidatesFrom === 'apple' ? 'Which one is yours?' : 'That page offers more than one feed. Which is the podcast?'}</p>
			<ul class="mt-2 divide-y divide-(--color-border) rounded-(--radius) border border-(--color-border)">
				{#each candidates as candidate (candidate.feedUrl)}
					<li class="flex items-center gap-3 px-3 py-2">
						{#if candidate.artwork}
							<img src={candidate.artwork} alt="" width="40" height="40" class="size-10 shrink-0 rounded-(--radius)" loading="lazy" />
						{/if}
						<div class="min-w-0 flex-1 text-sm">
							<p class="truncate font-medium">{candidate.title}</p>
							<p class="truncate text-xs text-(--color-muted)">{candidate.author ?? candidate.feedUrl}</p>
						</div>
						<button
							type="button"
							class={secondary}
							disabled={reading || running}
							onclick={() => {
								viaHere = candidatesFrom === 'apple' ? 'apple' : null;
								address = candidate.feedUrl;
								void read({ url: candidate.feedUrl });
							}}
						>
							This one
						</button>
					</li>
				{/each}
			</ul>
			{#if candidatesFrom === 'apple'}
				<p class="mt-2 text-xs text-(--color-muted)">From Apple's podcast directory. Not there? Paste the show's website or its feed address instead.</p>
			{/if}
		{/if}
		{#if feed?.feedUrl && (feed.via ?? viaHere)}
			<p class="mt-3 text-sm text-(--color-muted)">
				Found the feed {(feed.via ?? viaHere) === 'apple' ? 'through Apple Podcasts' : 'named on that page'}:
				<span class="font-mono text-xs text-(--color-fg)">{feed.feedUrl}</span>
			</p>
		{/if}
	</section>

	{#if feed?.locked}
		<section class="{card} mt-6 text-sm" aria-labelledby="locked-title">
			<h2 id="locked-title" class="font-semibold">This feed is locked</h2>
			<p class="mt-2 max-w-prose text-(--color-muted)">
				<span class="text-(--color-fg)">{feed.show.title ?? 'This show'}</span> is marked as locked, which is its
				owner asking other platforms not to import it. Talehoard goes by that, so nothing was brought across.
			</p>
			<p class="mt-2 max-w-prose text-(--color-muted)">
				If it is your show, turn the lock off at your current host (look for a setting named feed lock or import
				protection), wait a few minutes for the feed to update, then read it again. Once the show lives here you can
				lock its new feed the same way, under Show settings.
			</p>
		</section>
	{:else if feed}
		<section class="{card} mt-6" aria-labelledby="found-title">
			<h2 id="found-title" class="font-semibold">2. What to bring across</h2>
			<div class="mt-3 flex items-start gap-4">
				{#if feed.show.artworkUrl}
					<img
						src={feed.show.artworkUrl}
						alt=""
						width="72"
						height="72"
						class="h-18 w-18 shrink-0 rounded-(--radius) bg-(--color-elevate-2) object-cover"
						referrerpolicy="no-referrer"
						onerror={(event) => ((event.currentTarget as HTMLImageElement).hidden = true)}
					/>
				{/if}
				<div class="min-w-0 text-sm">
					<p class="text-base font-medium">{feed.show.title ?? 'A show with no title'}</p>
					{#if feed.show.author}<p class="text-(--color-muted)">{feed.show.author}</p>{/if}
					<p class="mt-1 text-(--color-muted)">
						{plural(feed.count, 'episode')}{span ? `, ${span}` : ''}.
						{#if feed.existing.length}
							{number.format(feed.existing.length)} already here, {number.format(fresh.length)} new.
						{/if}
						{#if feed.skipped}
							{plural(feed.skipped, 'item')} in the feed had no audio or were repeats, and are left out.
						{/if}
					</p>
				</div>
			</div>

			{#if feed.show.newFeedUrl && feed.show.newFeedUrl !== feed.feedUrl}
				<p class="mt-4 rounded-(--radius) border border-(--color-border) p-3 text-sm">
					This feed says the show has moved to
					<span class="font-mono text-xs break-all">{feed.show.newFeedUrl}</span>.
					<button
						type="button"
						class="underline decoration-(--color-border) underline-offset-4 hover:decoration-(--color-fg)"
						disabled={reading || running}
						onclick={() => {
							address = feed?.show.newFeedUrl ?? address;
							void read({ url: address });
						}}>Read that one instead</button
					>
				</p>
			{/if}

			<fieldset class="mt-5 space-y-3 text-sm" disabled={started}>
				<legend class="sr-only">Options</legend>
				{#if firstImport}
				<div role="radiogroup" aria-labelledby="purpose-title" class="space-y-3 rounded-(--radius) border border-(--color-border) bg-(--color-bg) p-3">
					<p id="purpose-title" class="font-medium">What is this site for?</p>
					<label class="flex gap-3">
						<input type="radio" class={check} name="purpose" value="move" bind:group={purpose} />
						<span>
							<span class="font-medium">A new home for the show</span>
							<span class="block text-(--color-muted)">
								You are moving it here. Until you do, this copy is kept out of search and out of podcast directories, so
								there are not two of the same show. You turn that off in Show settings when you move.
							</span>
						</span>
					</label>
					<label class="flex gap-3">
						<input type="radio" class={check} name="purpose" value="website" bind:group={purpose} disabled={!feed.feedUrl} />
						<span>
							<span class="font-medium">A website for the show, which stays where it is</span>
							<span class="block text-(--color-muted)">
								{#if feed.feedUrl}
									You keep publishing at your host. New episodes appear here by themselves, Subscribe buttons point at
									your host’s feed, and this site can be found in search straight away.
								{:else}
									Needs the feed’s address to follow. This feed was read from a file.
								{/if}
							</span>
						</span>
					</label>
				</div>
				{/if}
				<label class="flex gap-3">
					<input type="checkbox" class={check} bind:checked={useDetails} />
					<span>
						<span class="font-medium">Use the feed's show details</span>
						<span class="block text-(--color-muted)">
							Title, description, author, category, language, owner and support
							{blankAtRead ? 'links.' : `links replace what is in Show settings for ${data.showTitle || 'this show'}.`}
							Artwork is copied in only if this show has none.
						</span>
					</span>
				</label>
				<label class="flex gap-3">
					<input type="checkbox" class={check} bind:checked={publish} />
					<span>
						<span class="font-medium">Publish episodes as they arrive</span>
						<span class="block text-(--color-muted)">
							They are public already, with the release dates they had. Untick to bring them in as drafts and
							publish by hand.
						</span>
					</span>
				</label>
				<label class="flex gap-3">
					<input type="checkbox" class={check} bind:checked={chaptersFromNotes} />
					<span>
						<span class="font-medium">Make chapters from timestamps in show notes</span>
						<span class="block text-(--color-muted)">
							Where an episode has no chapters of its own and its notes list times, like “12:30 The interview”.
						</span>
					</span>
				</label>
				{#if withExtras > 0}
					<label class="flex gap-3">
						<input type="checkbox" class={check} bind:checked={fetchExtras} />
						<span>
							<span class="font-medium">Fetch transcripts and chapter files</span>
							<span class="block text-(--color-muted)">
								{plural(withExtras, 'new episode')} link{withExtras === 1 ? 's' : ''} to one. Each is fetched from the old
								host, which makes the import slower.
							</span>
						</span>
					</label>
				{/if}
				{#if stale.length}
					<label class="flex gap-3">
						<input type="checkbox" class={check} bind:checked={refresh} />
						<span>
							<span class="font-medium">Bring the {plural(stale.length, 'episode')} already here up to date</span>
							<span class="block text-(--color-muted)">
								Where the feed’s title, notes, date, audio or cover has changed since. A field you have edited on this
								site is kept as you left it.
							</span>
						</span>
					</label>
				{/if}
				{#if fresh.length > 10}
					<label class="flex flex-wrap items-center gap-3">
						<span class="font-medium">How many</span>
						<select
							class="rounded-(--radius) border border-(--color-border) bg-(--color-bg) px-3 py-2 text-sm focus:border-(--color-fg) focus:outline-none"
							bind:value={limit}
						>
							<option value={0}>All {number.format(fresh.length)} new episodes</option>
							<option value={10}>Only the newest 10, to try it</option>
							{#if fresh.length > 100}<option value={100}>Only the newest 100</option>{/if}
						</select>
					</label>
				{/if}
			</fieldset>

			{#if !started}
				<div class="mt-5 flex flex-wrap items-center gap-3">
					<button type="button" class={primary} disabled={!chosen.length && !useDetails} onclick={() => run(true)}>
						{!chosen.length ? 'Save show details' : !fresh.length ? `Check ${plural(chosen.length, 'episode')}` : `Import ${plural(chosen.length, 'episode')}`}
					</button>
					{#if !fresh.length}
						<p class="text-sm text-(--color-muted)">Every episode in this feed is already here.</p>
					{/if}
				</div>
			{/if}
		</section>
	{/if}

	{#if feed && !feed.locked && (started || finished || runError)}
		<section class="{card} mt-6" aria-labelledby="progress-title" aria-live="polite">
			<h2 id="progress-title" class="font-semibold">3. Import</h2>
			<p class="mt-2 text-sm text-(--color-muted)">
				{#if running}
					{number.format(done)} of {number.format(total)}. Keep this page open.
				{:else if finished}
					Done.
					{#if added.length}Added {plural(added.length, 'episode')}{publish ? '' : added.length === 1 ? ' as a draft' : ' as drafts'}.{/if}
					{#if updated.length}Updated {plural(updated.length, 'episode')} from the feed.{/if}
					{#if already}{number.format(already)} {already === 1 ? 'was' : 'were'} already here{refresh ? ' and up to date' : ''}.{/if}
					{#if keptHere.length}{number.format(keptHere.length)} kept {keptHere.length === 1 ? 'a field' : 'fields'} as edited here.{/if}
					{#if failed.length}{number.format(failed.length)} could not be saved.{/if}
					{#if !added.length && !already && !failed.length && !updated.length}Nothing to add.{/if}
				{:else}
					Stopped after {number.format(done)} of {number.format(total)}.
				{/if}
			</p>
			{#if total > 0}
				<div
					class="mt-3 h-1.5 overflow-hidden rounded-full bg-(--color-elevate-2)"
					role="progressbar"
					aria-label="Import progress"
					aria-valuemin="0"
					aria-valuemax={total}
					aria-valuenow={done}
				>
					<div class="h-full rounded-full bg-(--color-primary) transition-[width] duration-300" style:width="{(done / total) * 100}%"></div>
				</div>
			{/if}

			{#if showResult && (showResult.changed.length || finished)}
				<p class="mt-3 text-sm text-(--color-muted)">
					{#if showResult.changed.filter((c) => c !== 'show ID').length}
						Show settings updated: {showResult.changed.filter((c) => c !== 'show ID').join(', ')}.
					{:else}
						Show settings left as they were.
					{/if}
					{#if showResult.artwork === 'linked'}
						The artwork could not be copied, so it is shown from its old address; upload it in Show settings when you
						can.
					{/if}
				</p>
			{/if}

			{#if runError}
				<p class="mt-3 text-sm text-(--color-danger)" role="alert">{runError}</p>
			{/if}

			<div class="mt-4 flex flex-wrap items-center gap-2">
				{#if running}
					<button type="button" class={secondary} disabled={stopping} onclick={() => (stopping = true)}>
						{stopping ? 'Stopping after these' : 'Stop'}
					</button>
				{:else if !finished}
					<button type="button" class={primary} onclick={() => run(false)}>Carry on</button>
				{:else}
					<a class={primary} href="/" target="_blank" rel="noopener">View the site</a>
					<a class={secondary} href="/admin/import/move">Move the audio here</a>
					<a class={secondary} href="/admin/episodes">See the episodes</a>
				{/if}
			</div>

			{#if failed.length}
				<details class="mt-4 text-sm" open={failed.length <= 5}>
					<summary class="cursor-pointer font-medium">{plural(failed.length, 'episode')} not saved</summary>
					<ul class="mt-2 space-y-1.5 text-(--color-muted)">
						{#each failed as result (result.guid)}
							<li><span class="text-(--color-fg)">{titles.get(result.guid) ?? result.guid}</span>: {result.message}</li>
						{/each}
					</ul>
				</details>
			{/if}

			{#if finished && added.length && (firstImport ? purpose === 'website' : data.follows)}
				<div class="mt-5 border-t border-(--color-border) pt-4 text-sm text-(--color-muted)">
					<p class="font-medium text-(--color-fg)">What is true now</p>
					<ul class="mt-2 max-w-prose list-disc space-y-1.5 pl-5">
						<li>
							Nothing has changed at your host. You publish there as before, and your listing in Apple Podcasts or
							Spotify is untouched.
						</li>
						<li>
							This site looks at your host’s feed about once an hour, after someone visits, and adds what is new. The
							card at the top of this page says when it last looked, and has a Check now button.
						</li>
						<li>
							Every episode plays from your host, which still counts the downloads. The Downloads page here will stay
							empty.
						</li>
						<li>
							Transcripts, chapters, people and topics added here are yours to keep: a refresh from the feed never
							touches them.
						</li>
					</ul>
				</div>
			{:else if finished && added.length}
				<div class="mt-5 border-t border-(--color-border) pt-4 text-sm text-(--color-muted)">
					<p class="font-medium text-(--color-fg)">What is true now</p>
					<ul class="mt-2 max-w-prose list-disc space-y-1.5 pl-5">
						<li>
							Every imported episode plays from its old address. Your current host still serves the audio and still
							counts the downloads; the Downloads page here counts only files stored here.
						</li>
						<li>
							Podcast apps still follow your old feed. Nothing has been redirected, and your listing in Apple Podcasts
							or Spotify has not changed.
						</li>
						<li>
							Each episode kept its ID and release date, so when you do move, apps will see the same episodes and not
							new ones. <a href="/admin/import/move" class="underline decoration-(--color-border) underline-offset-4 hover:decoration-(--color-fg)">Moving is the next step</a>, whenever you are ready.
						</li>
					</ul>
				</div>
			{/if}
		</section>
	{/if}
</div>
