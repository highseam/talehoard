import { describe, expect, it } from 'vitest';
import { asInstant, dayIn, dayStart, daysUntil, formatDate, releaseInstant, releaseText, soonText, validZone } from './time';

describe('days in a time zone', () => {
	it('knows a real zone from a made-up one', () => {
		expect(validZone('Australia/Melbourne')).toBe(true);
		expect(validZone('UTC')).toBe(true);
		expect(validZone('Mars/Olympus')).toBe(false);
		expect(validZone('')).toBe(false);
		expect(validZone(undefined)).toBe(false);
	});

	it('gives the date the clocks show there', () => {
		// 23:16 UTC on the 4th is already the 5th in Melbourne and still the 4th in Los Angeles.
		const at = new Date('2026-12-04T23:16:40Z');
		expect(dayIn('Australia/Melbourne', at)).toBe('2026-12-05');
		expect(dayIn('America/Los_Angeles', at)).toBe('2026-12-04');
		expect(dayIn('UTC', at)).toBe('2026-12-04');
		expect(dayIn('Mars/Olympus', at)).toBe('2026-12-04');
	});

	it('finds the moment a day begins there, through a clock change', () => {
		expect(dayStart('2026-12-05', 'Australia/Melbourne').toISOString()).toBe('2026-12-04T13:00:00.000Z');
		expect(dayStart('2026-12-05', 'America/Los_Angeles').toISOString()).toBe('2026-12-05T08:00:00.000Z');
		expect(dayStart('2026-12-05', 'UTC').toISOString()).toBe('2026-12-05T00:00:00.000Z');
		// Melbourne's clocks go forward on 4 October 2026 and back on 5 April 2026.
		expect(dayStart('2026-10-04', 'Australia/Melbourne').toISOString()).toBe('2026-10-03T14:00:00.000Z');
		expect(dayStart('2026-10-05', 'Australia/Melbourne').toISOString()).toBe('2026-10-04T13:00:00.000Z');
		expect(dayStart('2026-04-05', 'Australia/Melbourne').toISOString()).toBe('2026-04-04T13:00:00.000Z');
		expect(dayStart('2026-04-06', 'Australia/Melbourne').toISOString()).toBe('2026-04-05T14:00:00.000Z');
	});
});

describe('releaseInstant', () => {
	it('reads a picked day as the start of that day in the show\'s zone', () => {
		expect(releaseInstant('2026-12-05T00:00:00.000Z', 'Australia/Melbourne')).toBe('2026-12-04T13:00:00.000Z');
		expect(releaseInstant('2026-12-05', 'Australia/Melbourne')).toBe('2026-12-04T13:00:00.000Z');
		expect(releaseInstant('2026-12-05T00:00:00.000Z', 'America/Los_Angeles')).toBe('2026-12-05T08:00:00.000Z');
		// With no zone known, a day begins at midnight UTC, as it always did.
		expect(releaseInstant('2026-12-05T00:00:00.000Z')).toBe('2026-12-05T00:00:00.000Z');
		expect(releaseInstant('2026-12-05T00:00:00.000Z', 'Mars/Olympus')).toBe('2026-12-05T00:00:00.000Z');
	});

	it('leaves a real moment exactly where it is', () => {
		expect(releaseInstant('2026-12-04T23:16:40.000Z', 'Australia/Melbourne')).toBe('2026-12-04T23:16:40.000Z');
		expect(releaseInstant('Thu, 26 Nov 2026 19:00:00 GMT', 'Australia/Melbourne')).toBe('2026-11-26T19:00:00.000Z');
		expect(releaseInstant(null, 'Australia/Melbourne')).toBeNull();
		expect(releaseInstant('soon', 'Australia/Melbourne')).toBeNull();
	});

	it('keeps an imported midnight a moment, and prints it unchanged', () => {
		const kept = asInstant('Tue, 02 May 2023 00:00:00 GMT');
		expect(kept).toBe('2023-05-02T00:00:00.001Z');
		expect(releaseInstant(kept, 'Australia/Melbourne')).toBe(kept);
		expect(new Date(kept).toUTCString()).toBe('Tue, 02 May 2023 00:00:00 GMT');
		expect(asInstant('2023-05-02T07:30:00Z')).toBe('2023-05-02T07:30:00.000Z');
	});
});

describe('formatDate', () => {
	it('shows the day it is in the show\'s zone', () => {
		// Published at 10:16 on 5 December, Melbourne time.
		expect(formatDate('2026-12-04T23:16:40.000Z', 'en-AU', 'long', 'Australia/Melbourne')).toBe('5 December 2026');
		expect(formatDate('2026-12-04T23:16:40.000Z', 'en-AU', 'long')).toBe('4 December 2026');
		// A picked day stays that day wherever the show is.
		for (const zone of ['Australia/Melbourne', 'America/Los_Angeles', 'UTC']) {
			expect(formatDate(releaseInstant('2026-12-05T00:00:00.000Z', zone), 'en-AU', 'long', zone)).toBe('5 December 2026');
		}
		expect(formatDate(null)).toBe('');
		expect(formatDate('2026-12-05T00:00:00.000Z', 'not a language', 'short', 'Mars/Olympus')).toBe('Dec 5, 2026');
	});
});

describe('when something comes out', () => {
	const zone = 'Australia/Melbourne';
	it('is a day, with the time only when it is not the start of it', () => {
		expect(releaseText('2027-01-11T13:00:00.000Z', 'en-AU', zone)).toMatch(/^Tuesday,? 12 January$/);
		expect(releaseText('2027-01-12T08:00:00.000Z', 'en-AU', zone)).toMatch(/^Tuesday,? 12 January, 7:00\s?pm$/i);
		expect(releaseText('nonsense')).toBe('');
	});
	it('is counted in the show\u2019s own days', () => {
		// Eleven at night to midnight: an hour away, and tomorrow.
		expect(daysUntil('2027-01-11T13:00:00.000Z', zone, Date.parse('2027-01-11T12:00:00.000Z'))).toBe(1);
		expect(daysUntil('2027-01-12T08:00:00.000Z', zone, Date.parse('2027-01-11T14:00:00.000Z'))).toBe(0);
		expect([soonText(0), soonText(1), soonText(4), soonText(40)]).toEqual(['today', 'tomorrow', 'in 4 days', '']);
	});
});
