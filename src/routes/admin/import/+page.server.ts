import type { PageServerLoad } from './$types';
import { isBlankShow } from '$lib/talehoard/import/server';

export const load: PageServerLoad = async ({ locals }) => {
	const req = { user: locals.user };
	const [show, episodes] = await Promise.all([
		locals.cms.findGlobal(req, 'show', { depth: 0 }),
		locals.cms.find(req, 'episodes', { limit: 1 }, { depth: 0 }).catch(() => ({ totalDocs: 0 }))
	]);
	return {
		showTitle: typeof show.title === 'string' ? show.title : '',
		/** Still the show as first installed: an import should fill it in. */
		blankShow: isBlankShow(show),
		importedFrom: typeof show.importedFrom === 'string' ? show.importedFrom : '',
		episodeCount: episodes.totalDocs
	};
};
