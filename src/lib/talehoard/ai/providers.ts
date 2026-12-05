/**
 * Where the AI work is sent. Two suppliers, both on the site owner's own
 * account, and nothing is called until someone presses a button in the admin:
 *
 *   Workers AI   the `AI` binding in wrangler.toml. No key to manage.
 *   OpenRouter   an OPENROUTER_API_KEY secret. Any model OpenRouter carries.
 *
 * Which one does a job is decided by the model id. Ids that start with `@cf/`
 * are Workers AI; anything else goes to OpenRouter. With no model named:
 * transcription uses Workers AI when it is bound (it returns timed segments),
 * and writing uses OpenRouter when a key is set, since that is why someone
 * adds one.
 *
 * The OpenRouter key comes from the Worker's environment (`wrangler secret
 * put`, or `.dev.vars` locally) or, where that is unset, from the connection
 * made in the admin (see connection.ts). Either way it stays on the server.
 */

/** The part of the Workers AI binding that is used here. */
export interface AiBinding {
	run(model: string, input: Record<string, unknown>): Promise<unknown>;
}

export interface AiEnv {
	AI?: AiBinding;
	OPENROUTER_API_KEY?: string;
	/** Another OpenAI-compatible endpoint, such as an AI Gateway URL. */
	OPENROUTER_BASE_URL?: string;
	AI_TRANSCRIBE_MODEL?: string;
	AI_TEXT_MODEL?: string;
}

export const DEFAULTS = {
	workersTranscribe: '@cf/openai/whisper-large-v3-turbo',
	workersText: '@cf/zai-org/glm-4.7-flash',
	openRouterTranscribe: 'openai/whisper-large-v3',
	openRouterText: 'openrouter/auto',
	openRouterBase: 'https://openrouter.ai/api/v1'
} as const;

/**
 * What a minute of audio costs to transcribe, in US dollars, where the
 * supplier lists a flat price. Used for a rough "about N cents" before a run,
 * never for billing. Read from Cloudflare's model page on 5 Dec 2026.
 */
export const LISTED_PER_AUDIO_MINUTE: Record<string, number> = {
	'@cf/openai/whisper-large-v3-turbo': 0.000513
};

/** A rough cost for `seconds` of audio on `model`, in US dollars, or null when no price is known. */
export function roughCost(model: string, seconds: number | null | undefined): number | null {
	const rate = LISTED_PER_AUDIO_MINUTE[model];
	return rate && seconds && seconds > 0 ? (seconds / 60) * rate : null;
}

export interface TimedText {
	/** Seconds from the start of the piece that was sent. */
	start: number;
	end: number;
	text: string;
}

export interface Transcription {
	text: string;
	/** Null when the supplier returned text only. */
	segments: TimedText[] | null;
}

export interface Transcriber {
	supplier: 'Workers AI' | 'OpenRouter';
	model: string;
	/** `mp3` is a self-contained piece of MP3 audio. */
	transcribe(mp3: Uint8Array, options?: { prompt?: string; language?: string }): Promise<Transcription>;
}

export interface ChatMessage {
	role: 'system' | 'user';
	content: string;
}

export interface Writer {
	supplier: 'Workers AI' | 'OpenRouter';
	model: string;
	/** Returns the model's reply as text. `schema` asks for JSON of that shape where supported. */
	complete(messages: ChatMessage[], schema?: Record<string, unknown>): Promise<string>;
}

/** An AI call that failed, with a message fit to show in the admin. */
export class AiError extends Error {}

const isWorkersModel = (model: string) => model.startsWith('@cf/') || model.startsWith('@hf/');

function clean(value: string | undefined): string | undefined {
	const trimmed = value?.trim();
	return trimmed ? trimmed : undefined;
}

export function toBase64(bytes: Uint8Array): string {
	let binary = '';
	for (let i = 0; i < bytes.length; i += 0x8000) {
		binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	}
	return btoa(binary);
}

