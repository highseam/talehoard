/**
 * Tells the site when someone has really listened. The site's own player
 * counts the seconds it plays and, once a minute has been heard, reports the
 * play once. Server side this is what turns a play on the site into a
 * download (see the POST handler of the audio route).
 *
 * Seconds are counted from how far playback moved between ticks, so pausing,
 * buffering and seeking do not add to the total.
 */

/** A jump bigger than this between two ticks is a seek, not playback. */
const MAX_STEP_SECONDS = 2;

export class ListenMeter {
	private last: number | null = null;
	private heard = 0;
	private done = false;

	constructor(private readonly report: () => void) {}

	/** Call on every timeupdate with the element's position and length. */
	tick(currentTime: number, duration: number): void {
		if (this.done) return;
		if (this.last !== null) {
			const step = currentTime - this.last;
			if (step > 0 && step <= MAX_STEP_SECONDS) this.heard += step;
		}
		this.last = currentTime;
		// A minute, or nearly all of a file shorter than that.
		const needed = Number.isFinite(duration) && duration > 0 ? Math.min(60, duration * 0.9) : 60;
		if (this.heard >= needed) {
			this.done = true;
			this.report();
		}
	}
}

// One report per file per page session is plenty: the server counts a
// listener once per file per day whatever arrives.
const reported = new Set<string>();

/**
 * A meter for an audio URL on this site, or null when there is nothing to
 * report: it was reported already, or the audio is at another host, which
 * counts its own plays and would not know what to do with ours.
 */
export function listenMeter(audioUrl: string): ListenMeter | null {
	if (!audioUrl.startsWith('/audio/') || reported.has(audioUrl)) return null;
	return new ListenMeter(() => {
		reported.add(audioUrl);
		// keepalive lets the report finish if the page is closed right after.
		fetch(audioUrl, { method: 'POST', keepalive: true }).catch(() => reported.delete(audioUrl));
	});
}
