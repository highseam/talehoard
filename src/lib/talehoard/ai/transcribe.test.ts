import { describe, expect, it } from 'vitest';
import { formatTranscript, parseTranscript } from '../transcript';
import { carryOver, primer, toLines, written } from './transcribe';

const seg = (start: number, end: number, text: string) => ({ start, end, text });

describe('toLines', () => {
	it('joins short segments into one paragraph and shifts times by the offset', () => {
		const lines = toLines(
			{ text: '', segments: [seg(0.4, 2, ' So here is the thing.'), seg(2.1, 4, ' Nobody planned it. '), seg(4.2, 6, 'It just happened.')] },
			120
		);
		expect(lines).toEqual([{ start: 120.4, speaker: null, text: 'So here is the thing. Nobody planned it. It just happened.' }]);
	});

	it('starts a new paragraph after a pause', () => {
		const lines = toLines({ text: '', segments: [seg(0, 3, 'First thought.'), seg(5, 8, 'Second thought.')] }, 0);
		expect(lines.map((line) => [line.start, line.text])).toEqual([
			[0, 'First thought.'],
			[5, 'Second thought.']
		]);
	});

	it('breaks long stretches at a sentence end', () => {
		const sentence = 'This sentence is here to take up some room in the paragraph.';
		const segments = Array.from({ length: 12 }, (_, i) => seg(i * 3, i * 3 + 3, sentence));
		const lines = toLines({ text: '', segments }, 0);
		expect(lines.length).toBeGreaterThan(1);
		for (const line of lines) {
			expect(line.text.length).toBeLessThan(400);
			expect(line.text.endsWith('.')).toBe(true);
		}
		expect(lines.map((line) => line.text).join(' ')).toBe(segments.map((s) => s.text).join(' '));
	});

	it('breaks run-on speech that never ends a sentence', () => {
		const segments = Array.from({ length: 40 }, (_, i) => seg(i * 2, i * 2 + 2, 'and then another thing happened and'));
		const lines = toLines({ text: '', segments }, 0);
		expect(lines.length).toBeGreaterThan(1);
		expect(Math.max(...lines.map((line) => line.text.length))).toBeLessThan(760);
	});

	it('falls back to one line at the offset when there are no times', () => {
		expect(toLines({ text: '  Just   the text.\n', segments: null }, 61.5)).toEqual([{ start: 61.5, speaker: null, text: 'Just the text.' }]);
		expect(toLines({ text: '   ', segments: null }, 10)).toEqual([]);
		expect(toLines({ text: 'ignored when segments exist', segments: [seg(0, 1, '  ')] }, 0)).toEqual([
			{ start: 0, speaker: null, text: 'ignored when segments exist' }
		]);
	});

	it('produces lines the transcript parser reads back unchanged', () => {
		const lines = toLines(
			{ text: '', segments: [seg(0, 3, "Here's the thing: nobody planned it."), seg(8, 9, 'Two.'), seg(20, 22, 'It was 10:30 by then.')] },
			3600
		);
		// Left alone, the first line would be read as a speaker called "Here's the thing".
		expect(lines[0].text).toBe("Here's the thing, nobody planned it.");
		const back = parseTranscript(formatTranscript(lines));
		expect(back).toEqual(lines.map((line) => ({ ...line, start: Math.floor(line.start!) })));
		expect(back.every((line) => line.speaker === null)).toBe(true);
	});
});

describe('carryOver', () => {
	it('keeps the tail of the transcript, cut at a word', () => {
		const lines = [{ start: 0, speaker: null, text: 'alpha beta gamma delta '.repeat(30).trim() }];
		const tail = carryOver(lines, 50);
		expect(tail.length).toBeLessThanOrEqual(50);
		expect(lines[0].text.endsWith(tail)).toBe(true);
		expect(tail.startsWith(' ')).toBe(false);
	});

	it('is empty before anything has been transcribed', () => {
		expect(carryOver([])).toBe('');
	});
});

describe('written', () => {
	it('knows prose from a run of bare words', () => {
		expect(written('So tell us, why is schema so important? It is structured data.')).toBe(true);
		expect(written("in fast-moving markets growth isn't luck it's strategy welcome to the show")).toBe(false);
		expect(written('no capitals here. none at all.')).toBe(false);
		expect(written('Capitals But No Sentence Ends')).toBe(false);
	});
	it('does not ask for capitals of a script that has none', () => {
		expect(written('今日は天気がいいですね。')).toBe(true);
	});
});

describe('primer', () => {
	const about = {
		show: 'Odd Hours',
		title: 'How a Schema System Was Built | Petra Macinković',
		people: ['Aneta Samkoff', 'Petra Macinković']
	};

	it('opens with the show, the episode and the people, properly written', () => {
		expect(primer(about)).toBe(
			'Odd Hours. How a Schema System Was Built | Petra Macinković. With Aneta Samkoff and Petra Macinković.'
		);
		expect(written(primer(about))).toBe(true);
	});

	it('adds the transcript so far when it is properly written', () => {
		const tail = 'That is the real thing about schema. It tells a search engine what the page is.';
		expect(primer(about, tail).endsWith(tail)).toBe(true);
	});

	it('leaves out a tail that would teach the model to drop its full stops', () => {
		const tail = "so that's yeah but that's the real the real um important thing about schema";
		expect(primer(about, tail)).toBe(primer(about));
	});

	it('keeps to a length the model reads in full', () => {
		const long = primer(
			{ show: 'S'.repeat(200), title: 'word '.repeat(80), people: Array.from({ length: 12 }, (_, i) => `Person Number${i}`) },
			'A sentence. '.repeat(60)
		);
		expect(long.length).toBeLessThanOrEqual(80 + 1 + 141 + 1 + 140 + 1 + 220 + 3);
	});

	it('does not double a full stop or need any of its parts', () => {
		expect(primer({ show: 'Why?', title: 'Because.' })).toBe('Why? Because.');
		expect(primer({})).toBe('');
		expect(primer({ people: ['Maya'] })).toBe('With Maya.');
	});
});
