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
 * Timestamps and speaker names are both optional in the line format.
 */
import { formatVttTime, parseTime } from './time';

export interface TranscriptSegment {
	/** Seconds from the start of the audio, or null when the line has no timestamp. */
	start: number | null;
	speaker: string | null;
	text: string;
}

const LINE = /^\s*(?:\[?(\d{1,2}(?::\d{2}){1,2}(?:[.,]\d+)?)\]?\s+)?(?:([^:\n]{1,40}?):\s+)?(.+?)\s*$/;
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

export function parseTranscript(text: string | null | undefined): TranscriptSegment[] {
	if (!text || !text.trim()) return [];
	if (/^\ufeff?WEBVTT/.test(text.trimStart()) || HAS_CUE.test(text)) return parseVtt(text);

	const segments: TranscriptSegment[] = [];
	for (const line of text.replace(/\r/g, '').split('\n')) {
		if (!line.trim()) continue;
		const match = LINE.exec(line);
		if (!match) continue;
		const start = match[1] ? parseTime(match[1]) : null;
		// A "speaker" with sentence punctuation is prose that happens to contain a colon.
		const speaker = match[2] && !/[.!?,]/.test(match[2]) ? match[2].trim() : null;
		const body = speaker ? match[3] : match[2] ? `${match[2]}: ${match[3]}` : match[3];
		segments.push({ start, speaker, text: body.trim() });
	}
	return segments;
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
