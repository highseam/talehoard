/**
 * A small XML reader for podcast feeds.
 *
 * Workers have no DOMParser, and feeds in the wild are not always well
 * formed, so this reads forgivingly: a stray end tag is skipped, a missing
 * one is closed by its parent, and an entity it does not know is left as
 * typed. It is meant for RSS, not for XML in general: no DTDs, no
 * processing instructions, and namespaces are handled only as far as
 * giving the well-known ones their usual prefix (a feed is free to call
 * the iTunes namespace anything it likes).
 */

export interface XmlElement {
	/** Tag name, with the usual prefix for known namespaces: itunes:image, podcast:person. */
	name: string;
	attrs: Record<string, string>;
	children: XmlElement[];
	/** Text directly inside the element, CDATA included, entities decoded. */
	text: string;
}

/** Namespace address (lower case, no trailing slash) → the prefix the rest of the code expects. */
const NAMESPACES: Record<string, string> = {
	'http://www.itunes.com/dtds/podcast-1.0.dtd': 'itunes',
	'https://podcastindex.org/namespace/1.0': 'podcast',
	'https://github.com/podcastindex-org/podcast-namespace/blob/main/docs/1.0.md': 'podcast',
	'http://purl.org/rss/1.0/modules/content': 'content',
	'http://www.w3.org/2005/atom': 'atom',
	'http://podlove.org/simple-chapters': 'psc',
	'http://search.yahoo.com/mrss': 'media',
	'http://www.google.com/schemas/play-podcasts/1.0': 'googleplay'
};

const NAMED: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: '\u00a0',
	ndash: '–',
	mdash: '—',
	hellip: '…',
	lsquo: '‘',
	rsquo: '’',
	ldquo: '“',
	rdquo: '”',
	copy: '©',
	reg: '®',
	trade: '™',
	eacute: 'é',
	bull: '•',
	middot: '·'
};

/** Decode character references. Unknown names are left as they are. */
export function decodeEntities(text: string): string {
	if (!text.includes('&')) return text;
	return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (whole, body: string) => {
		if (body[0] === '#') {
			const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
			// Not a character at all, or one XML does not allow.
			if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff || (code < 32 && ![9, 10, 13].includes(code))) return '';
			try {
				return String.fromCodePoint(code);
			} catch {
				return '';
			}
		}
		return NAMED[body] ?? NAMED[body.toLowerCase()] ?? whole;
	});
}

const ATTR = /([^\s=/<>"']+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+)))?/g;

function readAttrs(source: string): Record<string, string> {
	const attrs: Record<string, string> = {};
	ATTR.lastIndex = 0;
	let match: RegExpExecArray | null;
	while ((match = ATTR.exec(source))) {
		attrs[match[1]] = decodeEntities(match[2] ?? match[3] ?? match[4] ?? '');
	}
	return attrs;
}

/** Where a start tag ends, minding that a quoted attribute may hold a ">". */
function tagEnd(xml: string, from: number): number {
	let quote = '';
	for (let i = from; i < xml.length; i++) {
		const ch = xml[i];
		if (quote) {
			if (ch === quote) quote = '';
		} else if (ch === '"' || ch === "'") {
			quote = ch;
		} else if (ch === '>') {
			return i;
		}
	}
	return -1;
}

/**
 * Parse a document into its root element. Returns null when there is no
 * element in it at all.
 */
export function parseXml(xml: string): XmlElement | null {
	const top: XmlElement = { name: '#document', attrs: {}, children: [], text: '' };
	const stack: XmlElement[] = [top];
	/** Prefix as written in this feed → the prefix we use. */
	const prefixes = new Map<string, string>();

	const canonical = (raw: string): string => {
		const colon = raw.indexOf(':');
		if (colon === -1) return raw;
		const mapped = prefixes.get(raw.slice(0, colon));
		return mapped ? `${mapped}${raw.slice(colon)}` : raw;
	};

	let i = xml.charCodeAt(0) === 0xfeff ? 1 : 0;
	const length = xml.length;
	while (i < length) {
		const open = xml.indexOf('<', i);
		const current = stack[stack.length - 1];
		if (open === -1) {
			current.text += decodeEntities(xml.slice(i));
			break;
		}
		if (open > i) current.text += decodeEntities(xml.slice(i, open));

		if (xml.startsWith('<![CDATA[', open)) {
			const close = xml.indexOf(']]>', open + 9);
			current.text += xml.slice(open + 9, close === -1 ? length : close);
			i = close === -1 ? length : close + 3;
			continue;
		}
		if (xml.startsWith('<!--', open)) {
			const close = xml.indexOf('-->', open + 4);
			i = close === -1 ? length : close + 3;
			continue;
		}
		if (xml.startsWith('<?', open)) {
			const close = xml.indexOf('?>', open + 2);
			i = close === -1 ? length : close + 2;
			continue;
		}
		if (xml.startsWith('<!', open)) {
			const close = xml.indexOf('>', open + 2);
			i = close === -1 ? length : close + 1;
			continue;
		}

		const close = tagEnd(xml, open + 1);
		if (close === -1) break;
		const inner = xml.slice(open + 1, close);
		i = close + 1;

		if (inner[0] === '/') {
			const name = canonical(inner.slice(1).trim());
			// Close the nearest open element of that name. A stray end tag closes nothing.
			for (let depth = stack.length - 1; depth > 0; depth--) {
				if (stack[depth].name === name) {
					stack.length = depth;
					break;
				}
			}
			continue;
		}

		const selfClosing = inner.endsWith('/');
		const body = selfClosing ? inner.slice(0, -1) : inner;
		const nameEnd = body.search(/[\s/]/);
		const rawName = nameEnd === -1 ? body : body.slice(0, nameEnd);
		// A "<" that does not open a tag: "a < b" typed into a description.
		if (!/^[A-Za-z_][\w.:-]*$/.test(rawName)) {
			current.text += '<';
			i = open + 1;
			continue;
		}
		const attrs = nameEnd === -1 ? {} : readAttrs(body.slice(nameEnd));
		for (const [key, value] of Object.entries(attrs)) {
			if (!key.startsWith('xmlns:')) continue;
			const known = NAMESPACES[value.trim().toLowerCase().replace(/\/+$/, '')];
			if (known) prefixes.set(key.slice(6), known);
		}
		const element: XmlElement = { name: canonical(rawName), attrs, children: [], text: '' };
		current.children.push(element);
		if (!selfClosing) stack.push(element);
	}
	return top.children[0] ?? null;
}

/** First child with this name. */
export function child(element: XmlElement | null | undefined, name: string): XmlElement | null {
	return element?.children.find((c) => c.name === name) ?? null;
}

/** Every child with this name. */
export function children(element: XmlElement | null | undefined, name: string): XmlElement[] {
	return element?.children.filter((c) => c.name === name) ?? [];
}

/** Trimmed text of the first child with this name, or null when missing or empty. */
export function childText(element: XmlElement | null | undefined, name: string): string | null {
	const text = child(element, name)?.text.trim();
	return text ? text : null;
}
