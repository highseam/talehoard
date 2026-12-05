<script lang="ts">
	import { onMount } from 'svelte';
	import type { PageData } from './$types';
	import { forget, keep, recall } from '$lib/talehoard/ai/progress';
	import { carryOver } from '$lib/talehoard/ai/transcribe';
	import type { Suggestions } from '$lib/talehoard/ai/suggest';
	import { formatDuration, formatTime } from '$lib/talehoard/time';
	import { formatTranscript, parseTranscript, type TranscriptSegment } from '$lib/talehoard/transcript';

	let { data }: { data: PageData } = $props();

	// The page works on its own copy of the episode. Nothing here is saved
	// until "Save to draft" is pressed.
	// svelte-ignore state_referenced_locally — seeded once from the episode as loaded
	const episode = data.episode;
	const audio = episode.audio;
	const base = `/admin/assist/${episode.id}`;

	async function post<T>(path: string, body: unknown): Promise<T> {
		const response = await fetch(`${base}/${path}`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body)
		});
		if (!response.ok) {
			const problem = (await response.json().catch(() => null)) as { message?: string } | null;
			throw new Error(problem?.message ?? `The server answered ${response.status}.`);
		}
		return response.json() as Promise<T>;
	}

	// --- Transcript ---------------------------------------------------------
	let transcript = $state(episode.transcript);
	let lines: TranscriptSegment[] = [];
	let nextPart = $state(0);
	let offset = 0;
	let running = $state(false);
	let stopping = $state(false);
	let transcribeError = $state('');
	const total = audio?.chunks ?? 0;
	// Audio still at the host an imported show came from. It is read from
	// there a part at a time; what was learnt about the file on loading goes
	// back with each part, so that host is asked for nothing twice.
	const elsewhere = audio?.url ? new URL(audio.url).host : '';
	const known = audio ? { size: audio.size, audioStart: audio.audioStart } : undefined;
	// A rough price before the button is pressed, where the service lists a flat one.
	const cost = $derived.by(() => {
		const dollars = data.ai.transcribe?.cost;
		if (!dollars) return '';
		const cents = Math.round(dollars * 100);
		if (cents < 1) return 'Less than 1 US cent at the listed price.';
		return `About ${cents} US ${cents === 1 ? 'cent' : 'cents'} at the listed price.`;
	});
	const transcriptChanged = $derived(transcript.trim() !== episode.transcript.trim());
	const enoughToWorkFrom = $derived(transcript.trim().length >= 200);

	// Parts already transcribed are kept in this browser after each one, so a
	// closed tab or a reload does not cost the work done so far.
	let resumed = $state(false);
	onMount(() => {
		if (!audio || !total) return;
		const kept = recall(localStorage, episode.id, { size: audio.size, chunks: total });
		if (!kept) return;
		lines = kept.lines;
		nextPart = kept.nextPart;
		offset = kept.offset;
		transcript = formatTranscript(lines);
		resumed = true;
	});

	async function transcribe(restart: boolean) {
		if (running || !total) return;
		if (restart) {
			lines = [];
			nextPart = 0;
			offset = 0;
			transcript = '';
			resumed = false;
			forget(localStorage, episode.id);
		}
		running = true;
		stopping = false;
		transcribeError = '';
		try {
			while (nextPart < total && !stopping) {
				const request = { index: nextPart, offset, context: carryOver(lines), file: elsewhere ? known : undefined };
				type Part = { lines: TranscriptSegment[]; seconds: number };
				// One quiet retry: a single dropped request should not stop an hour of audio.
				const part = await post<Part>('transcribe', request).catch(() => post<Part>('transcribe', request));
				lines = [...lines, ...part.lines];
				offset += part.seconds;
				nextPart += 1;
				transcript = formatTranscript(lines);
				if (audio) keep(localStorage, episode.id, { size: audio.size, chunks: total, nextPart, offset, lines, at: Date.now() });
			}
		} catch (err) {
			transcribeError = err instanceof Error ? err.message : String(err);
		} finally {
			running = false;
			stopping = false;
		}
	}

	// --- Suggestions --------------------------------------------------------
	let suggestions = $state<(Suggestions & { cut: boolean }) | null>(null);
	let suggesting = $state(false);
	let suggestError = $state('');
	/** Index into the suggested titles, or -1 to keep the title the episode has. */
	let titleChoice = $state(-1);
	let useDescription = $state(true);
	let useChapters = $state(true);
	let description = $state('');
	let chapters = $state<{ start: number; title: string }[]>([]);

	async function suggest() {
		if (suggesting) return;
		suggesting = true;
		suggestError = '';
		try {
			const result = await post<Suggestions & { cut: boolean }>('suggest', { transcript });
			suggestions = result;
			// Suggestions fill gaps by default. Where the episode already has
			// something, it is kept unless the editor chooses otherwise.
			titleChoice = result.titles.length && !episode.title.trim() ? 0 : -1;
			description = result.description;
			useDescription = Boolean(result.description) && !episode.excerpt.trim();
			chapters = result.chapters.map((chapter) => ({ ...chapter }));
			useChapters = result.chapters.length > 0 && !episode.chapters.length;
			saved = [];
		} catch (err) {
			suggestError = err instanceof Error ? err.message : String(err);
		} finally {
			suggesting = false;
		}
	}

	// --- Saving -------------------------------------------------------------
	// A transcript made here fills an empty field by default, and replaces one
	// that someone wrote only when asked to.
	let useTranscript = $state(!episode.transcript.trim());
	let saving = $state(false);
	let saveError = $state('');
	let saved = $state<string[]>([]);

	const choice = $derived.by(() => {
		const out: Record<string, unknown> = {};
		if (useTranscript && transcriptChanged && transcript.trim() && !running) out.transcript = transcript;
		if (suggestions) {
			if (titleChoice >= 0 && suggestions.titles[titleChoice]) out.title = suggestions.titles[titleChoice];
			if (useDescription && description.trim()) out.excerpt = description;
			const kept = chapters.filter((chapter) => chapter.title.trim());
			if (useChapters && kept.length) out.chapters = kept;
		}
		return out;
	});
	const NAMES: Record<string, string> = { transcript: 'transcript', title: 'title', excerpt: 'description', chapters: 'chapters' };
	const list = (keys: string[]) => {
		const words = keys.map((key) => NAMES[key] ?? key);
		return words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : (words[0] ?? '');
	};
	const choiceKeys = $derived(Object.keys(choice));

	async function save() {
		if (saving || !choiceKeys.length) return;
		saving = true;
		saveError = '';
		try {
			const result = await post<{ saved: string[] }>('apply', choice);
			saved = result.saved;
			// Saved to the draft: the copy kept in this browser has done its job.
			if (result.saved.includes('transcript')) {
				forget(localStorage, episode.id);
				resumed = false;
			}
		} catch (err) {
			saveError = err instanceof Error ? err.message : String(err);
		} finally {
			saving = false;
		}
	}

	const lineCount = $derived(parseTranscript(transcript).length);
	const card = 'rounded-xl border border-(--color-border) bg-(--color-elevate) p-5';
	const primary =
		'inline-flex items-center gap-2 rounded-(--radius) bg-(--color-primary) px-4 py-2 text-sm font-medium text-(--color-primary-fg) disabled:opacity-40';
	const secondary =
		'inline-flex items-center gap-2 rounded-(--radius) border border-(--color-border) px-4 py-2 text-sm font-medium hover:border-(--color-fg) disabled:opacity-40';
	const field =
		'w-full rounded-(--radius) border border-(--color-border) bg-(--color-bg) px-3 py-2 text-sm focus:border-(--color-fg) focus:outline-none';
