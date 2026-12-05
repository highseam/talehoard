<script lang="ts">
	import { enhance } from '$app/forms';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	// How the trip to OpenRouter and back went. A fixed set of words; nothing
	// from the address bar is ever shown as it came.
	const OUTCOMES: Record<string, { good: boolean; text: string }> = {
		done: { good: true, text: 'Connected. This site can now use your OpenRouter account.' },
		cancelled: { good: false, text: 'Nothing was connected: the request was not approved at OpenRouter.' },
		expired: { good: false, text: 'That attempt ran out of time, or began in another browser. Connect again.' },
		mismatch: { good: false, text: 'That reply did not match the request this browser made, so it was ignored. Connect again.' },
		failed: { good: false, text: 'OpenRouter approved the request but the key could not be collected. Connect again.' },
		nostore: { good: false, text: 'This server has no database to keep a connection in.' }
	};
	const outcome = $derived(data.outcome ? (OUTCOMES[data.outcome] ?? null) : null);

	const dollars = new Intl.NumberFormat('en', { style: 'currency', currency: 'USD' });
	const test = $derived(form && 'test' in form ? form.test : null);

	const CHOICES = [
		{ value: 'auto', label: 'Automatic' },
		{ value: 'workers', label: 'Cloudflare (built in)' },
		{ value: 'openrouter', label: 'OpenRouter' }
	];
	// svelte-ignore state_referenced_locally — the form starts from what is stored
	let transcribe = $state(data.settings.transcribe);
	// svelte-ignore state_referenced_locally
	let write = $state(data.settings.write);
	let busy = $state('');

	const card = 'rounded-xl border border-(--color-border) bg-(--color-elevate) p-5';
	const primary =
		'inline-flex items-center gap-2 rounded-(--radius) bg-(--color-primary) px-4 py-2 text-sm font-medium text-(--color-primary-fg) disabled:opacity-40';
	const secondary =
		'inline-flex items-center gap-2 rounded-(--radius) border border-(--color-border) px-4 py-2 text-sm font-medium hover:border-(--color-fg) disabled:opacity-40';
	const field =
		'w-full rounded-(--radius) border border-(--color-border) bg-(--color-bg) px-3 py-2 text-sm focus:border-(--color-fg) focus:outline-none';
	const link = 'underline decoration-(--color-border) underline-offset-4 hover:decoration-(--color-fg)';

	/** Mark which form is working, so its button can say so. */
	const working = (name: string) => () => {
		busy = name;
		return async ({ update }: { update: (options?: { reset?: boolean }) => Promise<void> }) => {
			await update({ reset: name === 'paste' });
			busy = '';
		};
	};
</script>

<svelte:head>
	<title>AI connection — Admin</title>
</svelte:head>

