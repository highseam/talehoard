<script lang="ts">
	/** Across the top of every page for somebody previewing, so a preview is never mistaken for the real thing. */
	let { showing }: { showing: string } = $props();
</script>

<form class="bar" method="POST" action="/preview">
	<p><strong>Preview:</strong> {showing}. Listeners can’t see this.</p>
	<button>Leave preview</button>
</form>

<style>
	.bar {
		position: sticky;
		top: 0;
		z-index: 30;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 4px 18px;
		padding: 8px var(--th-gutter);
		background: #ffd84d;
		color: #1a1600;
		font-size: var(--th-size-small);
	}
	p {
		margin: 0;
	}
	button {
		padding: 4px 12px;
		border: 1px solid currentColor;
		border-radius: 999px;
		background: none;
		color: inherit;
		font: inherit;
		font-weight: 600;
		cursor: pointer;
	}
</style>
