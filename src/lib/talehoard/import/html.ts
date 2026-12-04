/**
 * Show notes from a feed, as the rich text the CMS stores.
 *
 * Feeds carry notes as HTML of every quality, or as plain text with line
 * breaks. highseam has a converter for pasted HTML, but it leans on the
 * browser's DOMParser, which a Worker does not have. This one works on the
 * text of the markup: blocks become nodes (paragraphs, headings, lists,
 * quotes), inline formatting and links are kept, and everything else
 * (images, tables, styles, scripts) is dropped, keeping its words.
 *
 * What comes out is passed through highseam's own sanitizer, so nothing
 * reaches the database that the editor could not have produced.
 */
import { sanitizeNodes, type RichTextNode } from 'highseam/core/richtext.js';
import { decodeEntities } from './xml';

type TextBlock = 'p' | 'h2' | 'h3' | 'quote';

const INLINE = new Set(['a', 'strong', 'b', 'em', 'i', 'code', 's', 'u']);
/** Tags that end the current block and start a new paragraph. */
const BREAKING = new Set([
	'p',
	'div',
	'section',
	'article',
	'header',
	'footer',
	'figure',
	'figcaption',
	'table',
	'tr',
	'td',
	'th',
	'dl',
	'dt',
	'dd',
	'pre',
	'address'
]);
const HEADINGS: Record<string, TextBlock> = { h1: 'h2', h2: 'h2', h3: 'h3', h4: 'h3', h5: 'h3', h6: 'h3' };

const looksLikeHtml = (text: string) => /<\/?(p|br|a|div|ul|ol|li|strong|em|b|i|h[1-6]|span|blockquote)\b[^>]*>/i.test(text);

const escapeText = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Web addresses typed as plain text, made into links. */
function autolink(escaped: string): string {
	return escaped.replace(/\bhttps?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]/g, (url) => `<a href="${url.replace(/"/g, '&quot;')}">${url}</a>`);
}

/** Plain text with line breaks: blank lines part paragraphs, single breaks stay as breaks. */
function textToNodes(text: string): RichTextNode[] {
	const nodes: RichTextNode[] = [];
	for (const block of text.replace(/\r\n?/g, '\n').split(/\n\s*\n/)) {
		const lines = block
			.split('\n')
			.map((line) => line.replace(/[ \t]+/g, ' ').trim())
			.filter(Boolean);
		if (lines.length) nodes.push({ type: 'p', html: lines.map((line) => autolink(escapeText(line))).join('<br>') });
	}
	return nodes;
}

/** Has anything a reader would see: not only tags, breaks and spaces. */
const hasWords = (html: string) => html.replace(/<[^>]*>/g, '').replace(/&nbsp;|\s/g, '') !== '';

/** Tidy the inside of a block: one space where there were many, no breaks at the ends. */
function tidy(html: string): string {
	return html
		.replace(/\s+/g, ' ')
		.replace(/\s*<br>\s*/g, '<br>')
		.replace(/^(?:<br>)+|(?:<br>)+$/g, '')
		.trim();
}