function asSegments(value: unknown): TimedText[] | null {
	if (!Array.isArray(value)) return null;
	const segments: TimedText[] = [];
	for (const item of value) {
		if (!item || typeof item !== 'object') continue;
		const { start, end, text } = item as Record<string, unknown>;
		if (typeof start !== 'number' || typeof text !== 'string' || !text.trim()) continue;
		segments.push({ start, end: typeof end === 'number' ? end : start, text });
	}
	return segments.length ? segments : null;
}

function describe(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}

// --- Workers AI -----------------------------------------------------------

/**
 * Workers AI has no local stand-in. Under plain `pnpm dev` and `pnpm preview`
 * the binding exists but refuses every call; say what to do about it.
 */
function workersFailure(err: unknown, doing: string, modelVar: string, example: string): AiError {
	const message = describe(err);
	if (/run remotely|not supported/i.test(message)) {
		return new AiError(
			`Workers AI is switched off in local development. Run \`wrangler login\` once and start the site with \`pnpm dev:ai\`. Or put OPENROUTER_API_KEY and ${modelVar}=${example} in .dev.vars to use OpenRouter here.`
		);
	}
	return new AiError(`Workers AI ${doing}: ${message}`);
}

function workersTranscriber(ai: AiBinding, model: string): Transcriber {
	return {
		supplier: 'Workers AI',
		model,
		async transcribe(mp3, options = {}) {
			let out: unknown;
			try {
				out = await ai.run(model, {
					audio: toBase64(mp3),
					...(options.language ? { language: options.language } : {}),
					...(options.prompt ? { initial_prompt: options.prompt } : {})
				});
			} catch (err) {
				throw workersFailure(err, 'could not transcribe this part', 'AI_TRANSCRIBE_MODEL', DEFAULTS.openRouterTranscribe);
			}
			const result = (out ?? {}) as Record<string, unknown>;
			return { text: typeof result.text === 'string' ? result.text : '', segments: asSegments(result.segments) };
		}
	};
}

/** Text from either reply shape Workers AI models use. */
export function workersReplyText(out: unknown): string {
	if (typeof out === 'string') return out;
	const result = (out ?? {}) as Record<string, unknown>;
	if (typeof result.response === 'string') return result.response;
	if (result.response && typeof result.response === 'object') return JSON.stringify(result.response);
	const choices = result.choices;
	if (Array.isArray(choices) && choices[0] && typeof choices[0] === 'object') {
		const message = (choices[0] as Record<string, unknown>).message as Record<string, unknown> | undefined;
		if (typeof message?.content === 'string') return message.content;
	}
	return '';
}

function workersWriter(ai: AiBinding, model: string): Writer {
	return {
		supplier: 'Workers AI',
		model,
		async complete(messages, schema) {
			const base = { messages, max_tokens: 4096, temperature: 0.4 };
			try {
				if (schema) {
					try {
						const reply = workersReplyText(
							await ai.run(model, { ...base, response_format: { type: 'json_schema', json_schema: schema } })
						);
						if (reply.trim()) return reply;
					} catch {
						// Not every model takes a schema. Ask again in plain words; the
						// prompt already says to answer in JSON.
					}
				}
				return workersReplyText(await ai.run(model, base));
			} catch (err) {
				throw workersFailure(err, 'did not answer', 'AI_TEXT_MODEL', DEFAULTS.openRouterText);
			}
		}
	};
}

// --- OpenRouter (or any endpoint that speaks the same API) ----------------

async function openRouterPost(env: AiEnv, path: string, body: unknown): Promise<Response> {
	const base = (clean(env.OPENROUTER_BASE_URL) ?? DEFAULTS.openRouterBase).replace(/\/+$/, '');
	try {
		return await fetch(`${base}${path}`, {
			method: 'POST',
			headers: {
				authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
				'content-type': 'application/json',
				'x-title': 'Talehoard'
			},
			body: JSON.stringify(body)
		});
	} catch (err) {
		throw new AiError(`OpenRouter could not be reached: ${describe(err)}`);
	}
}

