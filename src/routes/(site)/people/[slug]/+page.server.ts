import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getPerson, listPersonEpisodes, stores, toPlayerEpisode } from '$lib/talehoard/load';

/** A host's or guest's page: who they are and the episodes they are on. */
export const load: PageServerLoad = async ({ locals, platform, params, parent }) => {
	const { show } = await parent();
	const st = stores(locals, platform);
	const person = await getPerson(st, params.slug);
	if (!person) error(404, 'Person not found');
	const credits = await listPersonEpisodes(st, person.id);
	return {
		person,
		hosting: credits.filter((credit) => credit.as === 'host').length,
		episodes: credits.map(({ episode }) => ({ episode, playable: toPlayerEpisode(episode, show) }))
	};
};
