import type { LayoutServerLoad } from './$types';
import { getShow, stores } from '$lib/talehoard/load';

export const load: LayoutServerLoad = async ({ locals, platform, url }) => {
	return { show: await getShow(stores(locals, platform)), origin: url.origin };
};
