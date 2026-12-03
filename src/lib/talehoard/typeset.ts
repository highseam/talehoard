/**
 * Typographic quotes for text typed with straight ones. Applied to display
 * text (titles, excerpts, transcripts) on the way out of the CMS, so editors
 * can type plainly and the site still reads as typeset.
 *
 * Never applied to slugs, URLs, GUIDs or anything machines compare.
 */

const BEFORE_OPENING = '(^|[\\s(\\[{\\u2014\\u2013\\u201c\\u2018-])';

export function smartQuotes(text: string): string {
	if (!text || !/['"]/.test(text)) return text;
	return (
		text
			// Decades and clipped years: '90s, '96.
			.replace(new RegExp(`${BEFORE_OPENING}'(?=\\d{2}s?\\b)`, 'g'), '$1’')
			// Opening double quote: at the start, or after a space or bracket.
			.replace(new RegExp(`${BEFORE_OPENING}"(?=\\S)`, 'g'), '$1“')
			.replace(/"/g, '”')
			// Opening single quote, same positions. Everything left is an apostrophe or a closing quote.
			.replace(new RegExp(`${BEFORE_OPENING}'(?=\\S)`, 'g'), '$1‘')
			.replace(/'/g, '’')
	);
}
