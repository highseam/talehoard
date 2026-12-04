import { describe, expect, it } from 'vitest';
import { formatTranscript, parseTranscript, toVtt } from './transcript';
import { formatDuration, formatTime, parseTime } from './time';

describe('time', () => {
	it('parses clocks and plain seconds', () => {
		expect(parseTime('1:02:03')).toBe(3723);
		expect(parseTime('02:03')).toBe(123);
		expect(parseTime('00:00:12.500')).toBe(12.5);
		expect(parseTime('95')).toBe(95);
		expect(parseTime('soon')).toBeNull();
		expect(parseTime('')).toBeNull();
	});

	it('formats clocks and durations', () => {
		expect(formatTime(3723)).toBe('1:02:03');
		expect(formatTime(123)).toBe('2:03');
		expect(formatDuration(465.6)).toBe('8 min');
		expect(formatDuration(4000)).toBe('1 hr 7 min');
	});
});

describe('parseTranscript', () => {
	it('takes a time on a line of its own as belonging to the words under it', () => {
		const segments = parseTranscript('0:00\nAlex: Can I ask you something?\n\n[0:12]\nMaya: Define everyone I know.\nAnd then some.');
		expect(segments).toEqual([
			{ start: 0, speaker: 'Alex', text: 'Can I ask you something?' },
			{ start: 12, speaker: 'Maya', text: 'Define everyone I know.' },
			{ start: null, speaker: null, text: 'And then some.' }
		]);
	});

	it('reads a name with no colon as the speaker when the whole transcript is written that way', () => {
		// The shape pasted on the first real run: time above, "Name words" below.
		const pasted = [
			'0:00', 'Alex They\u2019ve named the Simpsons movie.', '', '0:02', 'Maya There\u2019s a Simpsons movie.', '',
			'0:04', 'Alex There\u2019s a second Simpsons movie. Out next September.', '', '0:11', 'Maya That\u2019s the title.', '',
			'0:12', 'Alex That\u2019s the whole title.', '', '0:18', 'Maya They\u2019ve also renewed the show.'
		].join('\n');
		const segments = parseTranscript(pasted);
		expect(segments).toHaveLength(6);
		expect(segments[0]).toEqual({ start: 0, speaker: 'Alex', text: 'They\u2019ve named the Simpsons movie.' });
		expect(segments[3]).toEqual({ start: 11, speaker: 'Maya', text: 'That\u2019s the title.' });
		expect(segments.map((s) => s.speaker)).toEqual(['Alex', 'Maya', 'Alex', 'Maya', 'Alex', 'Maya']);
	});

	it('uses the names of the people on the episode, so two lines are enough', () => {
		const segments = parseTranscript('[0:00] Maya Okafor Define everyone I know.\n[0:05] Alex Fine.', { speakers: ['Maya Okafor', 'Alex Reyes'] });
		expect(segments).toEqual([
			{ start: 0, speaker: 'Maya Okafor', text: 'Define everyone I know.' },
			{ start: 5, speaker: 'Alex', text: 'Fine.' }
		]);
	});

	it('leaves ordinary sentences alone', () => {
		const prose = ['I went to the shop.', 'The shop was shut.', 'I went home.', 'The cat was out.', 'I made tea.', 'The end.'].join('\n');
		expect(parseTranscript(prose).every((s) => s.speaker === null)).toBe(true);
		// Few lines and no names to go on: not enough to be sure.
		expect(parseTranscript('Alex Hello there.\nMaya Hello.').every((s) => s.speaker === null)).toBe(true);
		// A name that opens one line of somebody else's speech is not a label.
		const mixed = parseTranscript('Alex said he would come.\nNobody believed it.\nWe waited anyway.', { speakers: ['Alex', 'Maya'] });
		expect(mixed[0]).toEqual({ start: null, speaker: null, text: 'Alex said he would come.' });
	});

	it('reads timestamped speaker lines', () => {
		const segments = parseTranscript('[0:00] Alex: Can I ask you something?\n[0:12] Maya: Define everyone I know.');
		expect(segments).toEqual([
			{ start: 0, speaker: 'Alex', text: 'Can I ask you something?' },
			{ start: 12, speaker: 'Maya', text: 'Define everyone I know.' }
		]);
	});

	it('accepts lines with no timestamp or no speaker', () => {
		const segments = parseTranscript('Maya: Dry.\n\n1:05 Just a line with a time.\nPlain prose.');
		expect(segments).toEqual([
			{ start: null, speaker: 'Maya', text: 'Dry.' },
			{ start: 65, speaker: null, text: 'Just a line with a time.' },
			{ start: null, speaker: null, text: 'Plain prose.' }
		]);
	});

	it('does not mistake a sentence with a colon for a speaker', () => {
		const [segment] = parseTranscript('Here is the thing, though: it never mattered.');
		expect(segment.speaker).toBeNull();
		expect(segment.text).toBe('Here is the thing, though: it never mattered.');
	});

	it('reads WebVTT with voice tags', () => {
		const vtt = 'WEBVTT\n\n1\n00:00:00.000 --> 00:00:04.000\n<v Alex>Can I ask you something?\n\n00:00:12.000 --> 00:00:14.000\n<v Maya>Define <i>everyone</i> I know.\n';
		expect(parseTranscript(vtt)).toEqual([
			{ start: 0, speaker: 'Alex', text: 'Can I ask you something?' },
			{ start: 12, speaker: 'Maya', text: 'Define everyone I know.' }
		]);
	});

	it('reads an SRT file, which opens with a cue number and uses commas', () => {
		const srt = '1\n00:00:00,000 --> 00:00:02,500\nDefine everyone\n\n2\n00:01:02,500 --> 00:01:05,000\n<i>I know.</i>\n';
		expect(parseTranscript(srt)).toEqual([
			{ start: 0, speaker: null, text: 'Define everyone' },
			{ start: 62.5, speaker: null, text: 'I know.' }
		]);
	});

	it('round-trips through formatTranscript', () => {
		const text = '[0:00] Alex: First.\n[1:02:03] Maya: Second.';
		expect(formatTranscript(parseTranscript(text))).toBe(text);
	});
});

describe('toVtt', () => {
	it('ends each cue where the next begins and escapes markup', () => {
		const vtt = toVtt(
			[
				{ start: 0, speaker: 'Alex', text: 'A < B & C' },
				{ start: 12, speaker: 'Maya', text: 'Second.' },
				{ start: null, speaker: null, text: 'Dropped: no timestamp.' }
			],
			20
		);
		expect(vtt).toBe(
			'WEBVTT\n\n00:00:00.000 --> 00:00:12.000\n<v Alex>A &lt; B &amp; C\n\n00:00:12.000 --> 00:00:20.000\n<v Maya>Second.\n'
		);
	});
});
