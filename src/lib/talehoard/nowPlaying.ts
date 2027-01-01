/**
 * Opening and closing the full-screen player. It is a step in the browser's
 * history, so a phone's back button or gesture closes it, as people expect.
 */
import { pushState } from '$app/navigation';
import { page } from '$app/state';

export function openNowPlaying(): void {
	if (!page.state.nowPlaying) pushState('', { ...page.state, nowPlaying: true });
}

export function closeNowPlaying(): void {
	if (page.state.nowPlaying) history.back();
}
