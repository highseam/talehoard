import { json, type Handle, type RequestEvent } from '@sveltejs/kit';
import { env as privateEnv } from '$env/dynamic/private';
import { createCMSHandle } from 'highseam/server/index.js';
import cmsConfig from './cms.config';
import { installSecret, usableSecret } from '$lib/talehoard/installSecret';
import { followInBackground } from '$lib/talehoard/import/refresh';
import { getShow, stores } from '$lib/talehoard/load';
import { privately } from '$lib/talehoard/locks';
import { PREVIEW_COOKIE, readSitePreview } from '$lib/talehoard/sitePreview';
import { elsewhere } from '$lib/talehoard/url';

const cms = createCMSHandle(cmsConfig) as Handle;

/**
 * Reading the site's data directly is for people who have signed in. The CMS
 * would answer anyone with whole documents, including a published episode
 * whose release date has not come, and lists of every file there is. Pages
 * are what the public reads, and they say only what is out.
 */
function closed(event: RequestEvent): Response | null {
	if (event.locals.user) return null;
	// The route that matched, not the address typed: an address can be spelled more than one way.
	const route = event.route.id ?? '';
	if (route.startsWith('/api/') && !route.endsWith('/me') && (event.request.method === 'GET' || event.request.method === 'HEAD'))
		return json({ error: 'Sign in to read this.' }, { status: 401, headers: { 'cache-control': 'private, no-store' } });
	// The admin's pages turn visitors away in their layout, which a request for a page's data alone can ask to skip.
	if (event.isDataRequest && route.startsWith('/admin') && !/^\/admin\/(login|logout|create-first-user)/.test(route))
		return json({ type: 'redirect', location: '/admin/login' }, { headers: { 'cache-control': 'private, no-store' } });
	return null;
}

/**
 * highseam reads the session secret from the environment. Where that is
 * missing or a known placeholder (a one-click install, most likely), hand it
 * this install's own secret instead, kept in its database. See installSecret.
 */
export const handle: Handle = async ({ event, resolve }) => {
	const env = event.platform?.env;
	if (env?.DB && !usableSecret(env.CMS_SECRET)) {
		const secret = usableSecret(privateEnv.CMS_SECRET) ? privateEnv.CMS_SECRET : await installSecret(env.DB);
		// Everything else on `env` is passed through untouched: the bindings are the real ones.
		const patched = new Proxy(env, { get: (target, key) => (key === 'CMS_SECRET' ? secret : Reflect.get(target, key)) });
		event.platform = { ...event.platform, env: patched } as App.Platform;
	}
	return cms({
		event,
		resolve: async (inner, options) => {
			// A show with its own address: public reading that arrives anywhere else goes there.
			// Skipped for the admin and the API before the show is even read (see `elsewhere`).
			// Only somebody from a collection people sign in to counts as a user.
			const from = inner.locals.user?._collection;
			if (inner.locals.user && !(typeof from === 'string' && inner.locals.cms.hasCollection(from) && inner.locals.cms.collection(from).auth)) inner.locals.user = null;
			const path = inner.url.pathname;
			const refused = closed(inner);
			if (refused) return refused;
			if (inner.locals.cms && path !== '/admin' && !path.startsWith('/admin/') && !path.startsWith('/api/')) {
				const show = await getShow(stores(inner.locals, inner.platform)).catch(() => null);
				// A site that follows a show at its host looks at that feed about once an hour, after a visit.
				if (inner.request.method === 'GET') followInBackground(inner, show);
				const target = elsewhere(inner.url, inner.request.method, show?.siteAddress ?? null);
				if (target) return new Response(null, { status: 301, headers: { location: target, 'cache-control': 'public, max-age=300' } });

				const secret = inner.platform?.env?.CMS_SECRET ?? privateEnv.CMS_SECRET;
				inner.locals.preview = await readSitePreview(secret, inner.cookies.get(PREVIEW_COOKIE));
				// Nothing seen in a preview may be kept and handed to somebody else.
				if (inner.locals.preview) return privately(await resolve(inner, options));
			}
			return resolve(inner, options);
		}
	});
};
