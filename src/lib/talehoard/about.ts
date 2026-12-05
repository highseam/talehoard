/**
 * A show's description, as its page presents it.
 *
 * Descriptions written for podcast apps run long: several paragraphs and a
 * list, typed as plain text with blank lines between. The home page opens
 * with the start of it and keeps the rest one press away, so the show's name
 * and cover are not pushed apart by nine hundred characters of text.
 */

/** How much opening text sits beside the cover before the rest is tucked away. */
const LEDE_CHARS = 320;

export interface About {
	/** The opening paragraphs, always shown. */
	lede: string[];
	/** The rest, shown when asked for. Empty for a short description. */
	more: string[];
}

/** Paragraphs as typed: split at blank lines, single line breaks kept inside each. */
export function paragraphs(text: string | null | undefined): string[] {
	return (text ?? '')
		.replace(/\r\n?/g, '\n')
		.split(/\n[ \t]*\n+/)
		.map((part) =>
			part
				.split('\n')
				.map((line) => line.trim())
				.filter(Boolean)
				.join('\n')
		)
		.filter(Boolean);
}

/**
 * Split a description into its opening and the rest. The first paragraph is
 * always part of the opening; later ones join it while the whole stays
 * short, and a line that leads into a list is not cut off from it. A description with a single paragraph left over is shown whole:
 * hiding one line behind a button would cost more than it saves.
 */
export function about(text: string | null | undefined, limit = LEDE_CHARS): About {
	const all = paragraphs(text);
	if (!all.length) return { lede: [], more: [] };
	let taken = 1;
	let length = all[0].length;
	while (taken < all.length && length + all[taken].length <= limit) {
		length += all[taken].length;
		taken += 1;
	}
	// A line that introduces a list stays with its list.
	while (taken > 1 && taken < all.length && /:$/.test(all[taken - 1])) taken -= 1;
	const rest = all.slice(taken);
	if (rest.length === 1 && rest[0].length <= 160) return { lede: all, more: [] };
	return { lede: all.slice(0, taken), more: rest };
}

/**
 * One line for search results and link previews: the start of the text with
 * line breaks removed, cut at the end of a sentence where one falls in
 * reach, else at a word, and never longer than `max`.
 */
export function summary(text: string | null | undefined, max = 200): string {
	const flat = (text ?? '').replace(/\s+/g, ' ').trim();
	if (flat.length <= max) return flat;
	const head = flat.slice(0, max);
	const sentence = Math.max(head.lastIndexOf('. '), head.lastIndexOf('? '), head.lastIndexOf('! '));
	if (sentence >= max * 0.5) return head.slice(0, sentence + 1);
	const word = head.lastIndexOf(' ', max - 2);
	return `${head.slice(0, word > 0 ? word : max - 1).replace(/[\s,;:.\-–—]+$/, '')}…`;
}
