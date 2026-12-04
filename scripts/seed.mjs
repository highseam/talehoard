#!/usr/bin/env node
/**
 * Seed a running Talehoard site with the demo show, through its own REST API.
 * Going over HTTP means uploads take the same path a person's would, and it
 * works against local dev and a deployed site alike.
 *
 *   pnpm dev                                   # in one terminal
 *   pnpm seed --audio ~/code/podcast-gen/out   # in another
 *
 * Options:
 *   --url <origin>       Site to seed. Default: the dev server on port 5173,
 *                        tried as localhost, 127.0.0.1 and [::1]
 *   --demo <dir>         Demo folder. Default demo/nowhere-else-to-be
 *   --audio <dir>        Folder holding the audio files named in show.json.
 *                        Default <demo>/audio
 *   --email, --password  Admin login. Created as the first user on a fresh
 *                        site. Default admin@example.com / talehoard-demo
 */
import { openAsBlob } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';

function option(name, fallback) {
	const index = process.argv.indexOf(`--${name}`);
	return index !== -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const expand = (path) => resolve(path.startsWith('~') ? join(homedir(), path.slice(1)) : path);
// Vite binds the dev server to "localhost", which on macOS can mean IPv6 only
// ([::1]), so 127.0.0.1 alone is not a safe default. Try each spelling.
const DEFAULT_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://[::1]:5173'];
const explicitUrl = option('url', null);
let origin = (explicitUrl ?? DEFAULT_ORIGINS[0]).replace(/\/$/, '');
const demoDir = expand(option('demo', 'demo/nowhere-else-to-be'));
const audioDir = expand(option('audio', join(demoDir, 'audio')));
const email = option('email', 'admin@example.com');
const password = option('password', 'talehoard-demo');

const MIME = { '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.png': 'image/png', '.jpg': 'image/jpeg' };
const mimeOf = (file) => MIME[file.slice(file.lastIndexOf('.')).toLowerCase()] ?? 'application/octet-stream';

let cookie = '';

async function api(path, init = {}) {
	const response = await fetch(`${origin}${path}`, {
		...init,
		redirect: 'manual',
		headers: { origin, ...(cookie ? { cookie } : {}), ...init.headers }
	});
	return response;
}

async function json(path, body, method = 'POST') {
	const response = await api(path, {
		method,
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(body)
	});
	const data = await response.json().catch(() => ({}));
	if (!response.ok) throw new Error(`${method} ${path} → ${response.status} ${JSON.stringify(data)}`);
	return data;
}

async function upload(collection, file, fields = {}) {
	const form = new FormData();
	const blob = await openAsBlob(file, { type: mimeOf(file) });
	form.set('file', blob, basename(file));
	for (const [key, value] of Object.entries(fields)) form.set(key, value);
	const response = await api(`/api/${collection}`, { method: 'POST', body: form });
	const data = await response.json().catch(() => ({}));
	if (!response.ok) throw new Error(`upload ${basename(file)} → ${response.status} ${JSON.stringify(data)}`);
	return data.doc;
}

async function signIn() {
	// On a fresh site this creates the first user, who becomes the admin.
	// On a site that already has users it redirects and changes nothing.
	await api('/admin/create-first-user', {
		method: 'POST',
		headers: { 'content-type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({ email, password, name: 'Admin' })
	});
	const { token } = await json('/api/users/login', { email, password });
	cookie = `hs_token=${token}`;
}

/**
 * Find the running site and make sure it is a Talehoard site before anything
 * is written to it: another project's dev server may be on the same port.
 */
async function findSite() {
	const candidates = explicitUrl ? [origin] : DEFAULT_ORIGINS;
	const failures = [];
	for (const candidate of candidates) {
		let response;
		try {
			response = await fetch(`${candidate}/feed.xml`, { redirect: 'manual', signal: AbortSignal.timeout(8000) });
		} catch (err) {
			failures.push(`  ${candidate}: no answer (${err.cause?.code ?? err.name})`);
			continue;
		}
		const body = await response.text().catch(() => '');
		if (response.ok && body.includes('<generator>Talehoard</generator>')) return candidate;
		failures.push(`  ${candidate}: answered ${response.status}, but it is not a Talehoard site`);
	}
	console.error(
		[
			'Could not find a running Talehoard site:',
			...failures,
			'',
			'Start it with `pnpm dev` in another terminal and leave it running.',
			'If it is on a different port (Vite prints the address), pass it:',
			'  pnpm seed --url http://localhost:5174 --audio <folder>'
		].join('\n')
	);
	process.exit(1);
}

async function main() {
	const demo = JSON.parse(await readFile(join(demoDir, 'show.json'), 'utf-8'));

	const missing = demo.episodes.map((e) => join(audioDir, e.audio)).filter((file) => !existsSync(file));
	if (missing.length) {
		console.error(`Audio not found:\n  ${missing.join('\n  ')}\nPass --audio <folder> with the files named in show.json.`);
		process.exit(1);
	}

	origin = await findSite();
	await signIn();
	console.log(`Signed in to ${origin} as ${email}`);

	const existing = await (await api('/api/episodes?limit=1')).json();
	if (existing.totalDocs > 0) {
		console.log(`This site already has ${existing.totalDocs} episode(s). Nothing seeded.`);
		return;
	}

	const { artwork, artworkAlt, ...show } = demo.show;
	const artworkDoc = await upload('media', join(demoDir, artwork), { alt: artworkAlt ?? show.title });
	await json('/api/globals/show', { ...show, artwork: artworkDoc.id });
	console.log(`Show settings saved: ${show.title}`);

	const people = {};
	for (const { key, photo, photoAlt, ...person } of demo.people) {
		const photoDoc = photo ? await upload('media', join(demoDir, photo), { alt: photoAlt ?? person.name }) : null;
		people[key] = (await json('/api/people', { ...person, ...(photoDoc ? { photo: photoDoc.id } : {}) })).doc.id;
		console.log(`Person: ${person.name}`);
	}
	const hosts = Object.values(people);
	// The regular hosts are introduced on the home page.
	await json('/api/globals/show', { hosts });

	for (const episode of demo.episodes) {
		const audioDoc = await upload('audio', join(audioDir, episode.audio));
		const transcript = episode.transcript ? await readFile(join(demoDir, episode.transcript), 'utf-8') : '';
		await json('/api/episodes', {
			title: episode.title,
			slug: episode.slug,
			number: episode.number,
			publishedAt: episode.publishedAt,
			excerpt: episode.excerpt,
			source: 'hosted',
			episodeType: 'full',
			audio: audioDoc.id,
			hosts,
			topics: episode.topics ?? [],
			chapters: episode.chapters ?? [],
			transcript,
			notes: [
				{ type: 'p', html: episode.excerpt },
				...(demo.episodeNote ? [{ type: 'p', html: demo.episodeNote }] : [])
			]
		});
		console.log(`Episode ${episode.number}: ${episode.title}`);
	}

	console.log(`\nDone. Site: ${origin}/   Admin: ${origin}/admin   Feed: ${origin}/feed.xml`);
}

main().catch((err) => {
	console.error(err.cause?.code ? `${err.message} (${err.cause.code})` : (err.message ?? err));
	process.exit(1);
});
