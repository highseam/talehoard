import { defineCollection, defineConfig } from 'highseam';
import type { AccessFn } from 'highseam';
import { podcast } from '$lib/talehoard/preset';

const isLoggedIn: AccessFn = ({ req }) => Boolean(req.user);

const users = defineCollection({
	slug: 'users',
	auth: true,
	admin: { useAsTitle: 'email' },
	access: { read: isLoggedIn, create: isLoggedIn, update: isLoggedIn, delete: isLoggedIn },
	fields: [{ name: 'name', type: 'text', required: true }]
});

// Images: show artwork, episode covers, people photos, pictures in show notes.
const media = defineCollection({
	slug: 'media',
	upload: { mimeTypes: ['image/'], maxFileSize: 10 * 1024 * 1024 },
	admin: {
		useAsTitle: 'filename',
		defaultColumns: ['filename', 'alt', 'mimeType'],
		description: 'Artwork, episode covers and photos.'
	},
	access: { read: () => true, create: isLoggedIn, update: isLoggedIn, delete: isLoggedIn },
	fields: [
		{ name: 'alt', type: 'text', admin: { description: 'Default alt text, inherited wherever this image is used' } },
		{ name: 'caption', type: 'text' },
		{ name: 'credit', type: 'text' },
		{ name: 'focalPoint', type: 'json', admin: { hidden: true } }
	]
});

export default defineConfig({
	admin: { title: 'Talehoard' },
	media: {
		aspects: [
			{ name: 'square', ratio: '1:1' },
			{ name: 'og', ratio: '1200:630' }
		]
	},
	// podcast() adds episodes, people, audio, the show settings and the
	// Spotify and Apple Podcasts embed providers.
	plugins: [podcast({ media: 'media' })],
	collections: [users, media]
});
