import type { Handle } from '@sveltejs/kit';
import { env as privateEnv } from '$env/dynamic/private';
import { createCMSHandle } from 'highseam/server/index.js';
import cmsConfig from './cms.config';
import { installSecret, usableSecret } from '$lib/talehoard/installSecret';
import { followInBackground } from '$lib/talehoard/import/refresh';
import { getShow, stores } from '$lib/talehoard/load';
import { elsewhere } from '$lib/talehoard/url';

const cms = createCMSHandle(cmsConfig) as Handle;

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
			const path = inner.url.pathname;
			if (inner.locals.cms && path !== '/admin' && !path.startsWith('/admin/') && !path.startsWith('/api/')) {
				const show = await getShow(stores(inner.locals, inner.platform)).catch(() => null);
				// A site that follows a show at its host looks at that feed about once an hour, after a visit.
				if (inner.request.method === 'GET') followInBackground(inner, show);
				const target = elsewhere(inner.url, inner.request.method, show?.siteAddress ?? null);
				if (target) return new Response(null, { status: 301, headers: { location: target, 'cache-control': 'public, max-age=300' } });
			}
			return resolve(inner, options);
		}
	});
};
