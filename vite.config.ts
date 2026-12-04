import adapter from '@sveltejs/adapter-cloudflare';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			// Workers AI has no local stand-in: the binding always talks to
			// Cloudflare, which needs `wrangler login` and a connection. Plain
			// `pnpm dev` therefore leaves it off, so the site runs offline and
			// logged out. `pnpm dev:ai` turns it on.
			adapter: adapter({ platformProxy: { remoteBindings: process.env.TALEHOARD_REMOTE_AI === '1' } }),
			prerender: { entries: [] }
		})
	],
	optimizeDeps: { exclude: ['highseam'] },
	test: { include: ['src/**/*.test.ts'], environment: 'node' }
});
