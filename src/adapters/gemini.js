import { normalizeProviderError } from '../core/errors.js';
import { getProviderSpec } from '../core/providerRegistry.js';
import { parseSseStream } from '../transport/webTransport.js';

function toGeminiPayload(messages = [], systemPrompt = '') {
  const sysParts = [];
  if (systemPrompt && systemPrompt.trim()) {
    sysParts.push({ text: systemPrompt.trim() });
  }

  const contents = [];
  for (const msg of messages) {
    if (!msg || !msg.content) continue;
    if (msg.role === 'system') {
      sysParts.push({ text: String(msg.content) });
      continue;
    }
    contents.push({
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(msg.content) }],
    });
  }

  const payload = { contents };
  if (sysParts.length > 0) {
    payload.systemInstruction = { parts: sysParts };
  }
  return payload;
}

export function createGeminiAdapter({ transport, baseUrl } = {}) {
  const spec = getProviderSpec('gemini');
  const rootUrl = (baseUrl || spec.baseUrl).replace(/\/+$/, '');

  return {
    id: 'gemini',
    name: spec.name,
    baseUrl: rootUrl,

    async listModels({ apiKey = null, slotId = null, signal = null } = {}) {
      const headers = {};
      if (apiKey) headers['x-goog-api-key'] = apiKey;

      let res;
      try {
        res = await transport.request({
          url: `${rootUrl}/models`,
          method: 'GET',
          headers,
          slotId,
          authHeaderName: slotId ? 'x-goog-api-key' : null,
          signal,
        });
      } catch (networkError) {
        throw normalizeProviderError({ providerId: 'gemini', networkError, secretValues: [apiKey] });
      }

      if (!res.ok) {
        const bodyText = await res.text();
        throw normalizeProviderError({
          status: res.status,
          bodyText,
          headers: res.headers,
          providerId: 'gemini',
          secretValues: [apiKey, res.resolvedSecret],
        });
      }

      const data = await res.json();
      const models = Array.isArray(data?.models) ? data.models : [];
      return models
        .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
        .map((m) => ({
          id: String(m.name || '').replace(/^models\//, ''),
          name: m.displayName || m.name,
          inputTokenLimit: m.inputTokenLimit || null,
          outputTokenLimit: m.outputTokenLimit || null,
        }));
    },

    async testKey({ apiKey = null, slotId = null, signal = null } = {}) {
      try {
        const models = await this.listModels({ apiKey, slotId, signal });
        return { ok: true, modelsCount: models.length };
      } catch (error) {
        return { ok: false, error };
      }
    },

    async *chat({
      messages,
      model = spec.defaultModel,
      stream = true,
      systemPrompt = '',
      apiKey = null,
      slotId = null,
      signal = null,
    }) {
      const cleanModel = String(model || spec.defaultModel).replace(/^models\//, '');
      const endpoint = stream
        ? `${rootUrl}/models/${encodeURIComponent(cleanModel)}:streamGenerateContent?alt=sse`
        : `${rootUrl}/models/${encodeURIComponent(cleanModel)}:generateContent`;

      const headers = { 'Content-Type': 'application/json' };
      if (apiKey) headers['x-goog-api-key'] = apiKey;

      let res;
      try {
        res = await transport.request({
          url: endpoint,
          method: 'POST',
          headers,
          body: toGeminiPayload(messages, systemPrompt),
          slotId,
          authHeaderName: slotId ? 'x-goog-api-key' : null,
          signal,
        });
      } catch (networkError) {
        yield {
          type: 'error',
          error: normalizeProviderError({ providerId: 'gemini', networkError, secretValues: [apiKey] }),
        };
        return;
      }

      if (!res.ok) {
        const bodyText = await res.text();
        yield {
          type: 'error',
          error: normalizeProviderError({
            status: res.status,
            bodyText,
            headers: res.headers,
            providerId: 'gemini',
            secretValues: [apiKey, res.resolvedSecret],
          }),
        };
        return;
      }

      if (!stream) {
        const json = await res.json();
        if (json?.promptFeedback?.blockReason || json?.candidates?.[0]?.finishReason === 'SAFETY') {
          yield {
            type: 'error',
            error: {
              type: 'safety_block',
              httpStatus: 200,
              retryable: false,
              safeMessage: '[gemini] Response blocked by Gemini safety policy.',
            },
          };
          return;
        }
        const text = json?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
        if (text) yield { type: 'delta', text };
        if (json?.usageMetadata) {
          yield {
            type: 'usage',
            usage: {
              promptTokens: json.usageMetadata.promptTokenCount,
              outputTokens: json.usageMetadata.candidatesTokenCount,
            },
          };
        }
        yield { type: 'done' };
        return;
      }

      for await (const rawPayload of parseSseStream(res.body)) {
        if (!rawPayload || rawPayload === '[DONE]') continue;
        let chunk;
        try {
          chunk = JSON.parse(rawPayload);
        } catch {
          continue;
        }

        if (chunk?.promptFeedback?.blockReason || chunk?.candidates?.[0]?.finishReason === 'SAFETY') {
          yield {
            type: 'error',
            error: {
              type: 'safety_block',
              httpStatus: 200,
              retryable: false,
              safeMessage: '[gemini] Response blocked by Gemini safety policy.',
            },
          };
          return;
        }

        const parts = chunk?.candidates?.[0]?.content?.parts || [];
        const text = parts.map((p) => p.text || '').join('');
        if (text) {
          yield { type: 'delta', text };
        }

        if (chunk?.usageMetadata) {
          yield {
            type: 'usage',
            usage: {
              promptTokens: chunk.usageMetadata.promptTokenCount,
              outputTokens: chunk.usageMetadata.candidatesTokenCount,
            },
          };
        }
      }

      yield { type: 'done' };
    },
  };
}
