<script lang="ts">
	/**
	 * The full-screen player: a large picture, the line being spoken, and
	 * everything needed to move about: scenes, other episodes, next and
	 * previous. It fills the page; where the browser allows, it can take the
	 * whole screen too. The audio lives in the bar underneath and is untouched.
	 */
	import { fade, fly } from 'svelte/transition';
	import { captions, roomFor } from '../captions';
	import { chapterAt, comingUp, fadeAt, named, pictureAt } from '../chapters';
	import { closeNowPlaying } from '../nowPlaying';
	import { beside, isCurrent, nextRate, play, player, seekBy, setKeepGoing } from '../player.svelte';
	import { formatTime } from '../time';
	import type { PlayerEpisode } from '../types';
	import Scrubber from './Scrubber.svelte';

	/** As the style below: where the scene's name moves up to the top, to leave room for the words. */
	const SMALL = '(max-width: 760px), (orientation: portrait), (max-height: 480px)';
	/** As the style below: a phone on its side, where the picture takes the full height and the words share what is beside it. */
	const SIDE = '(orientation: landscape) and (max-height: 480px)';
	const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
	const details = $derived(player.details);
	const episode = $derived(player.episode);
	const scenes = $derived(named(details.chapters));
	const scene = $derived(chapterAt(scenes, player.currentTime));
	const picture = $derived(pictureAt(details.chapters, player.currentTime) ?? (episode?.coverUrl ? { url: episode.coverUrl, alt: '' } : null));
	const turn = $derived(calm ? 0 : fadeAt(details.chapters, player.currentTime));
	// Fetched ahead while it plays, so a quick change of picture never waits for the network. Nothing is shown early.
	const ahead = $derived(player.playing ? comingUp(details.chapters, player.currentTime).map((image) => image.url).join('\n') : '');
	$effect(() => {
		for (const url of ahead.split('\n')) if (url) new Image().src = url;
	});
	// Long lines are cut to what fits in the space there is, and turn with the voice.
	let wide = $state(0);
	let tall = $state(0);
	let paragraph: HTMLElement | undefined = $state();
	const limit = $derived.by(() => {
		if (!wide || !paragraph) return 100;
		const { fontSize, lineHeight } = getComputedStyle(paragraph);
		const rows = matchMedia(SIDE).matches ? Math.min(5, Math.max(1, Math.floor(tall / parseFloat(lineHeight)))) : matchMedia(SMALL).matches ? 3 : 5;
		return roomFor(wide, parseFloat(fontSize), rows);
	});
	const pages = $derived(captions(details.lines, limit));
	const line = $derived(pages[chapterAt(pages, player.currentTime)] ?? null);
	const reached = $derived(Math.max(player.reached, player.currentTime));
	const next = $derived(beside(1));
	const previous = $derived(beside(-1));

	let list = $state(false);
	let tab = $state<'scenes' | 'episodes'>('scenes');
	const showing = $derived(tab === 'scenes' && scenes.length ? 'scenes' : 'episodes');

	/** The first picture of a scene, once the listener has got to it. */
	function thumb(index: number): string | null {
		const start = scenes[index].start;
		return start <= reached ? (pictureAt(details.chapters, start)?.url ?? null) : null;
	}
	function choose(chosen: PlayerEpisode) {
		if (isCurrent(chosen.slug)) player.playing = true;
		else play(chosen);
	}

	// A list opens at the place the listener is, not at its top.
	let lists: HTMLElement | undefined = $state();
	$effect(() => {
		void showing;
		lists?.querySelector('.now')?.scrollIntoView({ block: 'center' });
	});

	// While this is open the page behind it is out of reach, and comes back as it was.
	let root: HTMLElement | undefined = $state();
	$effect(() => {
		if (!root) return;
		const behind = [...(root.parentElement?.children ?? [])].filter((el): el is HTMLElement => el !== root && el instanceof HTMLElement && !el.inert);
		const focused = document.activeElement as HTMLElement | null;
		const overflow = document.documentElement.style.overflow;
		for (const el of behind) el.inert = true;
		document.documentElement.style.overflow = 'hidden';
		root.focus({ preventScroll: true });
		return () => {
			for (const el of behind) el.inert = false;
			document.documentElement.style.overflow = overflow;
			if (document.fullscreenElement) void document.exitFullscreen();
			focused?.focus?.({ preventScroll: true });
		};
	});

	// A story told in pictures is being watched: keep the phone from going dark while it plays.
	const watching = $derived(player.playing && details.chapters.some((c) => c.image));
	$effect(() => {
		if (!watching || !('wakeLock' in navigator)) return;
		let lock: WakeLockSentinel | null = null;
		let over = false;
		const ask = () => {
			if (document.visibilityState !== 'visible') return;
			navigator.wakeLock.request('screen').then((got) => (over ? void got.release() : (lock = got))).catch(() => {});
		};
		ask();
		document.addEventListener('visibilitychange', ask);
		return () => {
			over = true;
			document.removeEventListener('visibilitychange', ask);
			void lock?.release();
		};
	});

	let whole = $state(false);
	const canFill = document.fullscreenEnabled;
	function fill() {
		if (document.fullscreenElement) void document.exitFullscreen();
		else document.documentElement.requestFullscreen().catch(() => {});
	}
