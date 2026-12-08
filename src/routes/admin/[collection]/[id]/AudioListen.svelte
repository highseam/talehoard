<script lang="ts">
	/**
	 * Listen to a file from inside the admin, with what there is to know about
	 * it. Shown on an audio document and on an episode that has audio.
	 */
	import type { AudioChange, AudioFacts } from '$lib/talehoard/audioFacts';
	import { formatTime } from '$lib/talehoard/time';

	let {
		facts,
		heading = 'Listen',
		change = null
	}: {
		/** Null for a draft that has had its audio taken off. */
		facts: AudioFacts | null;
		heading?: string;
		/** Set when this is a draft whose audio is not what listeners are getting. */
		change?: AudioChange | null;
	} = $props();

	let audio: HTMLAudioElement | undefined = $state();
	let rate = $state(1);
	const RATES = [1, 1.25, 1.5, 2];
	$effect(() => {
		if (audio) audio.playbackRate = rate;
	});
	const skip = (seconds: number) => {
		if (audio) audio.currentTime = Math.max(0, audio.currentTime + seconds);
	};

	const size = (bytes: number) => (bytes >= 1024 ** 2 ? `${(bytes / 1024 ** 2).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
	const format = $derived(
		!facts
			? ''
			: /mpeg|mp3/i.test(facts.type)
				? 'MP3'
				: /mp4|m4a|aac/i.test(facts.type)
					? 'AAC (M4A)'
					: /ogg|opus/i.test(facts.type)
						? 'Ogg'
						: /wav/i.test(facts.type)
							? 'WAV'
							: facts.type
	);
	const details = $derived(
		!facts
			? []
			: [
					['Length', facts.duration ? formatTime(facts.duration) : null],
					['Size', facts.bytes ? size(facts.bytes) : null],
					['Format', format],
					['Bitrate', facts.bitrateKbps ? `${facts.bitrateKbps} kbps average` : null],
					['Sample rate', facts.sampleRate ? `${facts.sampleRate / 1000} kHz` : null],
					['Channels', facts.channels === 1 ? 'Mono' : facts.channels === 2 ? 'Stereo' : null],
					['ID3 tag', facts.tagBytes === null ? null : facts.tagBytes > 0 ? `Yes, ${size(facts.tagBytes)}` : 'None']
				].filter((row): row is [string, string] => row[1] !== null)
	);
	// What was written for the old recording, as a phrase: "chapters and transcript".
	const toCheck = $derived((change?.check ?? []).join(' and '));
	const small = 'rounded-(--radius) border border-(--color-border) px-2.5 py-1 text-xs font-medium hover:border-(--color-fg)';
</script>

<section class="mb-6 max-w-3xl rounded-xl border border-(--color-border) bg-(--color-elevate) p-4" aria-label={heading}>
	<div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
		<h2 class="text-sm font-semibold">
			{heading}
			{#if change}
				<span class="ml-2 rounded-full border border-(--color-warning,var(--color-border)) px-2 py-0.5 text-[11px] font-medium">
					{facts ? 'New audio, not published' : 'Audio removed, not published'}
				</span>
			{/if}
		</h2>
		{#if facts}
			<p class="min-w-0 truncate font-mono text-xs text-(--color-muted)" title={facts.remote ? facts.url : facts.filename}>
				{facts.remote ? `At another host: ${new URL(facts.url).host}` : facts.filename}
			</p>
		{/if}
	</div>

	{#if change}
		<!-- Swapping the file changes nothing in public until it is published. Say so, here, where the file plays. -->
		<p class="mt-3 rounded-(--radius) border border-(--color-border) bg-(--color-bg) px-3 py-2 text-sm" role="status">
			{#if facts}
				This is the draft’s audio.
			{:else}
				This draft has no audio.
			{/if}
			{#if change.live}
				Listeners still get
				<span class="font-mono text-[13px]">{change.live.filename}</span>{change.live.duration
					? ` (${formatTime(change.live.duration)})`
					: ''} until you publish the changes.
			{:else}
				The published episode has no audio; this one goes out when you publish the changes.
			{/if}
			{#if toCheck}
				The {toCheck} {change.check.length > 1 ? 'were' : change.check[0] === 'chapters' ? 'were' : 'was'} made for the old
				recording, so check {change.check.length > 1 || change.check[0] === 'chapters' ? 'their' : 'its'} times against this one.
			{/if}
		</p>
	{/if}

	{#if facts}
		<!-- Keyed on the address: a different file is a different player, not the old one with a new source half loaded. -->
		{#key facts.url}
			<!-- svelte-ignore a11y_media_has_caption — the transcript, where there is one, is on the episode -->
			<audio bind:this={audio} controls preload="metadata" src={facts.url} class="mt-3 w-full"></audio>
		{/key}
		<div class="mt-2 flex flex-wrap items-center gap-2">
			<button type="button" class={small} onclick={() => skip(-15)}>Back 15 s</button>
			<button type="button" class={small} onclick={() => skip(30)}>Forward 30 s</button>
			<label class="ml-auto flex items-center gap-2 text-xs text-(--color-muted)">
				Speed
				<select bind:value={rate} class="rounded-(--radius) border border-(--color-border) bg-(--color-bg) px-2 py-1 text-xs text-(--color-fg)">
					{#each RATES as option (option)}<option value={option}>{option}×</option>{/each}
				</select>
			</label>
		</div>
		<dl class="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 border-t border-(--color-border) pt-3 text-sm sm:grid-cols-4">
			{#each details as [label, value] (label)}
				<div>
					<dt class="text-xs text-(--color-muted)">{label}</dt>
					<dd class="tabular-nums">{value}</dd>
				</div>
			{/each}
		</dl>
		<p class="mt-3 text-xs text-(--color-muted)">
			{facts.remote
				? 'This plays from the old host, so it may count as a download there.'
				: 'Listening here is not counted as a download.'}
		</p>
	{/if}
</section>
