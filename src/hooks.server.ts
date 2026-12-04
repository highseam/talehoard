import type { Handle } from '@sveltejs/kit';
import { env as privateEnv } from '$env/dynamic/private';
import { createCMSHandle } from 'highseam/server/index.js';
import cmsConfig from './cms.config';
import { installSecret, usableSecret } from '$lib/talehoard/installSecret';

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
	return cms({ event, resolve });
};