function htmlToNodes(html: string): RichTextNode[] {
	const source = html
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<(script|style|head|iframe|noscript|svg)\b[\s\S]*?<\/\1\s*>/gi, '');

	const nodes: RichTextNode[] = [];
	let block: TextBlock = 'p';
	let buffer = '';
	/** Open lists, innermost last. Nested lists are flattened into the outer one. */
	const lists: { type: 'ul' | 'ol'; items: string[] }[] = [];
	let inItem = false;
	/** Inline tags open in the buffer, so a block that ends early can close them. */
	let openInline: string[] = [];

	const flush = () => {
		let content = buffer;
		for (const tag of [...openInline].reverse()) content += `</${tag}>`;
		buffer = openInline.map((tag) => (tag === 'a' ? '' : `<${tag}>`)).join('');
		// A link cannot carry over into the next block; its text can.
		openInline = openInline.filter((tag) => tag !== 'a');
		if (lists.length) {
			const item = tidy(content);
			if (hasWords(item)) lists[lists.length - 1].items.push(item);
			return;
		}
		// Two breaks in a row are how many editors make a paragraph.
		for (const part of content.split(/(?:<br>\s*){2,}/)) {
			const piece = tidy(part);
			if (hasWords(piece)) nodes.push({ type: block, html: piece });
		}
	};

	const closeList = () => {
		flush();
		inItem = false;
		const list = lists.pop();
		if (!list) return;
		if (lists.length) lists[lists.length - 1].items.push(...list.items);
		else if (list.items.length) nodes.push({ type: list.type, items: list.items });
	};

	const TOKEN = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b((?:"[^"]*"|'[^']*'|[^'">])*)>|([^<]+)|(<)/g;
	let match: RegExpExecArray | null;
	while ((match = TOKEN.exec(source))) {
		if (match[4] !== undefined || match[5] !== undefined) {
			// Text. Entities are decoded and escaped again so the result is consistent.
			buffer += escapeText(decodeEntities(match[4] ?? '<'));
			continue;
		}
		const closing = match[1] === '/';
		const tag = match[2].toLowerCase();

		if (INLINE.has(tag)) {
			if (closing) {
				const at = openInline.lastIndexOf(tag);
				if (at === -1) continue;
				// Close anything opened inside it first, so tags never overlap.
				for (let k = openInline.length - 1; k >= at; k--) buffer += `</${openInline[k]}>`;
				openInline.length = at;
			} else if (tag === 'a') {
				// Only links that lead somewhere from any page: "#t=01:11" and
				// "/sponsors" meant something on the site the notes came from.
				const href = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(match[3]);
				const target = decodeEntities(href?.[1] ?? href?.[2] ?? href?.[3] ?? '').trim();
				if (!/^(https?:\/\/|mailto:)/i.test(target)) continue;
				buffer += `<a href="${target.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}">`;
				openInline.push(tag);
			} else {
				buffer += `<${tag}>`;
				openInline.push(tag);
			}
			continue;
		}
		if (tag === 'br') {
			buffer += '<br>';
			continue;
		}
		if (tag === 'hr') {
			flush();
			if (!lists.length) nodes.push({ type: 'divider' });
			continue;
		}
		if (tag === 'ul' || tag === 'ol') {
			if (closing) closeList();
			else {
				flush();
				lists.push({ type: tag, items: [] });
				inItem = false;
			}
			continue;
		}
		if (tag === 'li') {
			flush();
			inItem = !closing;
			continue;
		}
		if (tag in HEADINGS || tag === 'blockquote') {
			flush();
			block = closing ? 'p' : tag === 'blockquote' ? 'quote' : HEADINGS[tag];
			continue;
		}
		if (BREAKING.has(tag)) {
			// A paragraph inside a quote or a list item parts the text; it does not end the quote.
			if (block === 'quote' || (lists.length && inItem)) {
				if (hasWords(buffer) && !/<br>\s*$/.test(buffer)) buffer += '<br>';
			} else {
				flush();
			}
			continue;
		}
		// Anything else (span, font, img, ...) is dropped; its text stays.
	}
	while (lists.length) closeList();
	flush();
	return nodes;
}

/**
 * Show notes as rich text nodes. Accepts HTML or plain text; returns an
 * empty list when there is nothing to show.
 */
export function notesFromHtml(input: string | null | undefined): RichTextNode[] {
	if (!input || !input.trim()) return [];
	const nodes = looksLikeHtml(input) ? htmlToNodes(input) : textToNodes(decodeEntities(input));
	return sanitizeNodes(nodes);
}

/** The words of a piece of inline HTML, tags removed and entities decoded. */
export function plainText(html: string | null | undefined): string {
	if (!html) return '';
	return decodeEntities(
		html
			.replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, ' ')
			.replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|blockquote|tr)>/gi, '\n')
			.replace(/<[^>]*>/g, '')
	)
		.replace(/[ \t\u00a0]+/g, ' ')
		.replace(/ *\n */g, '\n')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
}

/** Cut text to a length at a sentence end if one is near, else at a word, with an ellipsis. */
export function clip(text: string, max: number): string {
	const clean = text.replace(/\s+/g, ' ').trim();
	if (clean.length <= max) return clean;
	const room = clean.slice(0, max - 1);
	const sentence = Math.max(room.lastIndexOf('. '), room.lastIndexOf('! '), room.lastIndexOf('? '));
	if (sentence >= max * 0.5) return room.slice(0, sentence + 1);
	// The cut may fall exactly between two words; otherwise back up to the last whole one.
	const word = clean[max - 1] === ' ' ? room.length : room.lastIndexOf(' ');
	return `${room.slice(0, word > max * 0.5 ? word : room.length).replace(/[\s,;:.–—-]+$/, '')}…`;
}

/**
 * The opening of some notes, as plain text: the first paragraph that reads
 * as a sentence. Notes often start with a label ("Show Notes", "Sponsors")
 * that says nothing on an episode card, so a short line with no full stop
 * (or a single word with one) is passed over.
 */
export function firstParagraph(nodes: RichTextNode[]): string {
	for (const node of nodes) {
		if (node.type !== 'p' || typeof node.html !== 'string') continue;
		const text = plainText(node.html).replace(/\n+/g, ' ').trim();
		const words = text.split(' ').length;
		if (text.length >= 60 || (words >= 2 && /[.!?\u2026]["')\u201d\u2019]?$/.test(text))) return text;
	}
	return '';
}
