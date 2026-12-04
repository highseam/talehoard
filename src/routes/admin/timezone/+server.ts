import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireEditor } from '$lib/talehoard/editor';
import { saveShow } from '$lib/talehoard/import/move';
import { getShow, stores } from '$lib/talehoard/load';
import { validZone } from '$lib/talehoard/time';

/**
 * POST /admin/timezone — the browser offering its time zone for a show that
 * has none yet. A zone that is already set is never replaced this way: after
 * the first time it is changed only in Show settings.
 * Body: { zone }, an IANA name such as "Australia/Melbourne".
 */
export const POST: RequestHandler = async (event) => {
	requireEditor(event);
	const body = (await event.request.json().catch(() => ({}))) as Record<string, unknown>;
	const zone = typeof body.zone === 'string' ? body.zone.trim() : '';
	const show = await getShow(stores(event.locals, event.platform));
	if (show.timeZoneSet || !validZone(zone)) return json({ timeZone: show.timeZone, saved: false });
	await saveShow(event, { timeZone: zone });
	return json({ timeZone: zone, saved: true });
};
