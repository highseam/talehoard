import type { PageServerLoad } from './$types';
import { redirect } from '@sveltejs/kit';
import { aiEnv, loadAssistEpisode } from '$lib/talehoard/ai/assist';
import { roughCost, transcriber, writer } from '$lib/talehoard/ai/providers';
import { getShow, stores } from '$lib/talehoard/load';

export const load: PageServerLoad = async (event) => {
	if (!event.locals.user) {
		redirect(303, `/admin/login?redirect=${encodeURIComponent(event.url.pathname)}`);
	}
	const episode = await loadAssistEpisode(event, event.params.id);
	const env = await aiEnv(event);
	const listens = transcriber(env);
	const writes = writer(env);
	const show = await getShow(stores(event.locals, event.platform));
	return {
		episode,
		showTitle: show.title,
		// Names only: which supplier and model will be used. Keys never leave the server.
		ai: {
			transcribe: listens
				? { supplier: listens.supplier, model: listens.model, cost: roughCost(listens.model, episode.audio?.duration) }
				: null,
			write: writes ? { supplier: writes.supplier, model: writes.model } : null
		}
	};
};
