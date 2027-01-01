<script lang="ts">
	import DocForm from 'highseam/admin/DocForm.svelte';
	import type { ActionData, PageData } from './$types';

	import AudioUpload from './AudioUpload.svelte';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	// Audio goes up in pieces, straight to storage, so its size is not limited
	// by what one request can carry. The ordinary form stays as the fallback
	// for a server with no R2 bucket.
	let plainForm = $state(false);
	const pieces = $derived(data.collection.slug === 'audio' && !plainForm);
</script>

<div class="mb-6">
	<a href="/admin/{data.collection.slug}" class="text-sm text-(--color-muted) hover:text-(--color-fg)">
		← {data.collection.labels.plural}
	</a>
	<h1 class="mt-1 text-2xl font-semibold tracking-tight">
		{pieces ? 'Upload audio' : `New ${data.collection.labels.singular.toLowerCase()}`}
	</h1>
</div>

{#if data.starters.length}
	<p class="mb-6 flex flex-wrap items-center gap-2 text-sm">
		<span class="text-(--color-muted)">Start with</span>
		{#each [{ value: null, label: 'A blank page' }, ...data.starters] as starter (starter.label)}
			<a
				href={starter.value ? `?start=${starter.value}` : '?'}
				aria-current={data.start === starter.value ? 'true' : undefined}
				class="rounded-(--radius) border px-3 py-1.5 {data.start === starter.value
					? 'border-(--color-primary) text-(--color-primary)'
					: 'border-(--color-border) hover:bg-(--color-elevate)'}">{starter.label}</a
			>
		{/each}
	</p>
{/if}

{#if pieces}
	<AudioUpload onUnavailable={() => (plainForm = true)} />
{:else}
{#key data.start}
<DocForm
	collection={data.collection}
	relOptions={data.relOptions}
	values={form?.values ?? data.defaults}
	errors={form?.errors ?? {}}
	message={form?.message}
	submitLabel={data.collection.drafts ? 'Create & publish' : 'Create'}
	action="?/create"
	draftAction={data.collection.drafts ? '?/draft' : undefined}
	draftLabel="Create as draft"
/>
{/key}
{/if}
