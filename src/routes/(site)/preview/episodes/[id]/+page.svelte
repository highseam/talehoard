<script lang="ts">
	import { onPreviewData } from 'highseam/preview';
	import type { Doc } from 'highseam/core/types.js';
	import EpisodeDetail from '$lib/talehoard/components/EpisodeDetail.svelte';
	import { toEpisode } from '$lib/talehoard/load';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	/**
	 * Fields that follow the form as it is typed in. Audio, artwork and people
	 * are references the form holds only as ids, so those update on save.
	 */
	const LIVE_FIELDS = [
		'title',
		'excerpt',
		'notes',
		'chapters',
		'transcript',
		'topics',
		'number',
		'season',
		'publishedAt',
		'listenLinks',
		'explicit',
		'episodeType'
	];

	let unsaved = $state<Record<string, unknown> | null>(null);
	$effect(() => onPreviewData((doc) => (unsaved = doc)));

	// The pane reloads on every save. Put the editor back where they were
	// reading, instead of at the top of the page each time.
	$effect(() => {
		const key = `talehoard:preview-scroll:${data.doc.id}`;
		try {
			const saved = Number(sessionStorage.getItem(key));
			if (saved > 0) scrollTo(0, saved);
		} catch {
			// No session storage: start at the top.
		}
		const remember = () => {
			try {
				sessionStorage.setItem(key, String(scrollY));
			} catch {
				// As above.
			}
		};
		addEventListener('scroll', remember, { passive: true });
		return () => removeEventListener('scroll', remember);
	});

	const episode = $derived.by(() => {
		if (!unsaved) return data.episode;
		const merged: Record<string, unknown> = { ...data.doc };
		for (const field of LIVE_FIELDS) if (field in unsaved) merged[field] = unsaved[field];
		const live = toEpisode(merged as Doc, 'full', data.show);
		// The form knows a chapter's picture only by id. Ones already saved can still be shown.
		const images = new Map(data.episode.chapters.map((chapter) => [chapter.imageId, chapter.image]));
		for (const chapter of live.chapters) if (chapter.imageId) chapter.image = images.get(chapter.imageId);
		return live;
	});
</script>

<svelte:head>
	<title>Preview: {episode.title}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<p class="banner">Preview. Changes here are not published yet.</p>
<EpisodeDetail {episode} show={data.show} origin={data.origin} playable={data.playable} />

<style>
	.banner {
		margin: 0;
		padding: 8px var(--th-gutter);
		background: var(--th-ink);
		color: var(--th-bg);
		font-size: var(--th-size-small);
		font-weight: 600;
		text-align: center;
	}
</style>
