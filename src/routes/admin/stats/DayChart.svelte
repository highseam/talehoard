<script lang="ts">
	/**
	 * Downloads per day as columns. One series, so no legend: the heading
	 * above the chart names it. Hover, touch or the arrow keys read out a day;
	 * the same numbers are in the table the page offers under the chart.
	 */
	interface Day {
		day: string;
		downloads: number;
	}

	let { days }: { days: Day[] } = $props();

	const HEIGHT = 220;
	const MARGIN = { top: 12, right: 8, bottom: 26, left: 40 };

	let width = $state(640);
	let active = $state<number | null>(null);

	const count = new Intl.NumberFormat();
	const shortDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });
	const longDate = new Intl.DateTimeFormat(undefined, {
		weekday: 'short',
		day: 'numeric',
		month: 'short',
		year: 'numeric',
		timeZone: 'UTC'
	});
	const at = (day: string) => new Date(`${day}T00:00:00Z`);

	/** A round step that gives at most four intervals up to `max`. */
	function tickStep(max: number): number {
		if (max <= 4) return 1;
		const magnitude = 10 ** Math.floor(Math.log10(max / 4));
		return [1, 2, 5, 10].map((m) => m * magnitude).find((step) => max / step <= 4) ?? 10 * magnitude;
	}

	const peak = $derived(Math.max(0, ...days.map((d) => d.downloads)));
	const step = $derived(tickStep(peak));
	const top = $derived(Math.max(4, Math.ceil(peak / step) * step));
	const ticks = $derived(Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step));

	const plotWidth = $derived(Math.max(0, width - MARGIN.left - MARGIN.right));
	const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
	const band = $derived(days.length ? plotWidth / days.length : 0);
	// Thin marks: never wider than 24px, and always a 2px gap to the neighbour.
	const barWidth = $derived(Math.max(1, Math.min(24, band - 2)));
	const y = (value: number) => MARGIN.top + plotHeight - (value / top) * plotHeight;
	const baseline = MARGIN.top + plotHeight;

	/** Rounded at the data end, square on the baseline. */
	function column(index: number, value: number): string {
		const x = MARGIN.left + index * band + (band - barWidth) / 2;
		const height = Math.max(2, baseline - y(value));
		const radius = Math.min(4, barWidth / 2, height);
		const topY = baseline - height;
		return `M${x},${baseline}V${topY + radius}Q${x},${topY} ${x + radius},${topY}H${x + barWidth - radius}Q${x + barWidth},${topY} ${x + barWidth},${topY + radius}V${baseline}Z`;
	}

	// A handful of dates along the bottom: both ends, and a few between.
	const labelled = $derived.by(() => {
		const last = days.length - 1;
		if (last < 1) return days.length ? [0] : [];
		const wanted = Math.min(last, Math.max(1, Math.floor(plotWidth / 110)));
		return Array.from(new Set(Array.from({ length: wanted + 1 }, (_, i) => Math.round((i * last) / wanted))));
	});

	/**
	 * With wide columns every date sits under its column. With narrow ones the
	 * first and last dates would spill past the plot, so they hug its edges.
	 */
	function edgeLabel(index: number): 'start' | 'end' | null {
		if (band >= 56) return null;
		return index === 0 ? 'start' : index === days.length - 1 ? 'end' : null;
	}

	function pointAt(event: PointerEvent) {
		if (!band) return;
		const box = (event.currentTarget as SVGElement).getBoundingClientRect();
		const index = Math.floor((event.clientX - box.left - MARGIN.left) / band);
		active = index >= 0 && index < days.length ? index : null;
	}

	function onKey(event: KeyboardEvent) {
		if (!days.length) return;
		const last = days.length - 1;
		if (event.key === 'ArrowLeft') active = Math.max(0, (active ?? last + 1) - 1);
		else if (event.key === 'ArrowRight') active = Math.min(last, (active ?? -1) + 1);
		else if (event.key === 'Home') active = 0;
		else if (event.key === 'End') active = last;
		else if (event.key === 'Escape') active = null;
		else return;
		event.preventDefault();
	}

	const tip = $derived(active === null ? null : days[active]);
	const tipX = $derived(active === null ? 0 : MARGIN.left + active * band + band / 2);
	const tipY = $derived(tip ? y(tip.downloads) : 0);
	const summary = $derived(
		days.length
			? `Downloads per day from ${longDate.format(at(days[0].day))} to ${longDate.format(at(days[days.length - 1].day))}. Highest day: ${count.format(peak)}. Use the arrow keys to read each day.`
			: 'No days to show.'
	);
