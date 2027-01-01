<script lang="ts">
	/** Where the episode is up to, and a handle to move it. `chapters` adds a mark where each one starts. */
	import { player } from '../player.svelte';
	import { formatTime } from '../time';

	let { chapters = [] }: { chapters?: { start: number }[] } = $props();

	let scrubbing = $state(false);
	let scrubValue = $state(0);
	const shown = $derived(scrubbing ? scrubValue : player.currentTime);
	const total = $derived(player.duration || player.episode?.duration || 0);
	const marks = $derived(total ? chapters.filter((c) => c.start > 0 && c.start < total).map((c) => (c.start / total) * 100) : []);
</script>

<div class="timeline">
	<span class="time">{formatTime(shown)}</span>
	<span class="track">
	{#each marks as mark (mark)}<i style:left="{mark}%"></i>{/each}
	<input
		type="range"
		min="0"
		max={total || 1}
		step="1"
		value={shown}
		style:--p="{total ? Math.min(100, (shown / total) * 100) : 0}%"
		aria-label="Position"
		aria-valuetext="{formatTime(shown)} of {formatTime(total)}"
		oninput={(event) => {
			scrubbing = true;
			scrubValue = Number(event.currentTarget.value);
		}}
		onchange={(event) => {
			player.pendingSeek = Number(event.currentTarget.value);
			scrubbing = false;
		}}
	/>
	</span>
	<span class="time">{formatTime(total)}</span>
</div>

<style>
	.timeline {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
	}
	.time {
		font-size: 0.78rem;
		font-variant-numeric: tabular-nums;
		color: var(--th-player-muted);
		min-width: 3.2em;
		text-align: center;
	}
	.track {
		position: relative;
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
	}
	.track i {
		position: absolute;
		top: 50%;
		width: 2px;
		height: 10px;
		margin: -5px 0 0 -1px;
		background: color-mix(in srgb, var(--th-player-ink) 55%, var(--th-player-bg));
		pointer-events: none;
	}
	input[type='range'] {
		position: relative;
		flex: 1;
		width: 100%;
		min-width: 0;
		height: 20px;
		margin: 0;
		appearance: none;
		-webkit-appearance: none;
		background: transparent;
		cursor: pointer;
		--track: linear-gradient(
			to right,
			var(--th-player-accent) var(--p, 0%),
			color-mix(in srgb, var(--th-player-ink) 28%, transparent) var(--p, 0%)
		);
	}
	input[type='range']::-webkit-slider-runnable-track {
		height: 4px;
		border-radius: 2px;
		background: var(--track);
	}
	input[type='range']::-moz-range-track {
		height: 4px;
		border-radius: 2px;
		background: var(--track);
	}
	input[type='range']::-webkit-slider-thumb {
		-webkit-appearance: none;
		width: 12px;
		height: 12px;
		margin-top: -4px;
		border-radius: 50%;
		background: var(--th-player-ink);
	}
	input[type='range']::-moz-range-thumb {
		width: 12px;
		height: 12px;
		border: 0;
		border-radius: 50%;
		background: var(--th-player-ink);
	}
</style>
