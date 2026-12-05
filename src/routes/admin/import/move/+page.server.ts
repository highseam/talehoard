import type { PageServerLoad } from './$types';
import { refId } from '$lib/talehoard/import/move';
import { siteOrigin } from '$lib/talehoard/url';

export const load: PageServerLoad = async ({ locals, platform, url }) => {
	const show = await locals.cms.findGlobal({ user: locals.user }, 'show', { depth: 0 });
	return {
		showTitle: typeof show.title === 'string' ? show.title : '',
		importedFrom: typeof show.importedFrom === 'string' ? show.importedFrom : '',
		feedUrl: `${siteOrigin(show.siteAddress) ?? url.origin}/feed.xml`,
		moved: show.moved === true,
		locked: show.locked === true,
		/** Show artwork is still at its old address. */
		artworkElsewhere: !refId(show.artwork) && typeof show.artworkUrl === 'string' && show.artworkUrl !== '',
		/** Without the bucket there is nowhere to copy audio to. */
		storage: Boolean(platform?.env?.BUCKET)
	};
};
