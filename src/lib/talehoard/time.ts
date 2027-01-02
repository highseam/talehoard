/** Time helpers shared by the feed, the player and the transcript parser. */

/** "1:02:03", "02:03", "02:03.5" or "123" → seconds. Returns null when unparseable. */
export function parseTime(input: string | number | null | undefined): number | null {
	if (input === null || input === undefined) return null;
	if (typeof input === 'number') return Number.isFinite(input) && input >= 0 ? input : null;
	const raw = input.trim().replace(',', '.');
	if (!raw) return null;
	if (!/^\d+(?::\d{1,2}){0,2}(?:\.\d+)?$/.test(raw)) return null;
	const parts = raw.split(':').map(Number);
	let seconds = 0;
	for (const part of parts) seconds = seconds * 60 + part;
	return seconds;
}

/** 3723 → "1:02:03"; 123 → "2:03". For clocks and timestamps. */
export function formatTime(seconds: number | null | undefined): string {
	if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '0:00';
	const total = Math.max(0, Math.floor(seconds));
	const h = Math.floor(total / 3600);
	const m = Math.floor((total % 3600) / 60);
	const s = total % 60;
	const ss = String(s).padStart(2, '0');
	return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** 465 → "8 min"; 4000 → "1 hr 7 min". For episode cards. */
export function formatDuration(seconds: number | null | undefined): string {
	if (!seconds || !Number.isFinite(seconds)) return '';
	const minutes = Math.max(1, Math.round(seconds / 60));
	if (minutes < 60) return `${minutes} min`;
	const h = Math.floor(minutes / 60);
	const m = minutes % 60;
	return m ? `${h} hr ${m} min` : `${h} hr`;
}

/** WebVTT cue time: 3723.5 → "01:02:03.500". */
export function formatVttTime(seconds: number): string {
	const ms = Math.max(0, Math.round(seconds * 1000));
	const h = Math.floor(ms / 3_600_000);
	const m = Math.floor((ms % 3_600_000) / 60_000);
	const s = Math.floor((ms % 60_000) / 1000);
	const rest = ms % 1000;
	const pad = (n: number, width = 2) => String(n).padStart(width, '0');
	return `${pad(h)}:${pad(m)}:${pad(s)}.${pad(rest, 3)}`;
}

/** An ISO date as "19 Nov 2026" (short) or "19 November 2026" (long), in the show's language. */
/** Whether a name like "Australia/Melbourne" is a time zone this runtime knows. */
export function validZone(zone: unknown): zone is string {
	if (typeof zone !== 'string' || !zone.trim()) return false;
	try {
		new Intl.DateTimeFormat('en', { timeZone: zone });
		return true;
	} catch {
		return false;
	}
}

/** What the clocks in a zone read at a moment, as if that reading were UTC. */
function wallClock(at: Date, zone: string): number {
	const parts = new Intl.DateTimeFormat('en-CA', {
		timeZone: zone,
		hourCycle: 'h23',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		second: '2-digit'
	}).formatToParts(at);
	const n = (type: string) => Number(parts.find((part) => part.type === type)?.value);
	return Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second'));
}

/** Today's date (or the date at `at`) in a zone, as YYYY-MM-DD. */
export function dayIn(zone: string, at: Date = new Date()): string {
	return new Date(wallClock(at, validZone(zone) ? zone : 'UTC')).toISOString().slice(0, 10);
}

/** The moment a calendar day (YYYY-MM-DD) begins in a zone. */
export function dayStart(day: string, zone: string): Date {
	const utc = Date.parse(`${day}T00:00:00Z`);
	let guess = utc - (wallClock(new Date(utc), zone) - utc);
	// On a day the clocks change, the offset at the guess can differ from the one at UTC midnight.
	guess = utc - (wallClock(new Date(guess), zone) - guess);
	return new Date(guess);
}

const DAY_ONLY = /^(\d{4}-\d{2}-\d{2})T00:00:00\.000Z$/;

/**
 * The moment an episode comes out.
 *
 * The admin's date box holds a day, not a time, and stores it as midnight
 * UTC. Read literally, that is 11 in the morning in Melbourne and the evening
 * before in Los Angeles, so "today" could be hidden until mid-morning or show
 * as yesterday. A value at exactly midnight UTC is therefore taken as a
 * calendar day and means the start of that day in the show's time zone. Any
 * other value is a real moment (an imported episode's, say) and is kept as is.
 */
export function releaseInstant(iso: string | null | undefined, zone = 'UTC'): string | null {
	if (!iso) return null;
	const time = Date.parse(iso);
	if (Number.isNaN(time)) return null;
	const exact = new Date(time).toISOString();
	const day = DAY_ONLY.exec(exact);
	if (!day || !validZone(zone)) return exact;
	return dayStart(day[1], zone).toISOString();
}

/**
 * A real moment from outside (an imported feed's pubDate), stored so that it
 * stays one. Plenty of feeds stamp episodes at exactly midnight UTC, which is
 * also how a picked day is stored; one millisecond tells them apart and never
 * shows, since dates are published to the second.
 */
export function asInstant(iso: string): string {
	const exact = new Date(iso).toISOString();
	return DAY_ONLY.test(exact) ? new Date(Date.parse(exact) + 1).toISOString() : exact;
}

/** Whole days from one moment to another, counted on the show's calendar: tomorrow is 1, however few hours away. */
export function daysUntil(iso: string, zone: string, from: number): number {
	const day = (at: number) => Date.parse(`${dayIn(zone, new Date(at))}T00:00:00Z`);
	return Math.round((day(Date.parse(iso)) - day(from)) / 86_400_000);
}

/** When something comes out: "Tuesday 12 January", with the time if it is not simply when that day begins. */
export function releaseText(iso: string, locale = 'en', zone = 'UTC'): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return '';
	const timeZone = validZone(zone) ? zone : 'UTC';
	const midnight = wallClock(date, timeZone) % 86_400_000 < 60_000;
	const options: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long', timeZone };
	const clock: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit', timeZone };
	const write = (language: string) =>
		new Intl.DateTimeFormat(language, options).format(date) + (midnight ? '' : `, ${new Intl.DateTimeFormat(language, clock).format(date)}`);
	try {
		return write(locale);
	} catch {
		return write('en');
	}
}

/** "today", "tomorrow", "in 4 days". Empty once it is further off than a fortnight: the date says it better. */
export function soonText(days: number): string {
	if (days <= 0) return 'today';
	if (days === 1) return 'tomorrow';
	return days <= 14 ? `in ${days} days` : '';
}

/** A date for a page, as the day it is in the show's time zone. */
export function formatDate(iso: string | null | undefined, locale = 'en', month: 'short' | 'long' = 'short', zone = 'UTC'): string {
	if (!iso) return '';
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return '';
	const timeZone = validZone(zone) ? zone : 'UTC';
	try {
		return new Intl.DateTimeFormat(locale, { day: 'numeric', month, year: 'numeric', timeZone }).format(date);
	} catch {
		// An unrecognised language code in show settings should not break a page.
		return new Intl.DateTimeFormat('en', { day: 'numeric', month, year: 'numeric', timeZone }).format(date);
	}
}
