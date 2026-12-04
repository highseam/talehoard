import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiError, DEFAULTS, toBase64, transcriber, workersReplyText, writer, type AiBinding } from './providers';

const binding = (run: AiBinding['run'] = async () => ({})): AiBinding => ({ run });
const audio = Uint8Array.from([0xff, 0xfb, 0x90, 0x00, 1, 2, 3]);

afterEach(() => vi.unstubAllGlobals());

/** Replace fetch with a script of replies, and record what was sent. */
function stubFetch(...replies: { status?: number; body: unknown }[]) {
	const calls: { url: string; headers: Record<string, string>; body: Record<string, unknown> }[] = [];
	vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
		calls.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
		const reply = replies[Math.min(calls.length - 1, replies.length - 1)];
		return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200 });
	});
	return calls;
}

describe('choosing a supplier', () => {
	it('has nobody to ask when nothing is set up', () => {
		expect(transcriber(undefined)).toBeNull();
		expect(writer({})).toBeNull();
		expect(transcriber({ OPENROUTER_API_KEY: '  ' })).toBeNull();
	});

	it('uses Workers AI for both jobs when it is the only one', () => {
		const env = { AI: binding() };
		expect(transcriber(env)).toMatchObject({ supplier: 'Workers AI', model: DEFAULTS.workersTranscribe });
		expect(writer(env)).toMatchObject({ supplier: 'Workers AI', model: DEFAULTS.workersText });
	});

	it('uses OpenRouter for both jobs when it is the only one', () => {
		const env = { OPENROUTER_API_KEY: 'k' };
		expect(transcriber(env)).toMatchObject({ supplier: 'OpenRouter', model: DEFAULTS.openRouterTranscribe });
		expect(writer(env)).toMatchObject({ supplier: 'OpenRouter', model: DEFAULTS.openRouterText });
	});

	it('with both, transcribes on Workers AI and writes on OpenRouter', () => {
		const env = { AI: binding(), OPENROUTER_API_KEY: 'k' };
		expect(transcriber(env)?.supplier).toBe('Workers AI');
		expect(writer(env)?.supplier).toBe('OpenRouter');
	});

	it('lets a model id pick the supplier', () => {
		const env = { AI: binding(), OPENROUTER_API_KEY: 'k' };
		expect(writer({ ...env, AI_TEXT_MODEL: '@cf/meta/llama-3.3-70b-instruct-fp8-fast' })).toMatchObject({
			supplier: 'Workers AI',
			model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast'
		});
		expect(transcriber({ ...env, AI_TRANSCRIBE_MODEL: 'openai/whisper-1' })).toMatchObject({
			supplier: 'OpenRouter',
			model: 'openai/whisper-1'
		});
	});

	it('does not quietly swap suppliers when the named model cannot be reached', () => {
		expect(writer({ AI: binding(), AI_TEXT_MODEL: 'mistralai/some-model' })).toBeNull();
		expect(transcriber({ OPENROUTER_API_KEY: 'k', AI_TRANSCRIBE_MODEL: '@cf/openai/whisper' })).toBeNull();
	});
});

describe('Workers AI', () => {
	it('sends base64 audio and returns timed segments', async () => {
		const seen: Record<string, unknown>[] = [];
		const ai = binding(async (_model, input) => {
			seen.push(input);
			return { text: ' Hello there.', segments: [{ start: 0.2, end: 1.4, text: ' Hello there.' }, { start: 'x', text: 'bad' }, { start: 2, text: '  ' }] };
		});
		const result = await transcriber({ AI: ai })!.transcribe(audio, { prompt: 'earlier words' });
		expect(seen[0]).toEqual({ audio: toBase64(audio), initial_prompt: 'earlier words' });
		expect(result).toEqual({ text: ' Hello there.', segments: [{ start: 0.2, end: 1.4, text: ' Hello there.' }] });
	});

	it('reads every reply shape its text models use', () => {
		expect(workersReplyText({ response: 'plain' })).toBe('plain');
		expect(workersReplyText({ response: { titles: ['a'] } })).toBe('{"titles":["a"]}');
		expect(workersReplyText({ choices: [{ message: { content: 'chat style' } }] })).toBe('chat style');
		expect(workersReplyText('bare string')).toBe('bare string');
		expect(workersReplyText({ choices: [] })).toBe('');
		expect(workersReplyText(null)).toBe('');
	});

	it('asks again without a schema when the model refuses one', async () => {
		const inputs: Record<string, unknown>[] = [];
		const ai = binding(async (_model, input) => {
			inputs.push(input);
			if (input.response_format) throw new Error('response_format is not supported');
			return { response: '{"ok":true}' };
		});
		expect(await writer({ AI: ai })!.complete([{ role: 'user', content: 'hi' }], { type: 'object' })).toBe('{"ok":true}');
		expect(inputs).toHaveLength(2);
		expect(inputs[1].response_format).toBeUndefined();
	});

	it('explains what to do when it is switched off in local development', async () => {
		const ai = binding(async () => {
			throw new Error('Binding AI needs to be run remotely');
		});
		await expect(transcriber({ AI: ai })!.transcribe(audio)).rejects.toThrow(/pnpm dev:ai/);
		await expect(writer({ AI: ai })!.complete([{ role: 'user', content: 'hi' }])).rejects.toThrow(AiError);
	});
});

