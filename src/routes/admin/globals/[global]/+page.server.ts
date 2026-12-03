import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { toClientGlobal } from 'highseam/admin/client.js';
import { formToData } from 'highseam/admin/form.js';
import { loadRelOptions } from 'highseam/admin/server.js';
import { APIError, ValidationError } from 'highseam/core/types.js';

export const load: PageServerLoad = async ({ locals, params }) => {
	const { cms, user } = locals;
	if (!cms.hasGlobal(params.global)) error(404, 'Unknown global');
	const g = cms.global(params.global);

	try {
		const doc = await cms.findGlobal({ user }, params.global, { depth: 0 });
		return {
			global: toClientGlobal(g),
			doc,
			relOptions: await loadRelOptions(cms, { user }, { slug: g.slug, fields: g.fields })
		};
	} catch (err) {
		if (err instanceof APIError) error(err.status, err.message);
		throw err;
	}
};

export const actions: Actions = {
	default: async ({ request, locals, params }) => {
		const { cms, user } = locals;
		if (!cms.hasGlobal(params.global)) error(404, 'Unknown global');
		const g = cms.global(params.global);
		const data = formToData(await request.formData(), { slug: g.slug, fields: g.fields });

		try {
			await cms.updateGlobal({ user }, params.global, data);
			return { saved: true };
		} catch (err) {
			if (err instanceof ValidationError) return fail(err.status, { errors: err.errors });
			if (err instanceof APIError) return fail(err.status, { message: err.message });
			throw err;
		}
	}
};
