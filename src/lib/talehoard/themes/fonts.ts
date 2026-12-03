/**
 * The one font file each theme needs for first paint, so the layout can
 * preload it and text does not flash in a fallback face. Vite gives these
 * the same hashed URLs the theme's CSS points at.
 */
import signal from '@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2?url';
import longform from '@fontsource-variable/newsreader/files/newsreader-latin-wght-normal.woff2?url';
import marquee from '@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2?url';
import type { ThemeName } from '../themes';

export const FONT_PRELOAD: Partial<Record<ThemeName, string>> = { signal, longform, marquee };
