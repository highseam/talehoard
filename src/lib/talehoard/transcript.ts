/**
 * Transcripts are stored as plain text so they can be pasted and edited
 * without a special editor. Two formats are accepted:
 *
 *   [0:12] Maya: Define everyone I know.        ← one line per turn
 *
 *   WEBVTT                                       ← or a pasted .vtt or .srt file
 *   00:00:12.000 --> 00:00:14.500
 *   <v Maya>Define everyone I know.
 *
 * Timestamps and speaker names are both optional in the line format, and it
 * is read forgivingly, because people paste what they have:
 *
 *   0:12                                        ← the time on a line of its own
 *   Maya Define everyone I know.                ← the name with no colon after it
 *
 * A name without a colon is only taken as a speaker when the whole transcript
 * is written that way (see nameSpeakers).
 */
import { formatVttTime, parseTime } from './time';

export interface TranscriptSegment {
	/** Seconds from the start of the audio, or null when the line has no timestamp. */
	start: number | null;
	speaker: string | null;
	text: string;
}

const LINE = /^\s*(?:\[?(\d{1,2}(?::\d{2}){1,2}(?:[.,]\d+)?)\]?\s+)?(?:([^:\n]{1,40}?):\s+)?(.+?)\s*$/;
/** A clock time with nothing else on the line: it belongs to the words that follow. */
const STAMP_ONLY = /^\s*[\[(]?(\d{1,2}(?::\d{2}){1,2}(?:[.,]\d+)?)[\])]?\s*$/;
const CUE = /^\s*((?:\d{1,2}:)?\d{2}:\d{2}[.,]\d{3})\s+-->\s+((?:\d{1,2}:)?\d{2}:\d{2}[.,]\d{3})/;
/** A cue line anywhere in the text: an SRT file opens with a cue number, not a header. */
const HAS_CUE = new RegExp(CUE.source, 'm');

function parseVtt(text: string): TranscriptSegment[] {
	const segments: TranscriptSegment[] = [];
	const blocks = text.replace(/\r/g, '').split(/\n{2,}/);
	for (const block of blocks) {
		const lines = block.split('\n');
		const cueIndex = lines.findIndex((line) => CUE.test(line));
		if (cueIndex === -1) continue;
		const start = parseTime(CUE.exec(lines[cueIndex])![1]);
		let body = lines
			.slice(cueIndex + 1)
			.join(' ')
			.trim();
		if (!body) continue;
		let speaker: string | null = null;
		const voice = /^<v(?:\.[^\s>]+)?\s+([^>]+)>/.exec(body);
		if (voice) {
			speaker = voice[1].trim();
			body = body.slice(voice[0].length);
		}
		body = body.replace(/<[^>]+>/g, '').trim();
		if (body) segments.push({ start, speaker, text: body });
	}
	return segments;
}

export interface TranscriptOptions {
	/** Names of the people on the episode, to recognise a speaker written with no colon. */
	speakers?: string[];
}

