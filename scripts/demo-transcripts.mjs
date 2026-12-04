#!/usr/bin/env node
/**
 * Rebuild the demo show's transcripts and chapters from a podcast-gen render.
 *
 * The demo episodes are made by podcast-gen, which keeps, beside each
 * rendered part, the time at which every line of the script is spoken. This
 * reads those, the offsets at which the parts were joined into an episode,
 * and the script itself, and writes:
 *
 *   demo/<show>/<transcript file>   one "[m:ss] Speaker: line" per line
 *   demo/<show>/show.json           each episode's chapters, one per part
 *
 * So the times are the render's own, not estimates. Run it again after a
 * re-render, then re-seed:
 *
 *   pnpm demo:transcripts --gen ~/code/podcast-gen --scripts <folder of scripts>
 *
 * Each episode in show.json names what to read, under "render":
 *   parts    the joined episode's parts file, under <gen>/out
 *   spans    the folder of part-N.wav.spans.json files, under <gen>/out
 *   script   the script, under <scripts>: "## Part N: Title" headings and
 *            "**Name:** line" turns. The words come from here, because the
 *            copy podcast-gen renders from has words respelled for the voices.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

function option(name, fallback) {
	const index = process.argv.indexOf(`--${name}`);
	return index !== -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}
const expand = (path) => resolve(path.startsWith('~') ? join(homedir(), path.slice(1)) : path);

const demoDir = expand(option('demo', 'demo/nowhere-else-to-be'));
const genDir = expand(option('gen', '~/code/podcast-gen'));
const scriptsDir = expand(option('scripts', join(genDir, 'episodes')));

/** Seconds as the transcript and chapter fields write them: 9:12, 1:02:03. */
function clock(seconds) {
	const whole = Math.max(0, Math.floor(seconds));
	const h = Math.floor(whole / 3600);
	const m = Math.floor((whole % 3600) / 60);
	const s = String(whole % 60).padStart(2, '0');
	return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** A script as parts, each a title and its turns. */
function readScript(markdown) {
	const parts = [];
	for (const line of markdown.split('\n')) {
		const heading = /^##\s+(?:Part\s+\d+:\s*)?(.+?)\s*$/.exec(line);
		if (heading) {
			parts.push({ title: heading[1], turns: [] });
			continue;
		}
		const turn = /^\*\*([^:*]+):\*\*\s*(.+?)\s*$/.exec(line);
		if (turn && parts.length) parts[parts.length - 1].turns.push({ speaker: turn[1].trim(), text: turn[2].replace(/\s+/g, ' ') });
	}
	return parts;
}

async function build(episode) {
	const { parts: partsFile, spans: spansDir, script: scriptFile } = episode.render;
	const offsets = JSON.parse(await readFile(join(genDir, 'out', partsFile), 'utf-8'));
	const script = readScript(await readFile(join(scriptsDir, scriptFile), 'utf-8'));
	if (script.length !== offsets.length) {
		throw new Error(`${episode.title}: the script has ${script.length} parts and the render has ${offsets.length}.`);
	}

	const lines = [];
	const chapters = [];
	let guessed = 0;
	for (const [index, part] of script.entries()) {
		const offset = offsets[index].start;
		const spans = JSON.parse(await readFile(join(genDir, 'out', spansDir, `part-${index + 1}.wav.spans.json`), 'utf-8')).turns;
		if (spans.length !== part.turns.length) {
			throw new Error(`${episode.title}, part ${index + 1}: the script has ${part.turns.length} lines and the render has ${spans.length}.`);
		}
		let previousEnd = 0;
		for (const [n, turn] of part.turns.entries()) {
			const span = spans[n].span;
			if (spans[n].speaker.toLowerCase() !== turn.speaker.toLowerCase()) {
				throw new Error(`${episode.title}, part ${index + 1}, line ${n + 1}: the script says ${turn.speaker}, the render ${spans[n].speaker}.`);
			}
			// A line the aligner could not place starts where the one before it ended.
			if (!span) guessed++;
			const start = offset + (span ? span[0] : previousEnd);
			if (span) previousEnd = span[1];
			if (n === 0) chapters.push({ start: clock(start), title: part.title });
			lines.push(`[${clock(start)}] ${turn.speaker}: ${turn.text}`);
		}
	}
	await writeFile(join(demoDir, episode.transcript), `${lines.join('\n')}\n`);
	episode.chapters = chapters;
	const last = offsets[offsets.length - 1];
	console.log(
		`${episode.title}: ${lines.length} lines, ${chapters.length} chapters, ${clock(last.start + last.seconds)} long` +
			(guessed ? `, ${guessed} line(s) placed by the line before` : '')
	);
}

const showFile = join(demoDir, 'show.json');
const demo = JSON.parse(await readFile(showFile, 'utf-8'));
for (const episode of demo.episodes) {
	if (episode.render) await build(episode);
}
await writeFile(showFile, `${JSON.stringify(demo, null, '\t')}\n`);
