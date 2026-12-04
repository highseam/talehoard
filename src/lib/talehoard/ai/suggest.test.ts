import { describe, expect, it } from 'vitest';
import type { TranscriptSegment } from '../transcript';
import { buildMessages, parseSuggestions } from './suggest';

const lines: TranscriptSegment[] = [0, 65, 130, 260, 400, 545, 700].map((start, index) => ({
	start,
	speaker: index % 2 ? 'Alex' : 'Maya',
	text: `Paragraph ${index + 1} of the conversation, with enough words to count.`
}));
const context = { showTitle: 'Nowhere Else to Be', people: ['Maya', 'Alex'], duration: 760 };

const reply = (value: unknown) => JSON.stringify(value);
const good = {
	titles: ['The Belt and the Gap', 'Why Everyone Stops Here', 'A Third Option'],
	description: 'Maya and Alex work out why the gap exists and what it costs.',
	chapters: [
		{ start: '0:00', title: 'Where it starts' },
		{ start: '2:10', title: 'The gap' },
		{ start: '6:40', title: 'What it costs' }
	]
};

describe('buildMessages', () => {
	it('gives the model the transcript with its times, and the names to spell', () => {
		const { messages, cut } = buildMessages(lines, context);
		expect(cut).toBe(false);
		expect(messages).toHaveLength(2);
		expect(messages[0].content).toContain('Use only what is said in the transcript');
		expect(messages[1].content).toContain('[1:05] Alex: Paragraph 2');
		expect(messages[1].content).toContain('People on this episode (use these spellings): Maya, Alex');
		expect(messages[1].content).toContain('Podcast: Nowhere Else to Be');
	});

	it('asks for no chapters when the transcript has no times', () => {
		const untimed = lines.map((line) => ({ ...line, start: null }));
		expect(buildMessages(untimed, context).messages[0].content).toContain('chapters: an empty array');
	});

	it('cuts a transcript that is too long to send, and says so', () => {
		const long = Array.from({ length: 4000 }, (_, i) => ({ start: i * 10, speaker: null, text: 'word '.repeat(30).trim() }));
		const { messages, cut } = buildMessages(long, context);
		expect(cut).toBe(true);
		expect(messages[1].content.length).toBeLessThan(301_000);
		expect(messages[1].content).toContain('the end was cut for length');
	});
});

describe('parseSuggestions', () => {
	it('reads a clean reply', () => {
		expect(parseSuggestions(reply(good), lines, 760)).toEqual({
			titles: good.titles,
			description: good.description,
			chapters: [
				{ start: 0, title: 'Where it starts' },
				{ start: 130, title: 'The gap' },
				{ start: 400, title: 'What it costs' }
			]
		});
	});

	it('reads JSON wrapped in a code fence or in chatter', () => {
		const fenced = 'Here you go:\n```json\n' + reply(good) + '\n```\nHope that helps!';
		expect(parseSuggestions(fenced, lines, 760)?.titles).toEqual(good.titles);
		const chatty = `Sure. ${reply(good)} Let me know if you want changes.`;
		expect(parseSuggestions(chatty, lines, 760)?.description).toBe(good.description);
	});

	it('returns null for a reply with nothing usable in it', () => {
		expect(parseSuggestions('I cannot help with that.', lines, 760)).toBeNull();
		expect(parseSuggestions('{"titles": [], "description": "", "chapters": []}', lines, 760)).toBeNull();
		expect(parseSuggestions('[1, 2, 3]', lines, 760)).toBeNull();
		expect(parseSuggestions('', lines, 760)).toBeNull();
	});

	it('moves chapter times onto the transcript and drops ones that match nothing', () => {
		const result = parseSuggestions(
			reply({
				...good,
				chapters: [
					{ start: '0:05', title: 'Opening' }, // 5s from the first line
					{ start: '4:25', title: 'Close enough' }, // 5s from 4:20
					{ start: '9:59', title: 'Nowhere near a line' },
					{ start: '45:00', title: 'Past the end' },
					{ start: 'soon', title: 'Not a time' },
					{ start: '11:40', title: '' }
				]
			}),
			lines,
			760
		);
		expect(result?.chapters).toEqual([
			{ start: 0, title: 'Opening' },
			{ start: 260, title: 'Close enough' }
		]);
	});

	it('accepts times as numbers or in brackets, sorts them, and keeps them apart', () => {
		const result = parseSuggestions(
			reply({
				...good,
				chapters: [
					{ start: '[6:40]', title: 'Third' },
					{ start: 0, title: 'First' },
					{ start: 65, title: 'Too soon after the first' },
					{ start: 130, title: 'Second' }
				]
			}),
			lines,
			760
		);
		expect(result?.chapters.map((chapter) => chapter.title)).toEqual(['First', 'Too soon after the first', 'Second', 'Third']);
		const crowded = parseSuggestions(
			reply({ ...good, chapters: [{ start: 0, title: 'A' }, { start: 20, title: 'B' }, { start: 130, title: 'C' }] }),
			[...lines, { start: 20, speaker: null, text: 'An extra line close to the start.' }],
			760
		);
		expect(crowded?.chapters.map((chapter) => chapter.title)).toEqual(['A', 'C']);
	});

	it('gives no chapters rather than one, or when the transcript has no times', () => {
		expect(parseSuggestions(reply({ ...good, chapters: [{ start: '0:00', title: 'Only one' }] }), lines, 760)?.chapters).toEqual([]);
		const untimed = lines.map((line) => ({ ...line, start: null }));
		expect(parseSuggestions(reply(good), untimed, 760)?.chapters).toEqual([]);
	});

	it('tidies titles: quotes off, duplicates out, at most five, cut at a word', () => {
		const result = parseSuggestions(
			reply({
				titles: ['"Quoted Title"', 'quoted title', '  Spaced   out  ', 'x '.repeat(100), 'Four', 'Five', 'Six', 42],
				description: 'd'.repeat(50),
				chapters: []
			}),
			lines,
			760
		);
		expect(result?.titles[0]).toBe('Quoted Title');
		expect(result?.titles[1]).toBe('Spaced out');
		expect(result?.titles).toHaveLength(5);
		expect(result?.titles[2].length).toBeLessThanOrEqual(120);
		expect(result?.titles[2].endsWith('x')).toBe(true);
	});

	it('ignores fields of the wrong type instead of failing', () => {
		const result = parseSuggestions(reply({ titles: 'One title as a string', description: ['a'], chapters: 'none' }), lines, 760);
		expect(result).toBeNull();
		const partial = parseSuggestions(reply({ titles: ['Good'], description: 7, chapters: [null, 3, {}] }), lines, 760);
		expect(partial).toEqual({ titles: ['Good'], description: '', chapters: [] });
	});
});
