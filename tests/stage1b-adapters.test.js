import { describe, it, expect } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { KeyVault } from '../src/storage/vault.js';
import { createWebTransport } from '../src/transport/webTransport.js';
import { createGeminiAdapter } from '../src/adapters/gemini.js';
import { createOpenAiCompatAdapter } from '../src/adapters/openaiCompat.js';
import { getProviderSpec } from '../src/core/providerRegistry.js';

const makeDummyKey = (...parts) => parts.join('');

function makeSseResponse(chunks, status = 200, headers = { 'content-type': 'text/event-stream' }) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
  return new Response(stream, { status, headers });
}

describe('Stage 1B: T-web Transport & Provider Adapters', () => {
  it('T-S14 & Gemini SSE: sends x-goog-api-key in header only and parses split SSE chunks', async () => {
    const dummyKey = makeDummyKey('AI', 'zaDummyGeminiHeaderTest98765');
    let capturedUrl = '';
    let capturedHeaders = {};

    const mockFetch = async (url, init) => {
      capturedUrl = url;
      capturedHeaders = init.headers;
      return makeSseResponse([
        'data: {"candidates":[{"content":{"parts":[{"text":"হ্যালো "}]}}]}\n\n',
        'data: {"candidates":[{"content":{"parts":[{"text":"বিশ্ব!"}]}}],"usageM',
        'etadata":{"promptTokenCount":5,"candidatesTokenCount":3}}\n\n',
      ]);
    };

    const transport = createWebTransport({ fetchImpl: mockFetch });
    const gemini = createGeminiAdapter({ transport });

    const events = [];
    for await (const ev of gemini.chat({
      messages: [{ role: 'user', content: 'Hi' }],
      apiKey: dummyKey,
      stream: true,
    })) {
      events.push(ev);
    }

    expect(capturedUrl).not.toContain(dummyKey);
    expect(capturedUrl).toContain(':streamGenerateContent?alt=sse');
    expect(capturedHeaders['x-goog-api-key']).toBe(dummyKey);
    expect(events.filter((e) => e.type === 'delta').map((e) => e.text).join('')).toBe('হ্যালো বিশ্ব!');
    expect(events.find((e) => e.type === 'usage')?.usage).toEqual({ promptTokens: 5, outputTokens: 3 });
    expect(events.at(-1)).toEqual({ type: 'done' });
  });

  it('Gemini: maps SAFETY finishReason to non-retryable safety_block and redacts errors', async () => {
    const dummyKey = makeDummyKey('AI', 'zaDummyLeakErrorTest123456');

    const safetyFetch = async () =>
      makeSseResponse(['data: {"candidates":[{"finishReason":"SAFETY"}]}\n\n']);

    const geminiSafety = createGeminiAdapter({
      transport: createWebTransport({ fetchImpl: safetyFetch }),
    });

    const safetyEvents = [];
    for await (const ev of geminiSafety.chat({
      messages: [{ role: 'user', content: 'test' }],
      apiKey: dummyKey,
      stream: true,
    })) {
      safetyEvents.push(ev);
    }
    expect(safetyEvents[0].type).toBe('error');
    expect(safetyEvents[0].error.type).toBe('safety_block');
    expect(safetyEvents[0].error.retryable).toBe(false);

    const errFetch = async () =>
      new Response(`Unauthorized key: ${dummyKey}`, { status: 401 });
    const geminiErr = createGeminiAdapter({
      transport: createWebTransport({ fetchImpl: errFetch }),
    });
    const res = await geminiErr.testKey({ apiKey: dummyKey });
    expect(res.ok).toBe(false);
    expect(res.error.type).toBe('auth');
    expect(res.error.safeMessage).not.toContain(dummyKey);
  });

  it('T-S11: transport + KeyVault blocks sending stored key to mismatched host', async () => {
    const idb = new IDBFactory();
    const vault = new KeyVault({ idbFactory: idb });
    await vault.createVault('VaultPass#1');
    await vault.setKeySlot({
      slotId: 'gemini_slot_1',
      providerId: 'gemini',
      apiKey: makeDummyKey('AI', 'zaSlotBoundDummyKey123456'),
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    });

    const transport = createWebTransport({
      fetchImpl: async () => new Response('{}', { status: 200 }),
      keyResolver: vault,
    });

    await expect(
      transport.request({
        url: 'https://evil.example.com/v1beta/models',
        method: 'GET',
        slotId: 'gemini_slot_1',
        authHeaderName: 'x-goog-api-key',
      }),
    ).rejects.toThrow('KEY_HOST_MISMATCH');
  });

  it('Groq SSE & 429 Retry-After normalization', async () => {
    const dummyGroq = makeDummyKey('gs', 'k_DummyGroqKeyValue12345678');

    const streamFetch = async () =>
      makeSseResponse([
        'data: {"choices":[{"delta":{"content":"Code "}}]}\n\n',
        'data: {corrupt-json}\n\n',
        'data: {"choices":[{"delta":{"content":"OK"}}]}\n\n',
        'data: [DONE]\n\n',
      ]);

    const groq = createOpenAiCompatAdapter({
      providerId: 'groq',
      transport: createWebTransport({ fetchImpl: streamFetch }),
    });

    const events = [];
    for await (const ev of groq.chat({
      messages: [{ role: 'user', content: 'Write code' }],
      apiKey: dummyGroq,
      stream: true,
    })) {
      events.push(ev);
    }

    expect(events.filter((e) => e.type === 'delta').map((e) => e.text).join('')).toBe('Code OK');
    expect(events.at(-1)).toEqual({ type: 'done' });

    const rateFetch = async () =>
      new Response('Rate limit exceeded', { status: 429, headers: { 'retry-after': '17' } });
    const groqRate = createOpenAiCompatAdapter({
      providerId: 'groq',
      transport: createWebTransport({ fetchImpl: rateFetch }),
    });
    const rateEvents = [];
    for await (const ev of groqRate.chat({
      messages: [{ role: 'user', content: 'Hi' }],
      apiKey: dummyGroq,
      stream: true,
    })) {
      rateEvents.push(ev);
    }
    expect(rateEvents[0].error.type).toBe('quota_rpm');
    expect(rateEvents[0].error.retryAfterSec).toBe(17);
  });

  it('D-014 & F32: OpenRouter defaults to openrouter/free and filters :free models', async () => {
    expect(getProviderSpec('openrouter').defaultModel).toBe('openrouter/free');

    const dummyOr = makeDummyKey('sk-o', 'r-v1-dummyOpenRouterKey999999');
    const mockFetch = async () =>
      new Response(
        JSON.stringify({
          data: [
            { id: 'openai/gpt-4o', name: 'Paid Model', context_length: 128000 },
            { id: 'meta-llama/llama-3.3-70b-instruct:free', name: 'Llama Free', context_length: 131072 },
          ],
        }),
        { status: 200 },
      );

    const openrouter = createOpenAiCompatAdapter({
      providerId: 'openrouter',
      transport: createWebTransport({ fetchImpl: mockFetch }),
    });
    const models = await openrouter.listModels({ apiKey: dummyOr });

    expect(models.map((m) => m.id)).toEqual([
      'openrouter/free',
      'meta-llama/llama-3.3-70b-instruct:free',
    ]);
  });
});
