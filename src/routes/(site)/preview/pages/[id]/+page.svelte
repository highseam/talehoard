<script lang="ts">
	import { onPreviewData } from 'highseam/preview';
	import type { Doc } from 'highseam/core/types.js';
	import PageDetail from '$lib/talehoard/components/PageDetail.svelte';
	import { toPage } from '$lib/talehoard/pages';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	/** What follows the form as it is typed. Pictures, episodes and people are held as ids, so those arrive on save. */
	const LIVE_FIELDS = ['title', 'intro', 'body'];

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

	const page = $derived.by(() => {
		if (!unsaved) return data.page;
		const merged: Record<string, unknown> = { ...data.doc };
		for (const field of LIVE_FIELDS) if (field in unsaved) merged[field] = unsaved[field];
		return toPage(merged as Doc);
	});
</script>

<svelte:head>
	<title>Preview: {page.title}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<p class="banner">Preview. Changes here are not published yet.</p>
<PageDetail {page} refs={data.refs} show={data.show} preview />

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
