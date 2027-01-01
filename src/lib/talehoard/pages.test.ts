import { describe, expect, it } from 'vitest';
import type { CMS } from 'highseam/core/cms.js';
import type { RichTextNode } from 'highseam/core/richtext.js';
import type { Doc } from 'highseam/core/types.js';
import { buttonHref, getMenu, menuFrom, pageRefs, sections, starterPage, toPage } from './pages';
import { podcast } from './preset';

const nodes = (...list: unknown[]) => list as RichTextNode[];
const block = (blockType: string, fields: Record<string, unknown> = {}) => ({ type: 'block', blockType, fields });

describe('sections', () => {
	it('keeps writing together and breaks it where something is placed', () => {
		const parts = sections(nodes({ type: 'p', html: 'a' }, { type: 'h2', html: 'b' }, block('episode'), { type: 'p', html: 'c' }));
		expect(parts.map((p) => p.kind)).toEqual(['prose', 'episode', 'prose']);
		expect(parts[0]).toMatchObject({ nodes: [{ html: 'a' }, { html: 'b' }] });
	});

	it('leaves out what is unfinished, unknown or unsafe', () => {
		expect(
			sections(
				nodes(
					{ type: 'upload', relationTo: 'media', value: '' },
					{ type: 'gallery', relationTo: 'media', items: [] },
					{ type: 'embed', url: '' },
					block('button', { label: 'Go', url: 'javascript:alert(1)' }),
					block('button', { label: '', url: '/about' }),
					block('something-else')
				)
			)
		).toEqual([]);
	});

	it('reads what a block falls back to', () => {
		expect(sections(nodes(block('episode', { otherwise: 'first' }), block('people', { people: ['p2', 'p1'], bios: false })))).toEqual([
			{ kind: 'episode', id: null, otherwise: 'first' },
			{ kind: 'people', ids: ['p2', 'p1'], otherwise: 'hosts', bios: false }
		]);
	});
});

describe('buttonHref', () => {
	it('takes web, email and on-site addresses and nothing else', () => {
		for (const ok of ['https://example.com/x', 'mailto:hello@example.com', '/about', '#cast']) expect(buttonHref(ok)).toBe(ok);
		for (const bad of ['javascript:alert(1)', '//evil.example', '/\\\\evil.example', 'example.com', '', null]) expect(buttonHref(bad)).toBeNull();
	});
});

describe('the menu', () => {
	it('goes by number, then by name, and uses the short name', () => {
		const docs = [
			{ id: '1', slug: 'contact', title: 'Contact', inMenu: true },
			{ id: '2', slug: 'about', title: 'About this whole enterprise', menuLabel: 'About', inMenu: true },
			{ id: '3', slug: 'cast', title: 'The cast', inMenu: true, menuOrder: 1 },
			{ id: '4', slug: 'privacy', title: 'Privacy', inMenu: false }
		] as unknown as Doc[];
		expect(menuFrom(docs)).toEqual([
			{ label: 'The cast', href: '/cast' },
			{ label: 'About', href: '/about' },
			{ label: 'Contact', href: '/contact' }
		]);
	});

	it('is empty, not an error, when it cannot be read', async () => {
		const cms = { find: () => Promise.reject(new Error('no such table')) } as unknown as CMS;
		expect(await getMenu({ cms })).toEqual([]);
	});
});

describe('pageRefs', () => {
	it('asks only for what the page uses, and leaves out an episode that is not out yet', async () => {
		const asked: string[] = [];
		const cms = {
			findGlobal: async () => ({ title: 'Show', hosts: [] }),
			find: async (_: unknown, slug: string) => {
				asked.push(slug);
				return {
					docs: [
						{ id: 'e1', slug: 'one', title: 'One', publishedAt: '2026-01-01T00:00:00.000Z' },
						{ id: 'e2', slug: 'two', title: 'Two', publishedAt: '2999-01-01T00:00:00.000Z' }
					]
				};
			}
		} as unknown as CMS;
		const refs = await pageRefs({ cms }, nodes({ type: 'p', html: 'x' }, block('episode', { episode: 'e1' }), block('episode', { episode: 'e2' })));
		expect(asked).toEqual(['episodes']);
		expect(Object.keys(refs.episodes)).toEqual(['e1']);
	});
});

describe('starters', () => {
	it('writes About from what the show says about itself, safely', () => {
		const page = starterPage('about', { title: 'S', description: 'One & <two>.\n\nThree.', hosts: [] });
		expect(page?.body).toEqual([
			{ type: 'p', html: 'One &amp; &lt;two&gt;.' },
			{ type: 'p', html: 'Three.' },
			{ type: 'block', blockType: 'episode', fields: { otherwise: 'latest' } }
		]);
		expect(starterPage('nonsense', { title: 'S', description: '', hosts: [] })).toBeNull();
	});
});

describe('the page form', () => {
	const pages = podcast()({ collections: [] }).collections.find((c) => c.slug === 'pages')!;
	const slug = pages.fields.find((f) => 'name' in f && f.name === 'slug') as unknown as { validate: (v: unknown) => true | string };

	it('refuses an address the site uses itself', () => {
		expect(slug.validate('about')).toBe(true);
		expect(slug.validate('people')).toBe(true);
		expect(slug.validate('admin')).toMatch(/uses \/admin itself/);
		expect(slug.validate('Not OK')).toMatch(/lowercase/);
	});

	it('maps a saved page', () => {
		expect(toPage({ id: 'x', title: "It's us", slug: 'us', body: 'nope' } as unknown as Doc)).toMatchObject({ title: 'It\u2019s us', slug: 'us', body: [], image: null });
	});
});
