import { fail, redirect } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import type { Actions, PageServerLoad } from './$types';
import { getShow, stores, unreleased } from '$lib/talehoard/load';
import { LINK_DAYS, PREVIEW_COOKIE, PREVIEW_HOURS, readSitePreview, signSitePreview } from '$lib/talehoard/sitePreview';
import { dayIn, dayStart, daysUntil, releaseText, soonText } from '$lib/talehoard/time';

const secretOf = (platform: App.Platform | undefined) => platform?.env?.CMS_SECRET ?? env.CMS_SECRET;
const filled = (value: unknown) => (Array.isArray(value) ? value.length > 0 : Boolean(value));

/** What is waiting to come out, and the ways to see it in place first. */
export const load: PageServerLoad = async ({ locals, platform, cookies }) => {
	if (!locals.user) redirect(303, '/admin/login?redirect=/admin/preview');
	const show = await getShow(stores(locals, platform));
	const now = Date.now();
	const waiting = await unreleased(locals.cms, show.timeZone, now);
	const current = await readSitePreview(secretOf(platform), cookies.get(PREVIEW_COOKIE));
	return {
		previewing: current !== null,
		today: dayIn(show.timeZone),
		zone: show.timeZone,
		linkDays: LINK_DAYS,
		waiting: waiting
			.sort((a, b) => a.opens - b.opens || String(a.doc.title).localeCompare(String(b.doc.title)))
			.map(({ doc, opens }) => {
				const dated = Number.isFinite(opens);
				const iso = dated ? new Date(opens).toISOString() : '';
				return {
					id: String(doc.id),
					title: typeof doc.title === 'string' && doc.title ? doc.title : 'Untitled',
					/** Null for a draft: it will not come out by itself. */
					out: dated ? releaseText(iso, show.language, show.timeZone) : null,
					soon: dated ? soonText(daysUntil(iso, show.timeZone, now)) : '',
					day: dated ? dayIn(show.timeZone, new Date(opens)) : null,
					announced: dated && doc.teaser === true,
					// What an episode would be missed without, while there is still time.
					missing: [
						!filled(doc.audio) && !filled(doc.audioUrl) ? 'audio' : '',
						!filled(doc.excerpt) ? 'excerpt' : '',
						!filled(doc.transcript) ? 'transcript' : ''
					].filter(Boolean)
				};
			})
	};
};

/** The moment asked for: null for everything, or the end of the day given, by which whatever is due that day is out. */
function asked(form: FormData, zone: string): number | null | undefined {
	if (form.get('show') !== 'day') return null;
	const day = String(form.get('day') ?? '');
	if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day))) return undefined;
	const next = new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
	return dayStart(next, zone).getTime() - 60_000;
}

export const actions: Actions = {
	start: async ({ request, locals, platform, cookies, url }) => {
		if (!locals.user) redirect(303, '/admin/login');
		const secret = secretOf(platform);
		const at = asked(await request.formData(), (await getShow(stores(locals, platform))).timeZone);
		if (at === undefined) return fail(400, { message: 'Choose a day.' });
		if (!secret) return fail(500, { message: 'This site has no secret to sign a preview with.' });
		const pass = await signSitePreview(secret, { at }, PREVIEW_HOURS * 3600);
		cookies.set(PREVIEW_COOKIE, pass, { path: '/', httpOnly: true, sameSite: 'lax', secure: url.protocol === 'https:', maxAge: PREVIEW_HOURS * 3600 });
		redirect(303, '/');
	},
	link: async ({ request, locals, platform, url }) => {
		if (!locals.user) redirect(303, '/admin/login');
		const secret = secretOf(platform);
		const show = await getShow(stores(locals, platform));
		const at = asked(await request.formData(), show.timeZone);
		if (at === undefined) return fail(400, { message: 'Choose a day.' });
		if (!secret) return fail(500, { message: 'This site has no secret to sign a preview with.' });
		return { link: `${show.siteAddress ?? url.origin}/preview?pass=${await signSitePreview(secret, { at }, LINK_DAYS * 86_400)}` };
	}
};
