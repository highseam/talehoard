import { redirect } from '@sveltejs/kit';
import type { Doc } from 'highseam/core/types.js';
import type { PageServerLoad } from './$types';
import { findAll, getShow, stores } from '$lib/talehoard/load';
import { utcDay } from '$lib/talehoard/stats';
import { readReport, type StatsReport } from '$lib/talehoard/statsStore';

const PERIODS = [7, 30, 90];

interface EpisodeRow {
	/** Null for an audio file no episode points at any more. */
	episodeId: string | null;
	title: string;
	publishedAt: string | null;
	downloads: number;
	allTime: number;
}

function refId(value: unknown): string | null {
	if (value && typeof value === 'object' && 'id' in value) return String((value as Doc).id);
	return typeof value === 'string' || typeof value === 'number' ? String(value) : null;
}

export const load: PageServerLoad = async ({ locals, platform, url }) => {
	// Layout and page loads run side by side, so the layout's redirect alone
	// would not stop this one from reading the numbers.
	if (!locals.user) redirect(303, `/admin/login?redirect=${encodeURIComponent(url.pathname + url.search)}`);

	const asked = Number(url.searchParams.get('days'));
	const days = PERIODS.includes(asked) ? asked : 30;
	const db = platform?.env?.DB;
	const follows = await getShow(stores(locals, platform))
		.then((show) => (show.follows ? new URL(show.feedHref).host : null))
		.catch(() => null);
	if (!db) return { available: false as const, days, periods: PERIODS, follows };

	const req = { user: locals.user };
	const [report, episodes, files] = await Promise.all([
		readReport(db, utcDay(Date.now()), days),
		// Only episodes with a file stored here can have downloads counted here.
		findAll(locals.cms, req, 'episodes', { where: { audio: { exists: true } }, sort: '-publishedAt' }).catch(() => [] as Doc[]),
		findAll(locals.cms, req, 'audio').catch(() => [] as Doc[])
	]);

	const counts = new Map(report.audio.map((row) => [row.audio, row]));
	const rows: EpisodeRow[] = [];
	const linked = new Set<string>();
	for (const doc of episodes) {
		const audio = refId(doc.audio);
		if (!audio || doc.source === 'external') continue;
		linked.add(audio);
		const count = counts.get(audio);
		rows.push({
			episodeId: String(doc.id),
			title: typeof doc.title === 'string' && doc.title ? doc.title : 'Untitled',
			publishedAt: typeof doc.publishedAt === 'string' ? doc.publishedAt : null,
			downloads: count?.downloads ?? 0,
			allTime: count?.allTime ?? 0
		});
	}
	// Downloads of files that were since swapped out or unlinked still happened.
	const filenames = new Map(files.map((doc) => [String(doc.id), typeof doc.filename === 'string' ? doc.filename : null]));
	for (const row of report.audio) {
		if (linked.has(row.audio)) continue;
		rows.push({
			episodeId: null,
			title: filenames.get(row.audio) ?? 'A deleted audio file',
			publishedAt: null,
			downloads: row.downloads,
			allTime: row.allTime
		});
	}
	rows.sort((a, b) => b.downloads - a.downloads || b.allTime - a.allTime);

	const { audio: _audio, ...rest } = report;
	return { available: true as const, days, periods: PERIODS, report: rest satisfies Omit<StatsReport, 'audio'>, rows, follows };
};
