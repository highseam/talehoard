<script lang="ts">
	/**
	 * Click-to-load embed. Nothing is requested from YouTube, Spotify or Apple
	 * until the visitor asks for it. The iframe URL is built here from a
	 * provider allowlist; no third-party HTML is ever stored or injected.
	 */
	import type { EmbedView } from '../types';

	let { embed }: { embed: EmbedView } = $props();
	let loaded = $state(false);

	const PROVIDERS: Record<string, { label: string; src: (id: string) => string; ratio: string }> = {
		youtube: {
			label: 'YouTube',
			src: (id) => `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1`,
			ratio: '16 / 9'
		},
		vimeo: {
			label: 'Vimeo',
			src: (id) => `https://player.vimeo.com/video/${encodeURIComponent(id)}?autoplay=1`,
			ratio: '16 / 9'
		},
		spotify: {
			label: 'Spotify',
			src: (id) => `https://open.spotify.com/embed/${id.split('/').map(encodeURIComponent).join('/')}`,
			ratio: 'auto'
		},
		'apple-podcasts': {
			label: 'Apple Podcasts',
			src: (id) => `https://embed.podcasts.apple.com/${id}`,
			ratio: 'auto'
		}
	};

	const provider = $derived(PROVIDERS[embed.provider]);
	const video = $derived(provider?.ratio !== 'auto');
</script>

{#if provider}
	<div class="embed" class:video style:aspect-ratio={video ? provider.ratio : undefined}>
		{#if loaded}
			<iframe
				src={provider.src(embed.embedId)}
				title={embed.title ?? `${provider.label} player`}
				loading="lazy"
				allow="autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-write"
				allowfullscreen
				sandbox="allow-scripts allow-same-origin allow-popups allow-presentation"
			></iframe>
		{:else}
			<button type="button" class="facade" onclick={() => (loaded = true)}>
				{#if embed.thumbUrl && video}<img src={embed.thumbUrl} alt="" loading="lazy" />{/if}
				<span class="cta">
					<svg viewBox="0 0 24 24" aria-hidden="true">
						<path d="M8 5.2v13.6a.6.6 0 0 0 .92.5l10.6-6.8a.6.6 0 0 0 0-1L8.92 4.7A.6.6 0 0 0 8 5.2z" />
					</svg>
					{video ? 'Watch' : 'Listen'} on {provider.label}
				</span>
				<span class="note">Loads content from {provider.label}</span>
			</button>
		{/if}
	</div>
{/if}

<style>
	.embed {
		position: relative;
		border-radius: var(--th-radius);
		overflow: hidden;
		background: var(--th-player-bg);
		min-height: 152px;
	}
	iframe {
		display: block;
		width: 100%;
		height: 100%;
		min-height: 152px;
		border: 0;
	}
	.embed:not(.video) iframe {
		height: 232px;
	}
	.facade {
		position: absolute;
		inset: 0;
		width: 100%;
		border: 0;
		background: var(--th-player-bg);
		color: var(--th-player-ink);
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 8px;
	}
	.facade img {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
		opacity: 0.55;
	}
	.cta {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: 10px;
		padding: 12px 22px 12px 16px;
		border-radius: var(--th-radius-play);
		background: var(--th-accent);
		color: var(--th-on-accent);
		font-weight: 700;
	}
	.cta svg {
		width: 22px;
		height: 22px;
		fill: currentColor;
	}
	.note {
		position: relative;
		font-size: 0.78rem;
		color: var(--th-player-muted);
	}
</style>
