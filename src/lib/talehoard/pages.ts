/**
 * Pages: everything on a show's site that is not an episode or a person. About,
 * the cast, how to get in touch. They are optional: a show with none has the
 * same site it would have without this file.
 *
 * A page's body is rich text with a few blocks of Talehoard's own in it. Those
 * hold ids; `pageRefs` fetches what they point at, reading as a visitor, so a
 * draft episode placed on a page stays out of sight until it is published.
 */
import { focalObjectPosition, normalizeFocalPoint } from 'highseam/core/media.js';
import type { RichTextNode } from 'highseam/core/richtext.js';
import type { Doc } from 'highseam/core/types.js';
import { episodesById, firstEpisode, getShow, listEpisodes, toPerson, toPlayerEpisode, type Stores } from './load';
import { smartQuotes } from './typeset';
import type { EmbedView, EpisodeView, PageRefs, PageView, PersonView, ShowView } from './types';

const anon = { user: null };

/** Addresses the site uses itself. A page there would never be reached. */
const RESERVED = new Set(['admin', 'api', 'audio', 'embed', 'episodes', 'media', 'preview']);

export function isReservedSlug(slug: string): boolean {
	return RESERVED.has(slug);
}

/** An address a button may go to: a full one, an email or phone link, or a place on this site. */
export function buttonHref(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const raw = value.trim();
	if (/^https?:\/\/\S+$/i.test(raw) || /^(mailto|tel):\S+$/i.test(raw)) return raw;
	return /^(\/(?![/\\])|#)\S*$/.test(raw) ? raw : null;
}

const raw = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null);
const shown = (value: unknown): string | null => {
	const found = raw(value);
	return found === null ? null : smartQuotes(found);
};

export function toPage(doc: Doc): PageView {
	const image = doc.image && typeof doc.image === 'object' ? (doc.image as Doc) : null;
	return {
		id: String(doc.id),
		slug: raw(doc.slug) ?? String(doc.id),
		title: shown(doc.title) ?? 'Untitled',
		intro: shown(doc.intro),
		image: image ? toImage(image) : null,
		body: Array.isArray(doc.body) ? (doc.body as RichTextNode[]) : [],
		seoTitle: raw(doc.seoTitle),
		seoDescription: raw(doc.seoDescription)
	};
}

function toImage(doc: Doc): PageRefs['images'][string] | null {
	const url = raw(doc.url);
	if (!url || !String(doc.mimeType ?? 'image/').startsWith('image/')) return null;
	return {
		url,
		alt: raw(doc.alt) ?? '',
		caption: shown(doc.caption),
		credit: shown(doc.credit),
		position: focalObjectPosition(normalizeFocalPoint(doc.focalPoint))
	};
}

/** A page's body as the site draws it: runs of writing, and the things placed between them. */
export type Section =
	| { kind: 'prose'; nodes: RichTextNode[] }
	| { kind: 'image'; id: string; aspect: string | null }
	| { kind: 'gallery'; items: { id: string; alt: string | null; caption: string | null }[] }
	| { kind: 'embed'; embed: EmbedView | null; url: string | null }
	| { kind: 'episode'; id: string | null; otherwise: 'latest' | 'first' }
	| { kind: 'people'; ids: string[]; otherwise: 'hosts' | 'everyone'; bios: boolean }
	| { kind: 'button'; label: string; href: string };

const idOf = (value: unknown): string | null =>
	typeof value === 'string' ? value || null : value && typeof value === 'object' && 'id' in value ? String((value as Doc).id) : null;

export function sections(body: RichTextNode[]): Section[] {
	const out: Section[] = [];
	for (const node of body as (RichTextNode & Record<string, unknown>)[]) {
		const section = placed(node);
		if (section === null) continue;
		const last = out[out.length - 1];
		if (section.kind === 'prose' && last?.kind === 'prose') last.nodes.push(...section.nodes);
		else out.push(section);
	}
	return out;
}

/** One node as a section. Null for something unfinished or unknown: it is left out, not shown broken. */
function placed(node: RichTextNode & Record<string, unknown>): Section | null {
	const fields = (node.fields && typeof node.fields === 'object' ? node.fields : {}) as Record<string, unknown>;
	switch (node.type as string) {
		case 'upload': {
			const id = idOf(node.value);
			return id ? { kind: 'image', id, aspect: raw(fields.aspect) } : null;
		}
		case 'gallery': {
			const items = (Array.isArray(node.items) ? (node.items as unknown[]) : [])
				.map((item) => ({ id: idOf(item) ?? '', alt: raw((item as Doc)?.alt), caption: shown((item as Doc)?.caption) }))
				.filter((item) => item.id);
			return items.length ? { kind: 'gallery', items } : null;
		}
		case 'embed': {
			const provider = raw(node.provider);
			const embedId = raw(node.embedId);
			const url = raw(node.url);
			if (!url) return null;
			return {
				kind: 'embed',
				embed: provider && embedId ? { provider, embedId, title: raw(node.title), thumbUrl: raw(node.thumbUrl) } : null,
				url: /^https?:\/\//i.test(url) ? url : null
			};
		}
		case 'relationship':
			return null;
		case 'block':
			if (node.blockType === 'episode')
				return { kind: 'episode', id: idOf(fields.episode), otherwise: fields.otherwise === 'first' ? 'first' : 'latest' };
			if (node.blockType === 'people')
				return {
					kind: 'people',
					ids: (Array.isArray(fields.people) ? fields.people : []).map(idOf).filter((id): id is string => id !== null),
					otherwise: fields.otherwise === 'everyone' ? 'everyone' : 'hosts',
					bios: fields.bios !== false
				};
			if (node.blockType === 'button') {
				const href = buttonHref(fields.url);
				const label = shown(fields.label);
				return href && label ? { kind: 'button', label, href } : null;
			}
			return null;
		default:
			return { kind: 'prose', nodes: [node] };
	}
}