<div class="max-w-3xl">
	<h1 class="text-2xl font-semibold tracking-tight">AI connection</h1>
	<p class="mt-2 max-w-prose text-sm text-(--color-muted)">
		“Draft from audio” writes a transcript from an episode’s recording, then suggests a title, a description and
		chapters. This page decides which service does that work. Nothing is sent anywhere until someone presses a button
		on an episode’s Draft from audio page.
	</p>

	{#if outcome}
		<p
			class="mt-5 rounded-(--radius) border px-4 py-2.5 text-sm {outcome.good ? 'border-(--color-success)' : 'border-(--color-danger)'}"
			role={outcome.good ? 'status' : 'alert'}
		>
			{outcome.text}
		</p>
	{/if}

	<section class="{card} mt-6" aria-labelledby="in-use">
		<h2 id="in-use" class="font-semibold">In use now</h2>
		<dl class="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
			<dt class="text-(--color-muted)">Transcripts</dt>
			<dd>
				{#if data.inUse.transcribe}
					{data.inUse.transcribe.supplier}, <span class="font-mono text-[13px]">{data.inUse.transcribe.model}</span>
				{:else}
					Nothing yet. Connect OpenRouter below.
				{/if}
			</dd>
			<dt class="text-(--color-muted)">Titles, descriptions and chapters</dt>
			<dd>
				{#if data.inUse.write}
					{data.inUse.write.supplier}, <span class="font-mono text-[13px]">{data.inUse.write.model}</span>
				{:else}
					Nothing yet. Connect OpenRouter below.
				{/if}
			</dd>
		</dl>
		{#if data.builtIn}
			<p class="mt-3 max-w-prose text-sm text-(--color-muted)">
				Cloudflare’s own models are built in and need no setup. They are billed to your Cloudflare account by use: a
				transcript costs a few cents an hour of audio at the listed price.
			</p>
		{/if}
	</section>

	<section class="{card} mt-4" aria-labelledby="openrouter">
		<h2 id="openrouter" class="font-semibold">OpenRouter</h2>

		{#if data.envKey}
			<p class="mt-2 max-w-prose text-sm text-(--color-muted)">
				Connected through the Worker’s environment (<code class="font-mono text-(--color-fg)">OPENROUTER_API_KEY</code>).
				The key is managed there, so there is nothing to change on this page. Remove that secret to manage it here.
			</p>
			<form method="POST" action="?/test" use:enhance={working('test')} class="mt-3">
				<button class={secondary} disabled={busy === 'test'}>{busy === 'test' ? 'Testing…' : 'Test the connection'}</button>
			</form>
		{:else if data.key}
			<p class="mt-2 max-w-prose text-sm">
				Connected. Key ending <span class="font-mono">{data.key.last4}</span>, {data.key.via === 'connect'
					? 'approved at OpenRouter'
					: 'pasted here'}{data.key.on ? ` on ${data.key.on}` : ''}.
			</p>
			<p class="mt-1 max-w-prose text-sm text-(--color-muted)">
				It is kept encrypted in this site’s database and is never sent back to a browser: not to this page, and not to
				you.
			</p>
			<div class="mt-3 flex flex-wrap items-center gap-2">
				<form method="POST" action="?/test" use:enhance={working('test')}>
					<button class={secondary} disabled={busy === 'test'}>{busy === 'test' ? 'Testing…' : 'Test the connection'}</button>
				</form>
				<form method="POST" action="?/disconnect" use:enhance={working('disconnect')}>
					<button class={secondary} disabled={busy === 'disconnect'}>Disconnect</button>
				</form>
			</div>
			{#if data.pages}
				<p class="mt-3 text-sm text-(--color-muted)">
					At OpenRouter:
					<a class={link} href={data.pages.activity} target="_blank" rel="noopener">what this site has spent</a>,
					<a class={link} href={data.pages.settings} target="_blank" rel="noopener">set a spending limit or delete the key</a>.
				</p>
			{/if}
		{:else}
			<p class="mt-2 max-w-prose text-sm text-(--color-muted)">
				OpenRouter is one account for a great many AI models, paid for with credit you buy from them. Connecting it lets
				this site use models beyond the ones built into Cloudflare.
			</p>
			{#if data.unreadable}
				<p class="mt-3 max-w-prose rounded-(--radius) border border-(--color-danger) px-3 py-2 text-sm" role="alert">
					A key was stored here but can no longer be read, most likely because the site’s secret
					(<code class="font-mono">CMS_SECRET</code>) changed. Connect again to replace it.
				</p>
			{/if}
			{#if form && 'disconnected' in form}
				<p class="mt-3 max-w-prose rounded-(--radius) border border-(--color-border) px-3 py-2 text-sm" role="status">
					Disconnected: this site has forgotten the key. The key itself still exists on your OpenRouter account{#if form.deleteAt}; <a class={link} href={form.deleteAt} target="_blank" rel="noopener">delete it there</a> if you are done with it{/if}.
				</p>
			{/if}

			{#if !data.canStore}
				<p class="mt-3 max-w-prose text-sm text-(--color-muted)">
					This server is running without a database to keep a connection in. Set
					<code class="font-mono text-(--color-fg)">OPENROUTER_API_KEY</code> in its environment instead.
				</p>
			{:else}
				{#if data.canConnect}
					<form method="POST" action="?/connect" class="mt-4">
						<button class={primary}>Connect OpenRouter</button>
					</form>
					<p class="mt-2 max-w-prose text-sm text-(--color-muted)">
						You approve this on OpenRouter’s own site, signed in to your account there. It makes a key for this site and
						sends you back here. Your OpenRouter password is never typed into this site.
					</p>
				{/if}
				{#if form && 'connectError' in form && form.connectError}
					<p class="mt-3 text-sm text-(--color-danger)" role="alert">{form.connectError}</p>
				{/if}

				<details class="mt-4 text-sm" open={!data.canConnect || Boolean(form && 'pasteError' in form)}>
					<summary class="cursor-pointer font-medium">Paste a key instead</summary>
					<form method="POST" action="?/paste" use:enhance={working('paste')} class="mt-3 max-w-xl">
						<label class="block">
							<span class="mb-1 block font-medium">Key</span>
							<input
								name="key"
								type="password"
								autocomplete="off"
								spellcheck="false"
								required
								class="{field} font-mono"
								placeholder="sk-or-…"
							/>
						</label>
						<p class="mt-1 text-xs text-(--color-muted)">
							Make one under Keys in your OpenRouter account, and give it a spending limit there. It is checked, then
							kept encrypted; this box is the last place it is ever shown.
						</p>
						{#if form && 'pasteError' in form && form.pasteError}
							<p class="mt-2 text-sm text-(--color-danger)" role="alert">{form.pasteError}</p>
						{/if}
						<button class="{secondary} mt-3" disabled={busy === 'paste'}>{busy === 'paste' ? 'Checking…' : 'Save the key'}</button>
					</form>
				</details>
			{/if}
		{/if}

		{#if test}
			<p
				class="mt-4 max-w-prose rounded-(--radius) border px-3 py-2 text-sm {test.ok ? 'border-(--color-success)' : 'border-(--color-danger)'}"
				role={test.ok ? 'status' : 'alert'}
			>
				{test.message}
				{#if test.remaining !== null}
					{dollars.format(test.remaining)} left on this key’s limit.
				{:else if test.ok}
					This key has no spending limit of its own.
				{/if}
				{#if test.used !== null}It has spent {dollars.format(test.used)} so far.{/if}
			</p>
		{/if}
	</section>

	<section class="{card} mt-4" aria-labelledby="which">
		<h2 id="which" class="font-semibold">Which service does what</h2>
		<p class="mt-2 max-w-prose text-sm text-(--color-muted)">
			Automatic uses Cloudflare for transcripts, because it needs no setup, and OpenRouter for the writing once it is
			connected.
		</p>

		<form method="POST" action="?/models" use:enhance={working('models')} class="mt-4 grid max-w-xl gap-4 text-sm">
			<div>
				<label class="block">
					<span class="mb-1 block font-medium">Transcripts</span>
					{#if data.envModels.transcribe}
						<input class="{field} font-mono" value={data.envModels.transcribe} readonly />
					{:else}
						<select name="transcribe" bind:value={transcribe} class={field}>
							{#each CHOICES as choice (choice.value)}
								<option value={choice.value} disabled={(choice.value === 'workers' && !data.builtIn) || (choice.value === 'openrouter' && !data.hasKey)}>
									{choice.label}
								</option>
							{/each}
						</select>
					{/if}
				</label>
				{#if data.envModels.transcribe}
					<p class="mt-1 text-xs text-(--color-muted)">
						Set in the Worker’s environment (<code class="font-mono">AI_TRANSCRIBE_MODEL</code>), so it is changed there.
					</p>
				{/if}
			</div>

			<div>
				<label class="block">
					<span class="mb-1 block font-medium">Titles, descriptions and chapters</span>
					{#if data.envModels.write}
						<input class="{field} font-mono" value={data.envModels.write} readonly />
					{:else}
						<select name="write" bind:value={write} class={field}>
							{#each CHOICES as choice (choice.value)}
								<option value={choice.value} disabled={(choice.value === 'workers' && !data.builtIn) || (choice.value === 'openrouter' && !data.hasKey)}>
									{choice.label}
								</option>
							{/each}
						</select>
					{/if}
				</label>
				{#if data.envModels.write}
					<p class="mt-1 text-xs text-(--color-muted)">
						Set in the Worker’s environment (<code class="font-mono">AI_TEXT_MODEL</code>), so it is changed there.
					</p>
				{/if}
			</div>

			{#if !data.envModels.transcribe || !data.envModels.write}
				<details>
					<summary class="cursor-pointer font-medium">Advanced: name the exact model</summary>
					<p class="mt-2 max-w-prose text-xs text-(--color-muted)">
						Leave these empty for the usual model of the service chosen above. A Cloudflare model id starts with
						<code class="font-mono">@cf/</code>; anything else is an OpenRouter model id, copied from its page there. They
						apply only when a service is chosen above, not on Automatic.
					</p>
					{#if !data.envModels.transcribe}
						<label class="mt-3 block">
							<span class="mb-1 block font-medium">Model for transcripts</span>
							<input name="transcribeModel" value={data.settings.transcribeModel} class="{field} font-mono" autocomplete="off" spellcheck="false" />
						</label>
					{/if}
					{#if !data.envModels.write}
						<label class="mt-3 block">
							<span class="mb-1 block font-medium">Model for the writing</span>
							<input name="writeModel" value={data.settings.writeModel} class="{field} font-mono" autocomplete="off" spellcheck="false" />
						</label>
					{/if}
				</details>

				<div class="flex flex-wrap items-center gap-3">
					<button class={primary} disabled={busy === 'models' || !data.canStore}>{busy === 'models' ? 'Saving…' : 'Save'}</button>
					{#if form && 'modelsSaved' in form}<span class="text-(--color-muted)" role="status">Saved.</span>{/if}
					{#if form && 'modelsError' in form && form.modelsError}<span class="text-(--color-danger)" role="alert">{form.modelsError}</span>{/if}
				</div>
			{/if}
		</form>
	</section>
</div>
