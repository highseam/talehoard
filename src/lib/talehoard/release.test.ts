/**
 * What is kept back until an episode is out, tried against the real CMS with
 * the real settings. Every private field of an episode to come holds the word
 * SECRET, so a leak anywhere shows up as that word.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { CMS } from 'highseam/core/cms.js';
import { MemoryAdapter } from 'highseam/core/adapters/memory.js';
import { podcast } from './preset';
import { forgetLocks, isLocked } from './locks';
import { clock, getEpisode, getPerson, getStory, getTeaser, latestEpisode, listEpisodes, listFeedEpisodes, listPersonEpisodes, listStory, listTeasers, nearbyEpisodes, type Stores } from './load';
import { readSitePreview, signSitePreview } from './sitePreview';
import { signJWT } from 'highseam/core/crypto.js';

const DAY = 86_400_000;
const on = (days: number) => new Date(Date.now() + days * DAY).toISOString();
const anyone = { overrideAccess: true };
const nobody = { user: null };

let cms: CMS;
let st: Stores;
const ids: Record<string, string> = {};

/** Put a row straight in: uploads need a real file, and only the record matters here. */
const put = async (collection: string, data: Record<string, unknown>) => String((await (cms as unknown as { db: { create(c: string, d: unknown): Promise<{ id: string }> } }).db.create(collection, data)).id);
const file = (kind: string, name: string) => put(kind, { url: `/media/${name}`, filename: name, mimeType: kind === 'audio' ? 'audio/mpeg' : 'image/png', filesize: 9, duration: 60, alt: name });

async function episode(slug: string, data: Record<string, unknown>, draft = false) {
	ids[slug] = String((await cms.create(nobody, 'episodes', { title: `Title of ${slug}`, slug, source: 'hosted', ...data }, { ...anyone, draft })).id);
	return ids[slug];
}

beforeEach(async () => {
	forgetLocks();
	const media = { slug: 'media', upload: true, access: { read: () => true }, fields: [{ name: 'alt', type: 'text' as const }] };
	cms = new CMS(
		{ ...podcast({ media: 'media' })({ collections: [media], globals: [] } as never), secret: 'test-secret' } as never,
		new MemoryAdapter() as never
	);
	st = { cms };
	await cms.updateGlobal(nobody, 'show', { title: 'A show', order: 'story', bonusLabel: 'Detours', timeZone: 'Australia/Melbourne' }, anyone);
	for (const name of ['one', 'two', 'next', 'raid', 'draft']) ids[`${name}.mp3`] = await file('audio', `${name}.mp3`);
	for (const name of ['shared', 'SECRET-cover', 'SECRET-scene', 'SECRET-note']) ids[name] = await file('media', `${name}.png`);
	ids.hero = String((await cms.create(nobody, 'people', { name: 'Hero', slug: 'hero' }, anyone)).id);
	ids.villain = String((await cms.create(nobody, 'people', { name: 'SECRET villain', slug: 'villain' }, anyone)).id);

	await episode('one', { season: 1, number: 1, publishedAt: on(-9), audio: ids['one.mp3'], cover: ids.shared, guests: [ids.hero] });
	await episode('two', { season: 1, number: 2, publishedAt: on(-2), audio: ids['two.mp3'] });
	await episode('next', {
		season: 2, number: 1, publishedAt: on(5), teaser: true, excerpt: 'Something stirs.', audio: ids['next.mp3'], cover: ids['SECRET-cover'],
		guests: [ids.hero, ids.villain], transcript: '[0:00] SECRET: words', chaptersText: '0:00 SECRET chapter', topics: ['SECRET'],
		chapters: [{ start: '0:05', title: 'SECRET row', image: ids['SECRET-scene'] }, { start: '0:09', title: '', image: ids.shared }],
		notes: [{ type: 'p', html: 'SECRET notes' }, { type: 'upload', relationTo: 'media', value: ids['SECRET-note'] }],
		seoTitle: 'SECRET seo', seoDescription: 'SECRET seo', listenLinks: [{ platform: 'youtube', url: 'https://youtube.com/SECRET' }]
	});
	await episode('hush', { title: 'SECRET title', season: 2, number: 2, publishedAt: on(12), excerpt: 'SECRET' });
	await episode('raid', { episodeType: 'bonus', publishedAt: on(-1), audio: ids['raid.mp3'], after: ids.one });
	await episode('draft', { title: 'SECRET draft', season: 2, number: 3, publishedAt: on(-1), teaser: true, audio: ids['draft.mp3'] }, true);
});