</script>

<div class="chart" bind:clientWidth={width}>
	<!-- The chart is one focusable picture whose days can be read with the arrow keys. -->
	<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
	<svg
		{width}
		height={HEIGHT}
		role="img"
		aria-label={summary}
		tabindex="0"
		onpointermove={pointAt}
		onpointerdown={pointAt}
		onpointerleave={() => (active = null)}
		onkeydown={onKey}
		onblur={() => (active = null)}
	>
		{#each ticks as tick (tick)}
			<line class="grid" x1={MARGIN.left} x2={width - MARGIN.right} y1={y(tick)} y2={y(tick)} />
			<text class="axis" x={MARGIN.left - 8} y={y(tick)} dy="0.32em" text-anchor="end">{count.format(tick)}</text>
		{/each}

		{#if active !== null}
			<rect class="band" x={MARGIN.left + active * band} y={MARGIN.top} width={band} height={plotHeight} />
		{/if}

		{#each days as day, index (day.day)}
			{#if day.downloads > 0}
				<path class="bar" d={column(index, day.downloads)} />
			{/if}
		{/each}

		{#each labelled as index (index)}
			<text
				class="axis"
				x={MARGIN.left + index * band + band / 2}
				y={HEIGHT - 8}
				text-anchor={edgeLabel(index) ?? 'middle'}
				dx={edgeLabel(index) === 'start' ? -band / 2 : edgeLabel(index) === 'end' ? band / 2 : 0}
			>
				{shortDate.format(at(days[index].day))}
			</text>
		{/each}
	</svg>

	{#if tip}
		<div
			class="tip"
			class:left={tipX > width - 90}
			class:right={tipX < 90}
			style:left="{tipX}px"
			style:top="{tipY}px"
			aria-live="polite"
		>
			<strong>{count.format(tip.downloads)}</strong>
			<span>{longDate.format(at(tip.day))}</span>
		</div>
	{/if}
</div>

<style>
	.chart {
		position: relative;
		width: 100%;
	}
	svg {
		display: block;
		touch-action: pan-y;
		border-radius: var(--radius);
	}
	svg:focus-visible {
		outline: 2px solid var(--color-fg);
		outline-offset: 4px;
	}
	.grid {
		stroke: var(--color-border);
		stroke-width: 1;
		shape-rendering: crispEdges;
	}
	.axis {
		fill: var(--color-muted);
		font-size: 11px;
		font-variant-numeric: tabular-nums;
	}
	.band {
		fill: var(--color-elevate-2);
	}
	.bar {
		fill: var(--color-primary);
	}
	.tip {
		position: absolute;
		transform: translate(-50%, calc(-100% - 8px));
		display: grid;
		gap: 1px;
		padding: 6px 10px;
		border: 1px solid var(--color-border);
		border-radius: var(--radius);
		background: var(--color-bg);
		color: var(--color-fg);
		font-size: 12px;
		line-height: 1.3;
		white-space: nowrap;
		pointer-events: none;
		box-shadow: 0 4px 14px rgb(0 0 0 / 0.12);
	}
	.tip.left {
		transform: translate(-100%, calc(-100% - 8px));
	}
	.tip.right {
		transform: translate(0, calc(-100% - 8px));
	}
	.tip strong {
		font-size: 15px;
		font-variant-numeric: tabular-nums;
	}
	.tip span {
		color: var(--color-muted);
	}
</style>
