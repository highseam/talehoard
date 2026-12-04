/**
 * The gate for the admin's own endpoints (the ones Talehoard adds beside
 * highseam's): someone must be logged in, and anything that changes data
 * must come from the admin's own pages. These endpoints take JSON or raw
 * bytes, which SvelteKit's form-post protection does not cover.
 */
import { error, type RequestEvent } from '@sveltejs/kit';
import type { Doc } from 'highseam/core/types.js';
import { isSameSite } from './stats';

export function requireEditor(event: RequestEvent): Doc {
	const user = event.locals.user;
	if (!user) error(401, 'Log in to the admin first.');
	if (event.request.method !== 'GET' && !isSameSite(event.request.headers, event.url.origin)) {
		error(403, 'This can only be done from the admin.');
	}
	return user;
}