/** Words that open ordinary sentences: never a speaker's name on their own evidence. */
const OPENERS = new Set(
	'I The A An And But So We You It That This Well Yeah Yes No Oh OK Okay What He She They If In On Now Then There Right Look Because When Why How My Our Your Is Are Do Did Not Just Maybe Or'.split(' ')
);
const NAME_WORD = /^\p{Lu}[\p{L}'’-]*$/u;

/**
 * Speakers written as "Maya Define everyone I know.", with no colon.
 *
 * Splitting a first word off a line is only safe when the transcript as a
 * whole is plainly written that way. Two kinds of evidence count: the names
 * of the people on the episode opening at least four lines in five, or (with
 * no names to go on) six or more lines that all open with one of at most four
 * capitalised words, none of them an ordinary sentence opener. Anything less
 * and the lines are left as they are.
 */
function nameSpeakers(segments: TranscriptSegment[], known: string[]): TranscriptSegment[] {
	if (segments.length < 2 || segments.some((segment) => segment.speaker)) return segments;

	const names = new Set<string>();
	for (const name of known) {
		const full = name.trim();
		if (!full) continue;
		names.add(full);
		names.add(full.split(/\s+/)[0]);
	}
	const byLength = [...names].sort((a, b) => b.length - a.length);
	const knownAt = (text: string) => byLength.find((name) => text.startsWith(`${name} `) && text.length > name.length + 1) ?? null;

	let chosen: (text: string) => string | null = knownAt;
	const hits = segments.filter((segment) => knownAt(segment.text)).length;
	if (!byLength.length || hits / segments.length < 0.8) {
		if (segments.length < 6) return segments;
		const counts = new Map<string, number>();
		for (const segment of segments) {
			const space = segment.text.indexOf(' ');
			const first = space > 0 ? segment.text.slice(0, space) : '';
			if (NAME_WORD.test(first)) counts.set(first, (counts.get(first) ?? 0) + 1);
		}
		const leaders = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
		const covered = leaders.reduce((sum, [, count]) => sum + count, 0);
		const plain = leaders.length >= 2 && leaders.every(([word, count]) => count >= 2 && !OPENERS.has(word));
		if (!plain || covered < segments.length * 0.95) return segments;
		const inferred = new Set(leaders.map(([word]) => word));
		chosen = (text) => {
			const first = text.slice(0, text.indexOf(' '));
			return inferred.has(first) ? first : null;
		};
	}

	return segments.map((segment) => {
		const name = chosen(segment.text);
		return name ? { ...segment, speaker: name, text: segment.text.slice(name.length + 1).trim() } : segment;
	});
}

export function parseTranscript(text: string | null | undefined, options: TranscriptOptions = {}): TranscriptSegment[] {
	if (!text || !text.trim()) return [];
	if (/^\ufeff?WEBVTT/.test(text.trimStart()) || HAS_CUE.test(text)) return parseVtt(text);

	const segments: TranscriptSegment[] = [];
	// A time that stood alone on the line before, waiting for its words.
	let waiting: number | null = null;
	for (const line of text.replace(/\r/g, '').split('\n')) {
		if (!line.trim()) continue;
		const alone = STAMP_ONLY.exec(line);
		if (alone) {
			waiting = parseTime(alone[1]);
			continue;
		}
		const match = LINE.exec(line);
		if (!match) continue;
		const start = match[1] ? parseTime(match[1]) : waiting;
		waiting = null;
		// A "speaker" with sentence punctuation is prose that happens to contain a colon.
		const speaker = match[2] && !/[.!?,]/.test(match[2]) ? match[2].trim() : null;
		const body = speaker ? match[3] : match[2] ? `${match[2]}: ${match[3]}` : match[3];
		segments.push({ start, speaker, text: body.trim() });
	}
	return nameSpeakers(segments, options.speakers ?? []);
}

/** Serialise back to the line format, the inverse of parseTranscript. */
export function formatTranscript(segments: TranscriptSegment[]): string {
	return segments
		.map((segment) => {
			const time = segment.start === null ? '' : `[${clock(segment.start)}] `;
			const speaker = segment.speaker ? `${segment.speaker}: ` : '';
			return `${time}${speaker}${segment.text}`;
		})
		.join('\n');
}

function clock(seconds: number): string {
	const total = Math.floor(seconds);
	const h = Math.floor(total / 3600);
	const m = Math.floor((total % 3600) / 60);
	const s = total % 60;
	const mm = String(m).padStart(h ? 2 : 1, '0');
	return `${h ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
}

/**
 * WebVTT for the feed's <podcast:transcript> tag. Segments without a
 * timestamp are dropped, since a cue needs one. Each cue ends where the next
 * begins; the last one ends at `duration`, or five seconds after it starts.
 */
export function toVtt(segments: TranscriptSegment[], duration?: number | null): string {
	const timed = segments.filter((s): s is TranscriptSegment & { start: number } => s.start !== null);
	const cues = timed.map((segment, i) => {
		const next = timed[i + 1]?.start;
		const end = next !== undefined && next > segment.start ? next : Math.max(segment.start + 5, duration ?? 0);
		const voice = segment.speaker ? `<v ${segment.speaker.replace(/[<>]/g, '')}>` : '';
		const text = segment.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
		return `${formatVttTime(segment.start)} --> ${formatVttTime(end)}\n${voice}${text}`;
	});
	return `WEBVTT\n\n${cues.join('\n\n')}\n`;
}
