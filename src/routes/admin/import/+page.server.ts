import type { PageServerLoad } from './$types';
import { readReport } from '$lib/talehoard/import/refresh';
import { isBlankShow } from '$lib/talehoard/import/server';
import { getShow, stores } from '$lib/talehoard/load';

export const load: PageServerLoad = async ({ locals, platform }) => {
	const req = { user: locals.user };
	const [show, episodes, view] = await Promise.all([
		locals.cms.findGlobal(req, 'show', { depth: 0 }),
		locals.cms.find(req, 'episodes', { limit: 1 }, { depth: 0 }).catch(() => ({ totalDocs: 0 })),
		getShow(stores(locals, platform))
	]);
	const db = platform?.env?.DB;
	const report = db ? await readReport(db) : null;
	return {
		showTitle: typeof show.title === 'string' ? show.title : '',
		/** Still the show as first installed: an import should fill it in. */
		blankShow: isBlankShow(show),
		importedFrom: typeof show.importedFrom === 'string' ? show.importedFrom : '',
		episodeCount: episodes.totalDocs,
		/** The show stays at its host and this site follows that feed. */
		follows: view.follows,
		hidden: view.hidden,
		/** How the last look at the feed went, by the site itself or by someone pressing Check now. */
		lastCheck: report
			? {
					ok: report.ok,
					message: report.message,
					when: new Intl.DateTimeFormat(view.language, { dateStyle: 'medium', timeStyle: 'short', timeZone: view.timeZone }).format(new Date(report.at))
				}
			: null
	};
};