/** The supplier's own error message, without anything that could hold a key. */
async function openRouterFailure(response: Response): Promise<AiError> {
	let detail = '';
	try {
		const body = (await response.json()) as { error?: { message?: unknown } };
		if (typeof body.error?.message === 'string') detail = `: ${body.error.message.slice(0, 300)}`;
	} catch {
		// no readable body
	}
	const hint = response.status === 401 ? ' Check the key: AI connection in the admin, or the OPENROUTER_API_KEY secret.' : '';
	return new AiError(`OpenRouter answered ${response.status}${detail}.${hint}`);
}

function openRouterTranscriber(env: AiEnv, model: string): Transcriber {
	return {
		supplier: 'OpenRouter',
		model,
		async transcribe(mp3, options = {}) {
			const body = {
				model,
				input_audio: { data: toBase64(mp3), format: 'mp3' },
				...(options.language ? { language: options.language } : {}),
				...(options.prompt ? { prompt: options.prompt } : {})
			};
			// Timed segments are asked for first. Some models only return plain text.
			let response = await openRouterPost(env, '/audio/transcriptions', {
				...body,
				response_format: 'verbose_json',
				timestamp_granularities: ['segment']
			});
			if (response.status === 400) response = await openRouterPost(env, '/audio/transcriptions', body);
			if (!response.ok) throw await openRouterFailure(response);
			const result = (await response.json()) as Record<string, unknown>;
			return { text: typeof result.text === 'string' ? result.text : '', segments: asSegments(result.segments) };
		}
	};
}

function openRouterWriter(env: AiEnv, model: string): Writer {
	return {
		supplier: 'OpenRouter',
		model,
		async complete(messages, schema) {
			const body = { model, messages, max_tokens: 4096, temperature: 0.4 };
			let response = await openRouterPost(
				env,
				'/chat/completions',
				schema ? { ...body, response_format: { type: 'json_object' } } : body
			);
			// A model without JSON mode refuses the request; the prompt asks for JSON anyway.
			if (schema && response.status === 400) response = await openRouterPost(env, '/chat/completions', body);
			if (!response.ok) throw await openRouterFailure(response);
			const result = (await response.json()) as { choices?: { message?: { content?: unknown } }[] };
			const content = result.choices?.[0]?.message?.content;
			return typeof content === 'string' ? content : '';
		}
	};
}

// --- Choosing --------------------------------------------------------------

/** Who transcribes, or null when nothing is set up for it. */
export function transcriber(env: AiEnv | undefined): Transcriber | null {
	if (!env) return null;
	const key = clean(env.OPENROUTER_API_KEY);
	const named = clean(env.AI_TRANSCRIBE_MODEL);
	if (named) {
		if (isWorkersModel(named)) return env.AI ? workersTranscriber(env.AI, named) : null;
		return key ? openRouterTranscriber(env, named) : null;
	}
	if (env.AI) return workersTranscriber(env.AI, DEFAULTS.workersTranscribe);
	return key ? openRouterTranscriber(env, DEFAULTS.openRouterTranscribe) : null;
}

/** Who writes titles, descriptions and chapters, or null when nothing is set up for it. */
export function writer(env: AiEnv | undefined): Writer | null {
	if (!env) return null;
	const key = clean(env.OPENROUTER_API_KEY);
	const named = clean(env.AI_TEXT_MODEL);
	if (named) {
		if (isWorkersModel(named)) return env.AI ? workersWriter(env.AI, named) : null;
		return key ? openRouterWriter(env, named) : null;
	}
	if (key) return openRouterWriter(env, DEFAULTS.openRouterText);
	return env.AI ? workersWriter(env.AI, DEFAULTS.workersText) : null;
}
