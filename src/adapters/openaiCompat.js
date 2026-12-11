import { normalizeProviderError } from '../core/errors.js';
import { getProviderSpec } from '../core/providerRegistry.js';
import { parseSseStream } from '../transport/webTransport.js';

function buildOpenAiMessages(messages = [], systemPrompt = '') {
  const result = [];
  if (systemPrompt && systemPrompt.trim()) {
    result.push({ role: 'system', content: systemPrompt.trim() });
  }
  for (const msg of messages) {
    if (!msg || !msg.content) continue;
    result.push({
      role: msg.role === 'assistant' ? 'assistant' : msg.role === 'system' ? 'system' : 'user',
      content: String(msg.content),
    });
  }
  return result;
}

export function createOpenAiCompatAdapter({ providerId = 'groq', transport, baseUrl = null, name = null } = {}) {
  const spec = getProviderSpec(providerId);
  const rootUrl = (baseUrl || spec?.baseUrl || '').replace(/\/+$/, '');
  const displayName = name || spec?.name || providerId;
  const defaultModel = spec?.defaultModel || 'openrouter/free';

  if (!rootUrl) {
    throw new Error(`MISSING_BASE_URL: Base URL is required for provider "${providerId}".`);
  }

  function buildHeaders(apiKey) {
    const headers = { 'Content-Type': 'application/json' };
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }
    if (providerId === 'openrouter') {
      headers['X-Title'] = 'Somadhan-AI';
    }
    return headers;
  }

  return {
    id: providerId,
    name: displayName,
    baseUrl: rootUrl,

    async listModels({ apiKey = null, slotId = null, signal = null } = {}) {
      const headers = {};
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

      let res;
      try {
        res = await transport.request({
          url: `${rootUrl}/models`,
          method: 'GET',
          headers,
          slotId,
          authHeaderName: slotId ? 'Authorization' : null,
          authPrefix: 'Bearer ',
          signal,
        });
      } catch (networkError) {
        throw normalizeProviderError({ providerId, networkError, secretValues: [apiKey] });
      }

      if (!res.ok) {
        const bodyText = await res.text();
        throw normalizeProviderError({
          status: res.status,
          bodyText,
          headers: res.headers,
          providerId,
          secretValues: [apiKey, res.resolvedSecret],
        });
      }

      const json = await res.json();
      const rawModels = Array.isArray(json?.data) ? json.data : Array.isArray(json?.models) ? json.models : [];
      const mapped = rawModels.map((m) => ({
        id: m.id || m.name,
        name: m.name || m.id,
        contextTokens: m.context_length || m.context_window || null,
      }));

      if (providerId === 'openrouter') {
        const hasAutoFree = mapped.some((m) => m.id === 'openrouter/free');
        const freeOnly = mapped.filter((m) => m.id === 'openrouter/free' || String(m.id).endsWith(':free'));
        if (!hasAutoFree) {
          freeOnly.unshift({ id: 'openrouter/free', name: 'OpenRouter Free Auto-Router', contextTokens: null });
        }
        return freeOnly;
      }

      return mapped;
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
      model = defaultModel,
      stream = true,
      systemPrompt = '',
      apiKey = null,
      slotId = null,
      signal = null,
    }) {
      const headers = buildHeaders(apiKey);
      const body = {
        model: model || defaultModel,
        messages: buildOpenAiMessages(messages, systemPrompt),
        stream: Boolean(stream),
      };

      let res;
      try {
        res = await transport.request({
          url: `${rootUrl}/chat/completions`,
          method: 'POST',
          headers,
          body,
          slotId,
          authHeaderName: slotId ? 'Authorization' : null,
          authPrefix: 'Bearer ',
          signal,
        });
      } catch (networkError) {
        yield {
          type: 'error',
          error: normalizeProviderError({ providerId, networkError, secretValues: [apiKey] }),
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
            providerId,
            secretValues: [apiKey, res.resolvedSecret],
          }),
        };
        return;
      }

      if (!stream) {
        const json = await res.json();
        const text = json?.choices?.[0]?.message?.content || '';
        if (text) yield { type: 'delta', text };
        if (json?.usage) {
          yield {
            type: 'usage',
            usage: {
              promptTokens: json.usage.prompt_tokens,
              outputTokens: json.usage.completion_tokens,
            },
          };
        }
        yield { type: 'done' };
        return;
      }

      for await (const rawPayload of parseSseStream(res.body)) {
        if (!rawPayload) continue;
        if (rawPayload === '[DONE]') {
          yield { type: 'done' };
          return;
        }

        let chunk;
        try {
          chunk = JSON.parse(rawPayload);
        } catch {
          continue;
        }

        if (chunk?.error) {
          yield {
            type: 'error',
            error: normalizeProviderError({
              status: chunk.error.code || 500,
              bodyText: JSON.stringify(chunk.error),
              providerId,
              secretValues: [apiKey, res.resolvedSecret],
            }),
          };
          return;
        }

        const deltaText = chunk?.choices?.[0]?.delta?.content;
        if (typeof deltaText === 'string' && deltaText.length > 0) {
          yield { type: 'delta', text: deltaText };
        }

        if (chunk?.usage) {
          yield {
            type: 'usage',
            usage: {
              promptTokens: chunk.usage.prompt_tokens,
              outputTokens: chunk.usage.completion_tokens,
            },
          };
        }
      }

      yield { type: 'done' };
    },
  };
}
