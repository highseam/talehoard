<script lang="ts">
	import { goto } from '$app/navigation';
	import { formatDuration } from '$lib/talehoard/time';
	import { MAX_UPLOAD_BYTES, readableBytes, uploadProblem } from '$lib/talehoard/upload';
	import { discardUpload, uploadAudio, type UploadedAudio } from '$lib/talehoard/uploadClient';

	/** Called when the server has no R2 bucket and the ordinary upload form is the only way. */
	let { onUnavailable }: { onUnavailable: () => void } = $props();

	let file = $state<File | null>(null);
	let sent = $state(0);
	let status = $state<'idle' | 'uploading' | 'paused' | 'done' | 'failed'>('idle');
	let message = $state('');
	let resumedFrom = $state(0);
	let audio = $state<UploadedAudio | null>(null);
	let over = $state(false);
	let starting = $state(false);
	let controller: AbortController | null = null;

	const total = $derived(file?.size ?? 0);
	const percent = $derived(total ? Math.floor((sent / total) * 100) : 0);

	function choose(chosen: File | undefined) {
		if (!chosen || status === 'uploading') return;
		const problem = uploadProblem(chosen);
		file = chosen;
		audio = null;
		sent = 0;
		resumedFrom = 0;
		if (problem) {
			// A refused file is not kept: back to the drop zone, with the reason.
			file = null;
			status = 'idle';
			message = problem;
			return;
		}
		start();
	}

	async function start() {
		if (!file) return;
		status = 'uploading';
		message = '';
		controller = new AbortController();
		try {
			audio = await uploadAudio(file, {
				signal: controller.signal,
				onProgress: (bytes) => (sent = bytes),
				onResume: (bytes) => (resumedFrom = bytes)
			});
			status = 'done';
		} catch (err) {
			if (controller.signal.aborted) {
				status = 'paused';
				return;
			}
			const text = err instanceof Error ? err.message : String(err);
			if (text.includes('R2 bucket')) return onUnavailable();
			status = 'failed';
			message = text;
		}
	}

	async function cancel() {
		controller?.abort();
		if (file) await discardUpload(file);
		reset();
	}

	function reset() {
		file = null;
		audio = null;
		sent = 0;
		resumedFrom = 0;
		status = 'idle';
		message = '';
	}

	async function startEpisode() {
		if (!audio || starting) return;
		starting = true;
		try {
			const response = await fetch('/admin/upload-audio/episode', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ audio: audio.id })
			});
			const result = (await response.json()) as { id?: string; message?: string };
			if (!response.ok || !result.id) throw new Error(result.message ?? 'The episode could not be started.');
			await goto(`/admin/episodes/${result.id}`);
		} catch (err) {
			message = err instanceof Error ? err.message : String(err);
			starting = false;
		}
	}

	const primary =
		'inline-flex items-center gap-2 rounded-(--radius) bg-(--color-primary) px-4 py-2 text-sm font-medium text-(--color-primary-fg) disabled:opacity-40';
	const secondary =
		'inline-flex items-center gap-2 rounded-(--radius) border border-(--color-border) px-4 py-2 text-sm font-medium hover:border-(--color-fg) disabled:opacity-40';
</script>

<div class="max-w-2xl">
	{#if status === 'idle'}
		<label
			class="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed px-6 py-12 text-center text-sm transition-colors {over
				? 'border-(--color-fg) bg-(--color-elevate-2)'
				: 'border-(--color-border) bg-(--color-elevate) hover:border-(--color-fg)'}"
			ondragover={(event) => {
				event.preventDefault();
				over = true;
			}}
			ondragleave={() => (over = false)}
			ondrop={(event) => {
				event.preventDefault();
				over = false;
				choose(event.dataTransfer?.files?.[0]);
			}}
		>
			<span class="text-base font-medium">Choose an audio file, or drop one here</span>
			<span class="text-(--color-muted)">MP3 or M4A, up to {readableBytes(MAX_UPLOAD_BYTES)}</span>
			<input
				type="file"
				accept="audio/*,.mp3,.m4a,.m4b,.aac,.wav,.flac,.ogg,.opus"
				class="sr-only"
				onchange={(event) => choose(event.currentTarget.files?.[0])}
			/>
		</label>
		{#if message}
			<p class="mt-3 text-sm text-(--color-danger)" role="alert">{message}</p>
		{/if}
	{:else if file}
		<div class="rounded-xl border border-(--color-border) bg-(--color-elevate) p-5">
			<p class="truncate font-medium">{file.name}</p>
			<p class="mt-0.5 text-sm text-(--color-muted)">
				{#if status === 'done' && audio}
					{readableBytes(audio.filesize)}{audio.duration ? `, ${formatDuration(audio.duration)}` : ''}. In the audio
					library.
				{:else if status === 'paused'}
					Paused at {percent}%. What has gone up is kept.
				{:else if status === 'failed'}
					Stopped at {percent}%. What has gone up is kept.
				{:else}
					{readableBytes(sent)} of {readableBytes(total)}{resumedFrom ? `, carried on from ${Math.floor((resumedFrom / total) * 100)}%` : ''}
				{/if}
			</p>

			{#if status !== 'done'}
				<div
					class="mt-4 h-1.5 overflow-hidden rounded-full bg-(--color-elevate-2)"
					role="progressbar"
					aria-label="Upload progress"
					aria-valuemin="0"
					aria-valuemax="100"
					aria-valuenow={percent}
				>
					<div class="h-full rounded-full bg-(--color-primary) transition-[width] duration-300" style:width="{percent}%"></div>
				</div>
			{/if}

			{#if message}
				<p class="mt-3 text-sm text-(--color-danger)" role="alert">{message}</p>
			{/if}

			<div class="mt-4 flex flex-wrap items-center gap-2">
				{#if status === 'uploading'}
					<button type="button" class={secondary} onclick={() => controller?.abort()}>Pause</button>
					<button type="button" class={secondary} onclick={cancel}>Cancel</button>
				{:else if status === 'paused' || status === 'failed'}
					<button type="button" class={primary} onclick={start}>{status === 'paused' ? 'Carry on' : 'Try again'}</button>
					<button type="button" class={secondary} onclick={cancel}>Cancel</button>
				{:else if status === 'done' && audio}
					<button type="button" class={primary} disabled={starting} onclick={startEpisode}>
						{starting ? 'Starting' : 'Start an episode with it'}
					</button>
					<a href="/admin/audio/{audio.id}" class={secondary}>Open the file</a>
					<button type="button" class={secondary} onclick={reset}>Upload another</button>
				{/if}
			</div>
		</div>
		{#if status === 'uploading'}
			<p class="mt-3 text-xs text-(--color-muted)">
				Keep this page open. If the upload is interrupted, choose the same file again and it carries on.
			</p>
		{/if}
	{/if}
</div>
