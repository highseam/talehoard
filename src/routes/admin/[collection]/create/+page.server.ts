import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { toClientCollection } from 'highseam/admin/client.js';
import { formToData } from 'highseam/admin/form.js';
import { loadRelOptions } from 'highseam/admin/server.js';
import { APIError, ValidationError } from 'highseam/core/types.js';
import { getShow, stores } from '$lib/talehoard/load';
import { STARTERS, starterPage } from '$lib/talehoard/pages';
import { dayIn } from '$lib/talehoard/time';

/** A release date left empty means today, as a day in the show's time zone. */
async function today(locals: App.Locals, platform: App.Platform | undefined): Promise<string> {
	const show = await getShow(stores(locals, platform));
	return `${dayIn(show.timeZone)}T00:00:00.000Z`;
}

export const load: PageServerLoad = async ({ locals, params, platform, url }) => {
	const { cms, user } = locals;
	if (!cms.hasCollection(params.collection)) error(404, 'Unknown collection');
	const col = cms.collection(params.collection);
	// What a field will be saved as if left alone, shown in the form instead of a dash.
	const defaults: Record<string, unknown> = {};
	for (const field of col.fields) {
		const value = (field as { defaultValue?: unknown }).defaultValue;
		if ('name' in field && value !== undefined && typeof value !== 'function') defaults[field.name] = value;
	}
	if (params.collection === 'episodes') defaults.publishedAt = await today(locals, platform);
	// A page can start filled in from what the show already says about itself.
	const isPage = params.collection === 'pages';
	const start = isPage ? url.searchParams.get('start') : null;
	if (start) Object.assign(defaults, starterPage(start, await getShow(stores(locals, platform))));
	return {
		defaults,
		start,
		starters: isPage ? STARTERS.map(({ value, label }) => ({ value, label })) : [],
		collection: toClientCollection(col),
		relOptions: await loadRelOptions(cms, { user }, col)
	};
};

async function create(
	{ request, locals, params, platform }: Parameters<NonNullable<Actions[string]>>[0],
	draft: boolean
) {
	const { cms, user } = locals;
	if (!cms.hasCollection(params.collection!)) error(404, 'Unknown collection');
	const col = cms.collection(params.collection!);
	const form = await request.formData();
	const data = formToData(form, col);
	if (params.collection === 'episodes' && !data.publishedAt) data.publishedAt = await today(locals, platform);

	try {
		const doc = await cms.create({ user }, params.collection!, data, { draft });
		redirect(303, `/admin/${params.collection}/${doc.id}?created=1`);
	} catch (err) {
		if (err instanceof ValidationError)
			return fail(err.status, { errors: err.errors, values: jsonSafe(data) });
		if (err instanceof APIError)
			return fail(err.status, { message: err.message, values: jsonSafe(data) });
		throw err;
	}
}

// Note: SvelteKit forbids mixing `default` with named actions, so both are named.
export const actions: Actions = {
	create: (event) => create(event, false),
	draft: (event) => create(event, true)
};

function jsonSafe(data: Record<string, unknown>): Record<string, unknown> {
	return JSON.parse(JSON.stringify(data));
}
