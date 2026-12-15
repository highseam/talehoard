import { describe, expect, it } from 'vitest';
import type { Doc } from 'highseam/core/types.js';
import { asState, mark, namesOf, planSync, settle, stateAfterCreate } from './sync';

const fed = (over: Record<string, unknown> = {}) => ({
	title: 'The Campfire Problem',
	notes: [{ type: 'paragraph', text: 'Alex misses the nights.' }],
	excerpt: 'Alex misses the nights.',
	publishedAt: '2026-12-04T23:16:40.000Z',
	audioUrl: 'https://media.host.example/ep2.mp3',
	audioBytes: 25_952_612,
	audioType: 'audio/mpeg',
	audioDuration: 2797,
	coverUrl: 'https://media.host.example/ep2.jpg',
	number: 2,
	season: 1,
	episodeType: 'full',
	explicit: false,
	...over
});
/** The episode as the CMS holds it: the same values, with its own shape for notes and dates. */
const stored = (from: Record<string, unknown>, over: Record<string, unknown> = {}) =>
	({
		id: 'e1',
		...from,
		notes: [{ id: 'n1', type: 'paragraph', text: (from.notes as { text: string }[])[0].text, marks: [] }],
		publishedAt: new Date(String(from.publishedAt)).toISOString().replace('.000Z', 'Z'),
		...over
	}) as unknown as Doc;

describe('mark', () => {
	it('treats empty values alike and dates as moments', () => {
		expect(mark('coverUrl', null)).toBe(mark('coverUrl', ''));
		expect(mark('number', undefined)).toBe(mark('number', null));
		expect(mark('publishedAt', '2026-12-04T23:16:40.000Z')).toBe(mark('publishedAt', '2026-12-04T23:16:40Z'));
		expect(mark('publishedAt', 'Fri, 04 Dec 2026 23:16:40 GMT')).toBe(mark('publishedAt', '2026-12-04T23:16:40Z'));
		expect(mark('title', 'A')).not.toBe(mark('title', 'B'));
		expect(mark('explicit', false)).toBe(mark('explicit', undefined));
	});
});

describe('an episode whose state is remembered', () => {
	const first = fed();
	const doc = stored(first);
	const state = stateAfterCreate(first, doc);

	it('needs nothing while the feed says what it said', () => {
		const plan = planSync(doc, fed(), state);
		expect(plan.changes).toEqual({});
		expect(plan.kept).toEqual([]);
		expect(plan.remember).toBe(false);
	});

	it('takes a change from the feed where the site has not touched the field', () => {
		const next = fed({ title: 'The Campfire Problem (fixed)', audioUrl: 'https://media.host.example/ep2-v2.mp3', audioBytes: 26_000_000 });
		const plan = planSync(doc, next, state);
		expect(plan.changes).toEqual({ title: 'The Campfire Problem (fixed)', audioUrl: 'https://media.host.example/ep2-v2.mp3', audioBytes: 26_000_000 });
		expect(namesOf(Object.keys(plan.changes) as never)).toEqual(['title', 'audio']);

		// Once saved, the same feed asks for nothing more.
		const saved = stored(next);
		const after = settle(plan, saved);
		expect(planSync(saved, next, after).changes).toEqual({});
		expect(planSync(saved, next, after).remember).toBe(false);
	});

	it('keeps a field edited here, and says so once', () => {
		const edited = stored(first, { title: 'Campfires, and why they worked' });
		const next = fed({ title: 'The Campfire Problem!' });
		const plan = planSync(edited, next, state);
		expect(plan.changes).toEqual({});
		expect(plan.kept).toEqual(['title']);
		// The feed's new wording is noted, so the next check has nothing to raise.
		const again = planSync(edited, next, plan.state);
		expect(again.kept).toEqual([]);
		expect(again.remember).toBe(false);
	});

	it('still takes other fields from the feed when one was edited here', () => {
		const edited = stored(first, { title: 'My own title' });
		const plan = planSync(edited, fed({ title: 'Theirs', number: 3 }), state);
		expect(plan.changes).toEqual({ number: 3 });
		expect(plan.kept).toEqual(['title']);
	});

	it('takes changed notes without mistaking the shape the CMS keeps them in for an edit', () => {
		const next = fed({ notes: [{ type: 'paragraph', text: 'Alex misses the nights. Maya does not.' }] });
		expect(Object.keys(planSync(doc, next, state).changes)).toEqual(['notes']);
	});

	it('clears a value the feed has dropped', () => {
		expect(planSync(doc, fed({ coverUrl: null }), state).changes).toEqual({ coverUrl: null });
	});

	it('leaves the audio alone once it has been brought here', () => {
		const moved = stored(first, { audio: 'file-1' });
		const plan = planSync(moved, fed({ audioUrl: 'https://elsewhere.example/new.mp3', audioDuration: 2800, title: 'New title' }), state);
		expect(plan.changes).toEqual({ title: 'New title' });
	});
});

describe('an episode imported before anything was remembered', () => {
	it('changes nothing the first time, and follows the feed afterwards', () => {
		const first = fed();
		const doc = stored(first);
		const plan = planSync(doc, first, null);
		expect(plan.changes).toEqual({});
		expect(plan.remember).toBe(true);
		const next = fed({ title: 'Corrected', notes: [{ type: 'paragraph', text: 'New notes.' }] });
		expect(Object.keys(planSync(doc, next, plan.state).changes).sort()).toEqual(['notes', 'title']);
	});

	it('takes a plain field that differs from the feed as edited here, for good', () => {
		const first = fed();
		const doc = stored(first, { title: 'Reworded on the site' });
		const plan = planSync(doc, first, null);
		expect(plan.changes).toEqual({});
		const later = planSync(doc, fed({ title: 'The host changed it' }), plan.state);
		expect(later.changes).toEqual({});
		expect(later.kept).toEqual(['title']);
	});
});

describe('asState', () => {
	it('reads back what was stored and refuses the rest', () => {
		const state = stateAfterCreate(fed(), stored(fed()));
		expect(asState(JSON.stringify(state))).toEqual(state);
		expect(asState('nonsense')).toBeNull();
		expect(asState(JSON.stringify({ title: { fed: 1 }, bogus: { fed: 'a', wrote: 'b' } }))).toBeNull();
		expect(asState(null)).toBeNull();
	});
});