describe('before an episode is out', () => {
	it('says its title, words and date, and nothing else, anywhere', async () => {
		const seen = [
			await getTeaser(st, 'next'), await listTeasers(st), await getStory(st), await getStory(st, '2'), await getStory(st, 'bonus'), await listStory(st),
			await listEpisodes(st), await listFeedEpisodes(st), await nearbyEpisodes(st, 'two'), await latestEpisode(st), await listPersonEpisodes(st, ids.hero)
		];
		expect(JSON.stringify(seen)).not.toContain('SECRET');
		expect(Object.keys((await getTeaser(st, 'next'))!).sort()).toEqual(['episodeType', 'excerpt', 'inDays', 'number', 'publishedAt', 'season', 'slug', 'title']);
	});
	it('has no page, no place in the feed and nothing to play', async () => {
		expect(await getEpisode(st, 'next')).toBeNull();
		expect((await listFeedEpisodes(st)).map((e) => e.slug)).toEqual(['raid', 'two', 'one']);
		expect(await nearbyEpisodes(st, 'next')).toEqual([]);
	});
	it('is not mentioned at all unless it is to be announced, and a draft never is', async () => {
		expect((await listTeasers(st)).map((t) => t.slug)).toEqual(['next']);
		expect(await getTeaser(st, 'hush')).toBeNull();
		expect(await getTeaser(st, 'draft')).toBeNull();
		expect(await getTeaser(st, 'one')).toBeNull();
	});
	it('locks its audio and pictures, and only those', async () => {
		const locked = async (key: string) => isLocked(cms, 'Australia/Melbourne', key);
		for (const key of ['next.mp3', 'SECRET-cover.png', 'SECRET-scene.png', 'SECRET-note.png', 'draft.mp3']) expect([key, await locked(key)]).toEqual([key, true]);
		// A picture an earlier episode uses as well stays up.
		for (const key of ['one.mp3', 'raid.mp3', 'shared.png', 'never-heard-of.png']) expect([key, await locked(key)]).toEqual([key, false]);
	});
	it('opens its files at the moment it comes out, not when the list is next read', async () => {
		expect(await isLocked(cms, 'UTC', 'next.mp3', Date.now())).toBe(true);
		expect(await isLocked(cms, 'UTC', 'next.mp3', Date.now() + 5 * DAY + 1000)).toBe(false);
	});
	it('keeps back a person nobody has met yet', async () => {
		expect((await getPerson(st, 'hero'))?.name).toBe('Hero');
		expect(await getPerson(st, 'villain')).toBeNull();
	});
});

describe('a story\u2019s pages', () => {
	it('open on the season it is up to, with both ways in and what is coming', async () => {
		const story = (await getStory(st))!;
		expect(story.current?.label).toBe('Season 1');
		expect(story.tabs.map((t) => t.label)).toEqual(['Season 1', 'Season 2', 'Detours']);
		expect([story.first?.episode.slug, story.latest?.episode.slug, story.next?.slug]).toEqual(['one', 'raid', 'next']);
		expect(story.items.map((i) => (i.kind === 'episode' ? i.episode.slug : i.kind === 'teaser' ? `(${i.teaser.slug})` : `> ${i.slug}`))).toEqual(['one', '> raid', 'two']);
		expect(story.first?.playable?.audioUrl).toBe('/audio/one.mp3');
	});
	it('say where a bonus episode fits, and do not exist for a season that does not', async () => {
		const bonus = (await getStory(st, 'bonus'))!;
		expect(bonus.items[0]).toMatchObject({ kind: 'episode', episode: { after: { season: 1, number: 1, slug: 'one' } } });
		expect(await getStory(st, '3')).toBeNull();
		expect(await getStory(st, 'nonsense')).toBeNull();
	});
	it('play on through the story, past the bonus episodes', async () => {
		expect((await nearbyEpisodes(st, 'one')).map((e) => e.slug)).toEqual(['one', 'two']);
		expect((await nearbyEpisodes(st, 'raid')).map((e) => e.slug)).toEqual(['one', 'raid', 'two']);
	});
});

describe('a preview', () => {
	it('of a day is the site as it will be then, with what is still to come still locked', async () => {
		const then: Stores = { cms, preview: { at: Date.now() + 6 * DAY } };
		expect((await getEpisode(then, 'next'))?.transcript[0].text).toBe('words');
		expect((await getStory(then))?.current?.label).toBe('Season 2');
		expect(await getEpisode(then, 'hush')).toBeNull();
		expect(await getEpisode(then, 'draft')).toBeNull();
		expect((await getPerson(then, 'villain'))?.name).toBe('SECRET villain');
	});
	it('of everything takes in drafts, with their latest writing', async () => {
		const all: Stores = { cms, preview: { at: null } };
		expect(clock(all)).toBe(Infinity);
		await cms.update(nobody, 'episodes', ids.draft, { title: 'Draft, second go' }, { ...anyone, draft: true });
		expect((await getEpisode(all, 'draft'))?.title).toBe('Draft, second go');
		expect((await getStory(all, '2'))?.items.map((i) => (i.kind === 'episode' ? i.episode.title : i.kind))).toEqual(['Title of next', 'SECRET title', 'Draft, second go']);
		expect(await listTeasers(all)).toEqual([]);
	});
	it('needs a pass made here, for this, and in date', async () => {
		const pass = await signSitePreview('k', { at: null }, 60);
		expect(await readSitePreview('k', pass)).toMatchObject({ at: null });
		expect(await readSitePreview('other', pass)).toBeNull();
		expect(await readSitePreview('k', await signSitePreview('k', { at: 5 }, -1))).toBeNull();
		expect(await readSitePreview('k', await signJWT({ sub: 'x', col: 'users' }, 'k', 60))).toBeNull();
		expect(await readSitePreview('k', `${pass}x`)).toBeNull();
		expect(await readSitePreview('k', 'rubbish')).toBeNull();
		expect(await readSitePreview(undefined, pass)).toBeNull();
		// And it is no use as a sign-in.
		expect(await cms.authenticate(await signSitePreview('test-secret', { at: null }, 60))).toBeNull();
	});
});