</script>

<svelte:head>
	<title>Draft from audio — {episode.title || 'Episode'} — Admin</title>
</svelte:head>

<div class="max-w-3xl">
	<a href="/admin/episodes/{episode.id}" class="text-sm text-(--color-muted) hover:text-(--color-fg)">← Back to the episode</a>
	<h1 class="mt-1 text-2xl font-semibold tracking-tight">Draft from audio</h1>
	<p class="mt-0.5 text-sm text-(--color-muted)">
		{episode.title || 'Untitled episode'}{audio?.duration ? `, ${formatDuration(audio.duration)}` : ''}
	</p>
	<p class="mt-3 max-w-prose text-sm text-(--color-muted)">
		A transcript from the audio, then a title, a description and chapters from the transcript. You choose what to
		keep, and it is saved as a draft. Nothing is published from this page.
	</p>

	{#if !data.ai.transcribe && !data.ai.write}
		<section class="{card} mt-6 text-sm" aria-labelledby="setup">
			<h2 id="setup" class="font-semibold">Not set up yet</h2>
			<p class="mt-2 max-w-prose text-(--color-muted)">
				This runs on your own account with one of two services. Either is enough.
			</p>
			<ul class="mt-3 max-w-prose list-disc space-y-2 pl-5 text-(--color-muted)">
				<li>
					<span class="text-(--color-fg)">OpenRouter.</span>
					<a class="underline underline-offset-4" href="/admin/ai">Connect it under AI connection</a>: you approve it on
					OpenRouter’s site and come straight back. No key to copy.
				</li>
				<li>
					<span class="text-(--color-fg)">Workers AI.</span> Add an AI binding named
					<code class="font-mono text-(--color-fg)">AI</code> to <code class="font-mono text-(--color-fg)">wrangler.toml</code>
					and deploy. There is no key to manage.
				</li>
			</ul>
		</section>
	{:else}
		<section class="{card} mt-6" aria-labelledby="transcript">
			<div class="flex flex-wrap items-baseline justify-between gap-2">
				<h2 id="transcript" class="font-semibold">1. Transcript</h2>
				{#if data.ai.transcribe}
					<p class="text-xs text-(--color-muted)">
						{data.ai.transcribe.supplier}, {data.ai.transcribe.model} ·
						<a class="underline underline-offset-2" href="/admin/ai">change</a>
					</p>
				{/if}
			</div>

			{#if !audio && episode.remoteAudio}
				<p class="mt-2 text-sm text-(--color-muted)">
					This episode's audio is still at another host, and it could not be read from there{episode.remoteProblem
						? `: ${episode.remoteProblem}`
						: '.'}
					<a class="underline" href="/admin/import/move">Bringing the audio here</a> makes it readable. A transcript
					pasted below still works for the next step.
				</p>
			{:else if !audio}
				<p class="mt-2 text-sm text-(--color-muted)">
					This episode has no audio file of its own, so there is nothing to transcribe. A transcript pasted below
					still works for the next step.
				</p>
			{:else if !audio.mp3}
				<p class="mt-2 text-sm text-(--color-muted)">
					Only MP3 files can be transcribed for now, and this one is {audio.filename}. A transcript pasted below still
					works for the next step.
				</p>
			{:else if !data.ai.transcribe}
				<p class="mt-2 text-sm text-(--color-muted)">
					No transcription service is set up; <a class="underline underline-offset-4" href="/admin/ai">AI connection</a>
					is where to add one. A transcript pasted below still works for the next step.
				</p>
			{:else}
				<p class="mt-2 text-sm text-(--color-muted)">
					{#if running}
						Part {Math.min(nextPart + 1, total)} of {total}. Keep this page open. If it does close, the parts already
						done are kept in this browser and it carries on from there.
					{:else if nextPart > 0 && nextPart < total}
						{#if resumed}
							Parts 1 to {nextPart} of {total} were kept from your last visit.
						{:else}
							Stopped after part {nextPart} of {total}.
						{/if}
					{:else if nextPart >= total && total > 0}
						{#if resumed}Kept from your last visit, and not saved to the episode yet.{/if}
						Done: {lineCount} {lineCount === 1 ? 'paragraph' : 'paragraphs'}. Read it through; names and unusual
						words are where mistakes hide.
					{:else if episode.transcript.trim()}
						This episode already has a transcript. Use it as it is, or make a new one from the audio.
					{:else}
						{#if elsewhere}
							The audio is still at {elsewhere}. It is read from there and sent in {total}
							{total === 1 ? 'part' : 'parts'}, one after another.
						{:else}
							The audio is sent in {total} {total === 1 ? 'part' : 'parts'}, one after another.
						{/if}
						{#if cost}{cost}{/if}
					{/if}
				</p>
				{#if running || (nextPart > 0 && nextPart < total)}
					<div
						class="mt-3 h-1.5 overflow-hidden rounded-full bg-(--color-elevate-2)"
						role="progressbar"
						aria-label="Transcription progress"
						aria-valuemin="0"
						aria-valuemax={total}
						aria-valuenow={nextPart}
					>
						<div class="h-full rounded-full bg-(--color-primary) transition-[width] duration-300" style:width="{(nextPart / total) * 100}%"></div>
					</div>
				{/if}
				<div class="mt-3 flex flex-wrap items-center gap-2">
					{#if running}
						<button type="button" class={secondary} disabled={stopping} onclick={() => (stopping = true)}>
							{stopping ? 'Stopping after this part' : 'Stop'}
						</button>
					{:else if nextPart > 0 && nextPart < total}
						<button type="button" class={primary} onclick={() => transcribe(false)}>Carry on from part {nextPart + 1}</button>
						<button type="button" class={secondary} onclick={() => transcribe(true)}>Start again</button>
					{:else}
						<button type="button" class={transcript.trim() ? secondary : primary} onclick={() => transcribe(true)}>
							{transcript.trim() ? 'Transcribe again from the audio' : 'Transcribe the audio'}
						</button>
					{/if}
				</div>
				{#if transcribeError}
					<p class="mt-3 text-sm text-(--color-danger)" role="alert">{transcribeError}</p>
				{/if}
			{/if}

			<label class="mt-4 block text-sm">
				<span class="mb-1 block font-medium">Transcript</span>
				<textarea
					bind:value={transcript}
					readonly={running}
					rows="12"
					class="{field} font-mono text-[13px] leading-relaxed"
					placeholder="[0:12] Maya: Define everyone I know."
				></textarea>
			</label>
			<p class="mt-1 text-xs text-(--color-muted)">
				The services used here do not tell speakers apart. Add names by hand where you want them, like
				<span class="font-mono">[1:05] Maya: ...</span>
			</p>
		</section>

		<section class="{card} mt-4" aria-labelledby="suggestions">
			<div class="flex flex-wrap items-baseline justify-between gap-2">
				<h2 id="suggestions" class="font-semibold">2. Title, description and chapters</h2>
				{#if data.ai.write}
					<p class="text-xs text-(--color-muted)">
						{data.ai.write.supplier}, {data.ai.write.model} ·
						<a class="underline underline-offset-2" href="/admin/ai">change</a>
					</p>
				{/if}
			</div>

			{#if !data.ai.write}
				<p class="mt-2 text-sm text-(--color-muted)">
					No writing service is set up; <a class="underline underline-offset-4" href="/admin/ai">AI connection</a> is where
					to add one.
				</p>
			{:else}
				<p class="mt-2 text-sm text-(--color-muted)">
					{#if !enoughToWorkFrom}
						Needs a transcript first.
					{:else if suggestions}
						Written from the transcript above. Treat these as a first draft and check them against what was said.
					{:else}
						Written from the transcript above and nothing else.
					{/if}
				</p>
				<div class="mt-3">
					<button type="button" class={suggestions ? secondary : primary} disabled={!enoughToWorkFrom || suggesting || running} onclick={suggest}>
						{#if suggesting}
							<span class="inline-block h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent"></span>
							Reading the transcript
						{:else}
							{suggestions ? 'Suggest again' : 'Suggest from the transcript'}
						{/if}
					</button>
				</div>
				{#if suggestError}
					<p class="mt-3 text-sm text-(--color-danger)" role="alert">{suggestError}</p>
				{/if}
			{/if}

			{#if suggestions}
				{#if suggestions.cut}
					<p class="mt-4 text-sm text-(--color-muted)">
						The transcript was too long to send whole, so the end of the episode was left out of this.
					</p>
				{/if}

				<fieldset class="mt-5">
					<legend class="text-sm font-medium">Title</legend>
					<div class="mt-2 space-y-1.5 text-sm">
						{#each suggestions.titles as title, index (title)}
							<label class="flex items-start gap-2.5">
								<input type="radio" name="title" value={index} bind:group={titleChoice} class="mt-1" />
								<span>{title}</span>
							</label>
						{/each}
						<label class="flex items-start gap-2.5 text-(--color-muted)">
							<input type="radio" name="title" value={-1} bind:group={titleChoice} class="mt-1" />
							<span>Keep the current title{episode.title ? `: ${episode.title}` : ''}</span>
						</label>
					</div>
				</fieldset>

				{#if suggestions.description}
					<div class="mt-5">
						<label class="flex items-center gap-2.5 text-sm font-medium">
							<input type="checkbox" bind:checked={useDescription} />
							Description
						</label>
						<textarea bind:value={description} rows="3" disabled={!useDescription} class="{field} mt-2 disabled:opacity-50" aria-label="Description"></textarea>
						{#if episode.excerpt.trim()}
							<p class="mt-1 text-xs text-(--color-muted)">Replaces: {episode.excerpt}</p>
						{/if}
					</div>
				{/if}

				{#if chapters.length}
					<div class="mt-5">
						<label class="flex items-center gap-2.5 text-sm font-medium">
							<input type="checkbox" bind:checked={useChapters} />
							Chapters
						</label>
						<ol class="mt-2 space-y-1.5" class:opacity-50={!useChapters}>
							{#each chapters as chapter, index (chapter.start)}
								<li class="flex items-center gap-3 text-sm">
									<span class="w-14 shrink-0 text-right tabular-nums text-(--color-muted)">{formatTime(chapter.start)}</span>
									<input bind:value={chapter.title} disabled={!useChapters} class={field} aria-label="Chapter {index + 1} title" />
								</li>
							{/each}
						</ol>
						{#if episode.chapters.length}
							<p class="mt-1 text-xs text-(--color-muted)">
								Replaces the {episode.chapters.length} {episode.chapters.length === 1 ? 'chapter' : 'chapters'} this
								episode has now.
							</p>
						{/if}
					</div>
				{:else if data.ai.write}
					<p class="mt-5 text-sm text-(--color-muted)">
						No chapters this time. They need a transcript with times, and at least two clear changes of subject.
					</p>
				{/if}
			{/if}
		</section>

		<section class="{card} mt-4" aria-labelledby="save">
			<h2 id="save" class="font-semibold">3. Save to draft</h2>
			{#if transcriptChanged && transcript.trim()}
				<label class="mt-3 flex items-center gap-2.5 text-sm">
					<input type="checkbox" bind:checked={useTranscript} />
					{episode.transcript.trim() ? 'Replace the saved transcript with the one above' : 'Save the transcript'}
				</label>
			{/if}
			<p class="mt-3 text-sm text-(--color-muted)">
				{#if saved.length}
					Saved to the draft: {list(saved)}. The published episode has not changed.
				{:else if choiceKeys.length}
					Will save the {list(choiceKeys)} to this episode's draft.
				{:else if suggestions || (transcriptChanged && transcript.trim())}
					Nothing is ticked. What this episode already has is kept unless you choose to replace it.
				{:else}
					Nothing to save yet.
				{/if}
			</p>
			<div class="mt-3 flex flex-wrap items-center gap-2">
				<button type="button" class={primary} disabled={!choiceKeys.length || saving || running} onclick={save}>
					{saving ? 'Saving' : 'Save to draft'}
				</button>
				{#if saved.length}
					<a href="/admin/episodes/{episode.id}" class={secondary}>Review in the editor</a>
				{/if}
			</div>
			{#if saveError}
				<p class="mt-3 text-sm text-(--color-danger)" role="alert">{saveError}</p>
			{/if}
		</section>

		<p class="mt-4 max-w-prose text-xs text-(--color-muted)">
			The audio and transcript are sent to the services named above, on your own accounts, and you pay them for what
			is used. Nothing is sent until you press a button on this page.
		</p>
	{/if}
</div>
