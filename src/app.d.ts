import type { D1Database, R2Bucket } from '@cloudflare/workers-types';
import type { CMS } from 'highseam/core/cms.js';
import type { Doc } from 'highseam/core/types.js';

declare global {
	namespace App {
		interface Locals {
			cms: CMS;
			user: Doc | null;
		}
		interface Platform {
			env?: {
				DB?: D1Database;
				BUCKET?: R2Bucket;
				CMS_SECRET?: string;
			};
		}
	}
}

export {};
