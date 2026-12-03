import type { Handle } from '@sveltejs/kit';
import { createCMSHandle } from 'highseam/server/index.js';
import cmsConfig from './cms.config';

export const handle: Handle = createCMSHandle(cmsConfig) as Handle;
