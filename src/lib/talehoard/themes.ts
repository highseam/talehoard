/** The bundled themes and the helpers that turn show settings into attributes and inline tokens. */

export const THEMES = [
	{ value: 'signal', label: 'Signal: clean sans, one accent colour (default)' },
	{ value: 'plain', label: 'Plain: system fonts, black and white, a base to build on' },
	{ value: 'longform', label: 'Longform: serif, for narrative and interview shows' },
	{ value: 'marquee', label: 'Marquee: big condensed titles, best in dark' }
] as const;

export type ThemeName = (typeof THEMES)[number]['value'];
export const DEFAULT_THEME: ThemeName = 'signal';

export const SCHEMES = [
	{ value: 'auto', label: "Auto: follow the visitor's device" },
	{ value: 'light', label: 'Light' },
	{ value: 'dark', label: 'Dark' }
] as const;

export type SchemeName = (typeof SCHEMES)[number]['value'];

export function themeName(value: unknown): ThemeName {
	return THEMES.some((t) => t.value === value) ? (value as ThemeName) : DEFAULT_THEME;
}

export function schemeName(value: unknown): SchemeName {
	return SCHEMES.some((s) => s.value === value) ? (value as SchemeName) : 'auto';
}

/** "#e10" or "e3120b" → "#ee1100" / "#e3120b". Null for anything that is not a hex colour. */
export function parseHex(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim());
	if (!match) return null;
	const hex = match[1].length === 3 ? [...match[1]].map((c) => c + c).join('') : match[1];
	return `#${hex.toLowerCase()}`;
}

/** WCAG relative luminance of a #rrggbb colour, 0 (black) to 1 (white). */
export function luminance(hex: string): number {
	const channel = (offset: number) => {
		const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
		return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** Black or white, whichever reads better on the given colour. */
export function readableOn(hex: string): '#000000' | '#ffffff' {
	const l = luminance(hex);
	// Contrast with white is 1.05 / (l + 0.05); with black, (l + 0.05) / 0.05.
	return 1.05 / (l + 0.05) >= (l + 0.05) / 0.05 ? '#ffffff' : '#000000';
}

/**
 * Inline custom properties for a show's own accent colour, or an empty
 * string to leave the theme's accent alone. Safe to put in a style attribute:
 * the only interpolated values are validated hex colours.
 */
export function accentStyle(accent: string | null): string {
	const hex = parseHex(accent);
	if (!hex) return '';
	return `--th-accent:${hex};--th-on-accent:${readableOn(hex)};--th-player-accent:${hex}`;
}