/** D1 takes 100 values in one query; a few are spent on the query's own conditions. */
const IDS_MAX = 80;

async function byId(st: Stores, collection: string, ids: string[]): Promise<Doc[]> {
	const wanted = [...new Set(ids)];
	const docs: Doc[] = [];
	for (let at = 0; at < wanted.length; at += IDS_MAX) {
		const some = wanted.slice(at, at + IDS_MAX);
		const found = await st.cms.find(anon, collection, { where: { id: { in: some } }, limit: some.length }, { depth: 1 });
		docs.push(...found.docs);
	}
	return docs;
}

/** What a page's pictures and blocks point at. Nothing is asked for that the page does not use. */
export async function pageRefs(st: Stores, body: RichTextNode[]): Promise<PageRefs> {
	const parts = sections(body);
	const show = await getShow(st);
	const images = parts.flatMap((p) => (p.kind === 'image' ? [p.id] : p.kind === 'gallery' ? p.items.map((item) => item.id) : []));
	const people = parts.flatMap((p) => (p.kind === 'people' ? p.ids : []));
	const episodes = parts.flatMap((p) => (p.kind === 'episode' && p.id ? [p.id] : []));
	const falls = (kind: 'episode' | 'people', otherwise: string) =>
		parts.some((p) => p.kind === kind && p.otherwise === otherwise && (p.kind === 'episode' ? !p.id : !p.ids.length));

	const [imageDocs, personDocs, chosen, latest, first, everyone] = await Promise.all([
		byId(st, 'media', images),
		byId(st, 'people', people),
		episodesById(st, episodes),
		falls('episode', 'latest') ? listEpisodes(st, { limit: 10 }).then((list) => list.episodes[0] ?? null) : null,
		falls('episode', 'first') ? firstEpisode(st) : null,
		falls('people', 'everyone') ? st.cms.find(anon, 'people', { sort: 'name', limit: 100 }, { depth: 1 }).then((r) => r.docs) : []
	]);
	const playable = (episode: EpisodeView) => ({ episode, playable: toPlayerEpisode(episode, show) });
	const views = (docs: Doc[]) => docs.map(toPerson).filter((p): p is PersonView => p !== null);
	return {
		images: Object.fromEntries(imageDocs.map((doc) => [String(doc.id), toImage(doc)]).filter((entry) => entry[1])),
		people: Object.fromEntries(views(personDocs).map((person) => [person.id, person])),
		episodes: Object.fromEntries(chosen.map((episode) => [episode.id, playable(episode)])),
		latest: latest ? playable(latest) : null,
		first: first ? playable(first) : null,
		everyone: views(everyone)
	};
}

/** A published page by its address. */
export async function getPage(st: Stores, slug: string): Promise<PageView | null> {
	const found = await st.cms.find(anon, 'pages', { where: { slug: { equals: slug } }, limit: 1 }, { depth: 1 });
	return found.docs[0] ? toPage(found.docs[0]) : null;
}

/** The latest draft of a page. Skips access rules: only for a request whose preview token has been checked. */
export async function previewPage(st: Stores, id: string): Promise<{ doc: Doc; page: PageView } | null> {
	const doc = await st.cms.findByID(anon, 'pages', id, { draft: true, overrideAccess: true, depth: 1 }).catch(() => null);
	return doc ? { doc, page: toPage(doc) } : null;
}

export interface MenuItem {
	label: string;
	href: string;
}

/** The published pages that ask to be in the menu: by their number, then those without one, by name. */
export function menuFrom(docs: Doc[]): MenuItem[] {
	const place = (value: unknown) => (value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? Infinity : Number(value));
	return docs
		.filter((doc) => doc.inMenu === true && raw(doc.slug))
		.map((doc) => ({ label: shown(doc.menuLabel) ?? shown(doc.title) ?? 'Untitled', href: `/${doc.slug}`, at: place(doc.menuOrder) }))
		.sort((a, b) => (a.at === b.at ? a.label.localeCompare(b.label) : a.at - b.at))
		.map(({ label, href }) => ({ label, href }));
}

export async function getMenu(st: Stores): Promise<MenuItem[]> {
	try {
		const found = await st.cms.find(anon, 'pages', { where: { inMenu: { equals: true } }, limit: 50 }, { depth: 0 });
		return menuFrom(found.docs);
	} catch (err) {
		// The menu is on every page. Without it the site still works.
		console.warn('[talehoard] could not read the menu', err);
		return [];
	}
}

const escape = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Pages nobody should have to write from nothing. Each opens in the form filled in, and is saved only if wanted. */
export const STARTERS = [
	{ value: 'about', label: 'About the show' },
	{ value: 'people', label: 'The people on it' }
] as const;

export function starterPage(kind: string | null, show: Pick<ShowView, 'title' | 'description' | 'hosts'>): Record<string, unknown> | null {
	if (kind === 'about') {
		const paragraphs = show.description.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
		return {
			title: 'About',
			body: [
				...(paragraphs.length ? paragraphs : ['']).map((p) => ({ type: 'p', html: escape(p).replace(/\n/g, '<br>') })),
				{ type: 'block', blockType: 'episode', fields: { otherwise: 'latest' } },
				...(show.hosts.length
					? [
							{ type: 'h2', html: show.hosts.length === 1 ? 'Your host' : 'Your hosts' },
							{ type: 'block', blockType: 'people', fields: { otherwise: 'hosts', bios: true } }
						]
					: [])
			]
		};
	}
	if (kind === 'people')
		return { title: 'People', body: [{ type: 'block', blockType: 'people', fields: { otherwise: 'everyone', bios: true } }] };
	return null;
}
