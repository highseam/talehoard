<script lang="ts">
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	let choice = $state<'all' | 'day'>('all');
	// svelte-ignore state_referenced_locally
	let day = $state(data.waiting.find((episode) => episode.day)?.day ?? data.today);

	let copied = $state(false);
	async function copy(link: string) {
		try {
			await navigator.clipboard.writeText(link);
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {
			copied = false;
		}
	}
	const button = 'rounded-(--radius) border border-(--color-border) px-3 py-2 text-sm font-medium hover:border-(--color-fg)';
</script>

<svelte:head>
	<title>Preview — Admin</title>
</svelte:head>

<div class="max-w-3xl">
	<h1 class="text-2xl font-semibold tracking-tight">Preview</h1>
	<p class="mt-1 text-sm text-(--color-muted)">
		See and hear the real site as it will be, before anyone else can. Nothing is published, the feed does not change, and your plays are not counted.
	</p>

	{#if form && 'message' in form && form.message}
		<p class="mt-4 rounded-(--radius) border border-(--color-danger) px-4 py-2 text-sm">{form.message}</p>
	{/if}

	<form method="POST" action="?/start" target="_blank" class="mt-6 rounded-xl border border-(--color-border) bg-(--color-elevate) p-5">
		<fieldset class="space-y-3 text-sm">
			<legend class="mb-3 font-semibold">What to show</legend>
			<label class="flex items-start gap-3">
				<input type="radio" name="show" value="all" bind:group={choice} class="mt-1" />
				<span><strong>Everything</strong>, as if it were all out. Drafts included.</span>
			</label>
			<label class="flex items-start gap-3">
				<input type="radio" name="show" value="day" bind:group={choice} class="mt-1" />
				<span>
					<strong>The site on a day</strong>, exactly as listeners will find it by the end of that day: what is out, what is announced, and nothing else.
				</span>
			</label>
			{#if choice === 'day'}
				<label class="ml-7 block">
					<span class="sr-only">Day</span>
					<input type="date" name="day" bind:value={day} required class="rounded-(--radius) border border-(--color-border) bg-(--color-bg) px-3 py-2" />
				</label>
			{/if}
		</fieldset>
		<div class="mt-5 flex flex-wrap items-center gap-2">
			<button class="rounded-(--radius) bg-(--color-primary) px-3 py-2 text-sm font-semibold text-(--color-primary-fg) hover:opacity-90">Open the preview</button>
			<button formaction="?/link" formtarget="_self" class={button}>Make a link for my phone</button>
		</div>
	</form>

	{#if form && 'link' in form && form.link}
		{@const link = form.link}
		<div class="mt-4 rounded-xl border border-(--color-border) bg-(--color-elevate) p-5 text-sm">
			<label>
				<span class="font-semibold">Open this on the other device</span>
				<input readonly value={link} onfocus={(event) => event.currentTarget.select()} class="mt-2 w-full rounded-(--radius) border border-(--color-border) bg-(--color-bg) px-3 py-2 font-mono text-xs" />
			</label>
			<div class="mt-3 flex flex-wrap items-center gap-3">
				<button type="button" onclick={() => copy(link)} class={button}>{copied ? 'Copied' : 'Copy link'}</button>
				<span class="text-(--color-muted)">Anyone who has it can use it for {data.linkDays} days, and it cannot be called back.</span>
			</div>
		</div>
	{/if}

	{#if data.previewing}
		<form method="POST" action="/preview" class="mt-4 flex flex-wrap items-center gap-3 text-sm">
			<span>You are previewing in this browser.</span>
			<button class={button}>Leave preview</button>
		</form>
	{/if}

	<h2 class="mt-10 font-semibold">Waiting to come out</h2>
	{#if data.waiting.length}
		<ul class="mt-3 divide-y divide-(--color-border) rounded-xl border border-(--color-border) bg-(--color-elevate) text-sm">
			{#each data.waiting as episode (episode.id)}
				<li class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-5 py-3">
					<div>
						<a href="/admin/episodes/{episode.id}" class="font-medium hover:underline">{episode.title}</a>
						{#if episode.missing.length}<p class="mt-0.5 font-medium text-(--color-danger)">No {episode.missing.join(', no ')} yet</p>{/if}
					</div>
					<p class="text-(--color-muted)">
						{#if episode.out}
							{episode.out}{episode.soon ? `, ${episode.soon}` : ''}. {episode.announced ? 'Announced, locked' : 'Hidden'}
						{:else}
							Draft. It stays private until you publish it
						{/if}
					</p>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="mt-3 text-sm text-(--color-muted)">Nothing. Publish an episode with a release date to come and it is listed here.</p>
	{/if}
	<p class="mt-3 text-xs text-(--color-muted)">Dates are in {data.zone}.</p>
</div>
