import type { PageServerLoad } from './$types';
import { getShow, listEpisodes, stores } from '$lib/talehoard/load';
import { shiftDay, utcDay } from '$lib/talehoard/stats';
import { readTotal } from '$lib/talehoard/statsStore';
import { isFreeAddress, isLocalHost } from '$lib/talehoard/url';

interface Step {
	label: string;
	/** Why it matters, in a few words. */
	hint: string;
	href: string;
	done: boolean;
}

export const load: PageServerLoad = async ({ locals, platform, url }) => {
	const cms = locals.cms;
	const req = { user: locals.user };

	const counts: Record<string, number> = {};
	for (const col of cms.collections) {
		if (col.admin?.hidden) continue;
		try {
			const { totalDocs } = await cms.find(req, col.slug, { limit: 1 });
			counts[col.slug] = totalDocs;
		} catch {
			counts[col.slug] = -1; // no read access
		}
	}

	const st = stores(locals, platform);
	const [show, live, drafts, recent] = await Promise.all([
		getShow(st),
		// What the public and the feed can see right now.
		listEpisodes(st, { limit: 100 }),
		cms.find(req, 'episodes', { where: { _status: { equals: 'draft' } }, limit: 1 }).catch(() => ({ totalDocs: 0 })),
		cms.find(req, 'episodes', { sort: '-updatedAt', limit: 5 }, { depth: 0 }).catch(() => ({ docs: [] }))
	]);

	// Downloads in the last seven days, today included. Null when there is nowhere to count them.
	const db = platform?.env?.DB;
	const today = utcDay(Date.now());
	const downloads = db ? await readTotal(db, shiftDay(today, -6), today).catch(() => null) : null;

	// Exact while the whole list fits in one read; past that, the count of published episodes stands in.
	const loaded = live.episodes.filter((episode) => episode.source === 'hosted' && episode.audio).length;
	const inFeed = live.hasNextPage ? Math.max(loaded, live.totalDocs) : loaded;
	const settings = '/admin/globals/show';

	// What Apple Podcasts and Spotify need before they will list a show.
	const steps: Step[] = [
		{
			label: 'Name and describe the show',
			hint: 'Shown in every podcast app',
			href: settings,
			done: show.title !== 'My podcast' && show.description.length > 0
		},
		{ label: 'Add artwork', hint: 'Square, 1400 to 3000 pixels', href: settings, done: show.artworkUrl !== null },
		{ label: 'Choose a category', hint: 'Where directories file the show', href: settings, done: show.category !== null },
		{
			label: 'Add an owner email',
			hint: 'Directories use it to confirm the show is yours',
			href: settings,
			done: show.ownerEmail !== null
		},
		{
			label: 'Publish an episode with audio',
			hint: 'A feed needs at least one',
			href: '/admin/episodes/create',
			done: inFeed > 0
		}
	];

	return {
		counts,
		show: { title: show.title, artworkUrl: show.artworkUrl },
		feedUrl: `${show.siteAddress ?? url.origin}/feed.xml`,
		/** The show stays at its host and this site follows that feed: there is no feed here to submit anywhere. */
		follows: show.follows ? { feed: show.feedHref, host: new URL(show.feedHref).host } : null,
		address: {
			/** Where this admin is being used right now. */
			here: url.origin,
			/** The show's own address, once it has one. */
			own: show.siteAddress,
			/** Here is a domain of the owner's and the show has no address yet: offer to make it the one. */
			canAdopt: !show.siteAddress && !isFreeAddress(url.hostname) && !isLocalHost(url.hostname),
			/** Still on the free address, with none of its own. */
			free: !show.siteAddress && isFreeAddress(url.hostname)
		},
		hidden: show.hidden,
		needsTimeZone: !show.timeZoneSet,
		steps,
		ready: steps.every((step) => step.done),
		episodes: { live: live.episodes.length, inFeed, drafts: drafts.totalDocs },
		downloads,
		recent: recent.docs.map((doc) => ({
			id: String(doc.id),
			title: typeof doc.title === 'string' && doc.title ? doc.title : 'Untitled',
			status: doc._status === 'published' ? 'Published' : 'Draft',
			updatedAt: typeof doc.updatedAt === 'string' ? doc.updatedAt : null
		}))
	};
};
