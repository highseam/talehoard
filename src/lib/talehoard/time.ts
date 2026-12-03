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