describe('OpenRouter', () => {
	it('posts base64 MP3 to the transcription endpoint with the key as a bearer token', async () => {
		const calls = stubFetch({ body: { text: 'Hello.', segments: [{ start: 0, end: 1, text: 'Hello.' }] } });
		const result = await transcriber({ OPENROUTER_API_KEY: 'sk-test' })!.transcribe(audio, { language: 'en' });
		expect(calls[0].url).toBe('https://openrouter.ai/api/v1/audio/transcriptions');
		expect(calls[0].headers.authorization).toBe('Bearer sk-test');
		expect(calls[0].body).toMatchObject({
			model: DEFAULTS.openRouterTranscribe,
			input_audio: { data: toBase64(audio), format: 'mp3' },
			language: 'en',
			response_format: 'verbose_json'
		});
		expect(result.segments).toEqual([{ start: 0, end: 1, text: 'Hello.' }]);
	});

	it('settles for plain text from a model that has no timed output', async () => {
		const calls = stubFetch({ status: 400, body: { error: { message: 'verbose_json not supported' } } }, { body: { text: 'Hello.' } });
		const result = await transcriber({ OPENROUTER_API_KEY: 'k' })!.transcribe(audio);
		expect(calls).toHaveLength(2);
		expect(calls[1].body.response_format).toBeUndefined();
		expect(result).toEqual({ text: 'Hello.', segments: null });
	});

	it('asks for JSON, and again without when the model refuses', async () => {
		const calls = stubFetch({ status: 400, body: { error: { message: 'no json mode' } } }, { body: { choices: [{ message: { content: '{"a":1}' } }] } });
		const text = await writer({ OPENROUTER_API_KEY: 'k', AI_TEXT_MODEL: 'some/model' })!.complete([{ role: 'user', content: 'hi' }], { type: 'object' });
		expect(text).toBe('{"a":1}');
		expect(calls[0].url).toBe('https://openrouter.ai/api/v1/chat/completions');
		expect(calls[0].body).toMatchObject({ model: 'some/model', response_format: { type: 'json_object' } });
		expect(calls[1].body.response_format).toBeUndefined();
	});

	it('can be pointed at another endpoint that speaks the same API', async () => {
		const calls = stubFetch({ body: { choices: [{ message: { content: 'ok' } }] } });
		await writer({ OPENROUTER_API_KEY: 'k', OPENROUTER_BASE_URL: 'https://gateway.example/v1/' })!.complete([{ role: 'user', content: 'hi' }]);
		expect(calls[0].url).toBe('https://gateway.example/v1/chat/completions');
	});

	it('reports failures without repeating the key', async () => {
		stubFetch({ status: 401, body: { error: { message: 'No auth credentials found' } } });
		const failure = await writer({ OPENROUTER_API_KEY: 'sk-secret-value' })!
			.complete([{ role: 'user', content: 'hi' }])
			.catch((err: unknown) => err);
		expect(failure).toBeInstanceOf(AiError);
		expect((failure as Error).message).toContain('401');
		expect((failure as Error).message).toContain('OPENROUTER_API_KEY secret');
		expect((failure as Error).message).not.toContain('sk-secret-value');
	});

	it('says so when the service cannot be reached at all', async () => {
		vi.stubGlobal('fetch', async () => {
			throw new TypeError('fetch failed');
		});
		await expect(transcriber({ OPENROUTER_API_KEY: 'k' })!.transcribe(audio)).rejects.toThrow(/could not be reached/);
	});
});