</script>

<svelte:window onkeydown={(event) => event.key === 'Escape' && closeNowPlaying()} />
<svelte:document onfullscreenchange={() => (whole = Boolean(document.fullscreenElement))} />

{#if episode}
	<div class="full" class:listing={list} role="dialog" aria-modal="true" aria-label="Now playing" tabindex="-1" bind:this={root} transition:fly={{ y: calm ? 0 : 60, duration: calm ? 0 : 220 }}>
		<header>
			<button type="button" class="icon" onclick={closeNowPlaying} aria-label="Close the full-screen player" title="Close (Esc)">
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9l7 7 7-7" /></svg>
			</button>
			<p class="what">
				<a href="/episodes/{episode.slug}">{episode.title}</a>
				<span class="show">{episode.showTitle}</span>
				<span class="scene">{scene >= 0 ? scenes[scene].title : episode.showTitle}</span>
			</p>
			{#if canFill}
				<button type="button" class="icon wide" onclick={fill} aria-pressed={whole} aria-label={whole ? 'Leave whole screen' : 'Use the whole screen'} title={whole ? 'Leave whole screen' : 'Use the whole screen'}>
					<svg viewBox="0 0 24 24" aria-hidden="true"><path d={whole ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'} /></svg>
				</button>
			{/if}
			<button type="button" class="icon" class:on={list} onclick={() => (list = !list)} aria-expanded={list} aria-label="Scenes and episodes" title="Scenes and episodes">
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10" /></svg>
			</button>
		</header>

		<div class="stage" class:list>
			<div class="picture">
				{#if picture}
					{#key picture.url}
						<img src={picture.url} alt={picture.alt} in:fade={{ duration: turn }} out:fade={{ delay: turn, duration: 0 }} />
					{/key}
				{/if}
			</div>

			<div class="words" bind:clientHeight={tall}>
				<h2 class="th-display">{scene >= 0 ? scenes[scene].title : episode.title}</h2>
				<p bind:this={paragraph} bind:clientWidth={wide}>{#if line}{#if line.speaker}<strong>{line.speaker}</strong>{/if} {line.text}{/if}</p>
			</div>

			{#if list}
				<div class="lists" bind:this={lists}>
					<div class="tabs" role="tablist" aria-label="Lists">
						{#if scenes.length}
							<button type="button" role="tab" aria-selected={showing === 'scenes'} onclick={() => (tab = 'scenes')}>{details.chapters.some((c) => c.image) ? 'Scenes' : 'Chapters'}</button>
						{/if}
						<button type="button" role="tab" aria-selected={showing === 'episodes'} onclick={() => (tab = 'episodes')}>Episodes</button>
					</div>
					{#if showing === 'scenes'}
						<div role="tabpanel" aria-label="Scenes">
							<ol>
								{#each scenes as item, i (item.start)}
									<li>
										<button type="button" class:now={i === scene} aria-current={i === scene ? 'true' : undefined} onclick={() => play(episode, item.start)}>
											{#if thumb(i)}<img src={thumb(i)} alt="" loading="lazy" />{:else if details.chapters.some((c) => c.image)}<span class="blank"></span>{/if}
											<span class="name">{item.title}</span>
											<span class="num">{formatTime(item.start)}</span>
										</button>
									</li>
								{/each}
							</ol>
						</div>
					{:else}
						<div role="tabpanel" aria-label="Episodes">
							<label><input type="checkbox" checked={player.keepGoing} onchange={(event) => setKeepGoing(event.currentTarget.checked)} /> Go on to the next episode</label>
							<ol>
								{#each details.nearby as item (item.slug)}
									<li>
										<button type="button" class:now={isCurrent(item.slug)} aria-current={isCurrent(item.slug) ? 'true' : undefined} onclick={() => choose(item)}>
											{#if item.coverUrl}<img src={item.coverUrl} alt="" loading="lazy" />{/if}
											<span class="name">{item.number ? `${item.number}. ` : ''}{item.title}</span>
											<span class="num">{item.duration ? formatTime(item.duration) : ''}</span>
										</button>
									</li>
								{/each}
							</ol>
						</div>
					{/if}
				</div>
			{/if}
		</div>

		<footer>
			<Scrubber chapters={scenes} />
			<div class="controls">
				<button type="button" class="rate" onclick={nextRate} aria-label="Playback speed, {player.rate} times">{player.rate}×</button>
				<div class="middle">
					<button type="button" class="icon" disabled={!previous} onclick={() => previous && play(previous)} aria-label={previous ? `Previous episode: ${previous.title}` : 'No earlier episode'} title={previous?.title}>
						<svg viewBox="0 0 24 24" class="solid" aria-hidden="true"><path d="M6 5h2.5v14H6zM19 5.6v12.8a.6.6 0 0 1-.93.5L9 12.5a.6.6 0 0 1 0-1l9.07-6.4a.6.6 0 0 1 .93.5z" /></svg>
					</button>
					<button type="button" class="skip" onclick={() => seekBy(-15)} aria-label="Back 15 seconds">−15</button>
					<button type="button" class="toggle" class:loading={player.loading} onclick={() => (player.playing = !player.playing)} aria-label={player.playing ? 'Pause' : 'Play'} aria-busy={player.loading}>
						<svg viewBox="0 0 24 24" class="solid" aria-hidden="true"><path d={player.playing ? 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z' : 'M8 5.2v13.6a.6.6 0 0 0 .92.5l10.6-6.8a.6.6 0 0 0 0-1L8.92 4.7A.6.6 0 0 0 8 5.2z'} /></svg>
					</button>
					<button type="button" class="skip" onclick={() => seekBy(30)} aria-label="Forward 30 seconds">+30</button>
					<button type="button" class="icon" disabled={!next} onclick={() => next && play(next)} aria-label={next ? `Next episode: ${next.title}` : 'No later episode yet'} title={next?.title}>
						<svg viewBox="0 0 24 24" class="solid" aria-hidden="true"><path d="M15.500 5H18v14h-2.500zM5 5.600v12.800a.6.6 0 0 0 .93.5L15 12.500a.6.6 0 0 0 0-1L5.930 5.100a.6.6 0 0 0-.93.5z" /></svg>
					</button>
				</div>
				<p class="next">{#if next}<span>{player.keepGoing ? 'Up next' : 'Next'}</span> {next.title}{/if}</p>
			</div>
		</footer>
	</div>
{/if}

<style>
	.full {
		position: fixed;
		inset: 0;
		z-index: 60;
		display: grid;
		/* Not `auto`: a long title would make the whole player wider than the phone. */
		grid-template-columns: minmax(0, 1fr);
		grid-template-rows: auto minmax(0, 1fr) auto;
		gap: 16px;
		padding: calc(14px + env(safe-area-inset-top, 0px)) calc(24px + env(safe-area-inset-right, 0px)) calc(18px + env(safe-area-inset-bottom, 0px)) calc(24px + env(safe-area-inset-left, 0px));
		background: var(--th-player-bg);
		color: var(--th-player-ink);
		outline: none;
	}
	.full :is(button, a, input):focus-visible {
		outline-color: var(--th-player-ink);
	}
	button {
		padding: 0;
		border: 0;
		background: none;
	}
	header {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.what {
		flex: 1;
		min-width: 0;
		margin: 0 8px;
		line-height: 1.3;
	}
	.what > * {
		display: block;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.what .scene {
		display: none;
	}
	.what a {
		font-weight: 700;
		text-decoration: none;
	}
	.what a:hover {
		text-decoration: underline;
	}
	.what span,
	.num,
	.next {
		color: var(--th-player-muted);
		font-size: 0.875rem;
	}
	.icon {
		display: grid;
		place-items: center;
		flex-shrink: 0;
		width: 44px;
		height: 44px;
		border-radius: var(--th-radius-play);
	}
	.icon svg {
		width: 24px;
		height: 24px;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	svg.solid {
		fill: currentColor;
		stroke: none;
	}
	.icon:not(:disabled):hover,
	.icon.on,
	.skip:hover,
	.rate:hover {
		background: color-mix(in srgb, var(--th-player-ink) 14%, transparent);
	}
	.icon:disabled {
		opacity: 0.3;
		cursor: default;
	}

	.stage {
		display: grid;
		grid-template-columns: minmax(0, auto) minmax(0, 1fr);
		grid-template-rows: minmax(0, 1fr);
		gap: 48px;
		min-height: 0;
	}
	.stage.list {
		grid-template-columns: minmax(0, auto) minmax(0, 1fr) 340px;
		gap: 36px;
	}
	.picture {
		position: relative;
		height: 100%;
		aspect-ratio: 1;
		max-width: 60vw;
	}
	.list .picture {
		max-width: 46vw;
	}
	.picture img {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: contain;
		border-radius: var(--th-radius-art);
	}
	.words {
		align-self: center;
		max-width: 34rem;
		max-height: 100%;
		overflow: auto;
	}
	/* A full page of text, kept clear, so the title above does not move as pages turn. */
	.words p {
		min-height: calc(5 * 1.45em);
	}
	h2 {
		font-size: var(--th-size-feature);
	}
	.words p {
		margin: 20px 0 0;
		font-size: clamp(1.25rem, 1rem + 1vw, 1.75rem);
		line-height: 1.45;
	}
	.words strong {
		margin-right: 0.3em;
		color: var(--th-player-muted);
	}

	.lists {
		display: flex;
		flex-direction: column;
		min-height: 0;
	}
	.lists [role='tabpanel'] {
		flex: 1;
		min-height: 0;
		overflow: auto;
		overscroll-behavior: contain;
	}
	.tabs {
		display: flex;
		gap: 24px;
		margin-bottom: 8px;
		border-bottom: 1px solid color-mix(in srgb, var(--th-player-ink) 20%, transparent);
	}
	.tabs button {
		min-height: 44px;
		margin-bottom: -1px;
		border-bottom: 3px solid transparent;
		color: var(--th-player-muted);
		font-weight: 700;
	}
	.tabs [aria-selected='true'] {
		border-color: var(--th-player-accent);
		color: inherit;
	}
	.lists ol {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.lists li button {
		display: flex;
		align-items: center;
		gap: 12px;
		width: 100%;
		min-height: 52px;
		padding: 6px 10px 6px 8px;
		border-radius: var(--th-radius);
		text-align: left;
		line-height: 1.25;
	}
	.lists li button:hover {
		background: color-mix(in srgb, var(--th-player-ink) 9%, transparent);
	}
	.lists li .now {
		background: color-mix(in srgb, var(--th-player-ink) 14%, transparent);
		box-shadow: inset 3px 0 0 var(--th-player-accent);
		font-weight: 700;
	}
	.lists img,
	.blank {
		flex-shrink: 0;
		width: 44px;
		height: 44px;
		border-radius: var(--th-radius);
		object-fit: cover;
	}
	.blank {
		background: color-mix(in srgb, var(--th-player-ink) 8%, transparent);
	}
	.name {
		flex: 1;
		min-width: 0;
	}
	.num {
		font-weight: 400;
		font-variant-numeric: tabular-nums;
	}
	label {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 44px;
		padding: 0 10px;
		cursor: pointer;
	}
	label input {
		width: 18px;
		height: 18px;
		margin: 0;
		accent-color: var(--th-player-accent);
	}

	footer {
		width: 100%;
		max-width: 1180px;
		margin: 0 auto;
	}
	.controls {
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		align-items: center;
		gap: 12px;
		margin-top: 8px;
	}
	.middle {
		display: flex;
		align-items: center;
		gap: 14px;
	}
	.skip,
	.rate {
		width: 52px;
		height: 44px;
		border-radius: var(--th-radius-play);
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.toggle {
		position: relative;
		display: grid;
		place-items: center;
		width: 64px;
		height: 64px;
		border-radius: var(--th-radius-play);
		background: var(--th-player-accent);
		color: var(--th-player-bg);
	}
	.toggle svg {
		width: 34px;
		height: 34px;
	}
	.toggle.loading {
		opacity: 0.65;
	}
	.next {
		margin: 0;
		overflow: hidden;
		text-align: right;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.next span {
		margin-right: 0.4em;
		font-weight: 700;
	}

	/* Upright: a phone, or a narrow window. The picture sits on top; the lists take the place of picture and words. */
	@media (orientation: portrait), (max-width: 760px) and (min-height: 481px) {
		.full {
			gap: 10px;
			padding-left: calc(16px + env(safe-area-inset-left, 0px));
			padding-right: calc(16px + env(safe-area-inset-right, 0px));
		}
		.stage,
		.stage.list {
			display: flex;
			flex-direction: column;
			gap: 12px;
		}
		/* The words get the room they need, and the picture is as large as what is left. */
		.picture,
		.list .picture {
			flex: 1;
			min-height: 0;
			width: 100%;
			height: auto;
			max-width: none;
			aspect-ratio: auto;
			container-type: size;
		}
		.picture img {
			inset: 0;
			margin: auto;
			width: min(100cqw, 100cqh);
			height: min(100cqw, 100cqh);
		}
		.words {
			flex: none;
			align-self: stretch;
			max-width: none;
			max-height: 45%;
		}
		.words p {
			margin: 0;
			min-height: calc(3 * 1.4em);
			font-size: 1.2rem;
			line-height: 1.4;
		}
		.list .picture,
		.list .words {
			display: none;
		}
		.lists {
			flex: 1;
		}
		.controls {
			grid-template-columns: auto 1fr;
			gap: 6px;
		}
		.middle {
			grid-column: 1 / -1;
			grid-row: 1;
			justify-content: space-between;
		}
	}
	/* A phone on its side, in a browser tab or filling the screen: the picture has the whole height, everything else is beside it. */
	@media (orientation: landscape) and (max-height: 480px) {
		.full {
			--high: calc(100vh - 12px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px));
			grid-template: 'picture top' auto 'picture words' minmax(0, 1fr) 'picture controls' auto / auto minmax(0, 1fr);
			gap: 4px 20px;
			padding: calc(6px + env(safe-area-inset-top, 0px)) calc(12px + env(safe-area-inset-right, 0px)) calc(6px + env(safe-area-inset-bottom, 0px)) calc(12px + env(safe-area-inset-left, 0px));
		}
		@supports (height: 100dvh) {
			.full {
				--high: calc(100dvh - 12px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px));
			}
		}
		header {
			grid-area: top;
		}
		.stage,
		.stage.list {
			display: contents;
		}
		/* Never so wide that the buttons beside it run out of room. */
		.picture {
			grid-area: picture;
			align-self: center;
			width: min(var(--high), 100vw - 370px - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px));
			height: auto;
			max-width: none;
		}
		.words {
			grid-area: words;
			align-self: stretch;
			display: grid;
			align-content: center;
			max-width: none;
		}
		.words p {
			margin: 0;
			min-height: 0;
			font-size: clamp(1.05rem, 5.2vh, 1.35rem);
		}
		/* The lists take the picture's place, and the controls stay within reach. */
		.full.listing {
			grid-template-columns: minmax(0, 1fr) minmax(326px, 1fr);
		}
		.list .picture {
			display: none;
		}
		.lists {
			grid-area: picture;
		}
		footer {
			grid-area: controls;
			max-width: none;
		}
		.controls {
			grid-template-columns: auto minmax(0, 1fr);
			margin-top: 2px;
		}
		.middle {
			justify-content: space-between;
			gap: 4px;
		}
		.toggle {
			width: 48px;
			height: 48px;
		}
		.next {
			display: none;
		}
	}
	/* Either of those: the scene's name sits under the episode's, in place of the show's. */
	@media (max-width: 760px), (orientation: portrait), (max-height: 480px) {
		.words h2,
		.what .show {
			display: none;
		}
		.what .scene {
			display: block;
		}
	}
</style>
