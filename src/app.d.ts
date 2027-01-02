import type { D1Database, R2Bucket } from '@cloudflare/workers-types';
import type { CMS } from 'highseam/core/cms.js';
import type { Doc } from 'highseam/core/types.js';

declare global {
	namespace App {
		interface Locals {
			cms: CMS;
			user: Doc | null;
			/** This visitor is previewing the site. Never set in the admin or for the feed. */
			preview?: import('$lib/talehoard/sitePreview').SitePreview | null;
		}
		interface PageState {
			/** The full-screen player is open. */
			nowPlaying?: boolean;
		}
		interface Platform {
			env?: {
				DB?: D1Database;
				BUCKET?: R2Bucket;
				CMS_SECRET?: string;
				/** Workers AI. Used by "Draft from audio" in the admin. */
				AI?: import('$lib/talehoard/ai/providers').AiBinding;
				/** Optional: send the AI work to OpenRouter instead. A secret, never a var. */
				OPENROUTER_API_KEY?: string;
				OPENROUTER_BASE_URL?: string;
				AI_TRANSCRIBE_MODEL?: string;
				AI_TEXT_MODEL?: string;
			};
		}
	}
}

export {};
