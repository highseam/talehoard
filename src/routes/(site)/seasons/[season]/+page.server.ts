import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getStory, stores } from '$lib/talehoard/load';

/** One season of a show told in order, or its bonus episodes (/seasons/bonus). */
export const load: PageServerLoad = async ({ locals, platform, params, parent }) => {
	const { show } = await parent();
	const story = show.order === 'story' ? await getStory(stores(locals, platform), params.season) : null;
	if (!story?.current) error(404, 'Season not found');
	return { story, current: story.current };
};
