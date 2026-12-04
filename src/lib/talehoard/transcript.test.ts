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
