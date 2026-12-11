import { normalizeProviderError } from '../core/errors.js';
import { getProviderSpec } from '../core/providerRegistry.js';

function domainFromUrl(rawUrl) {
  try {
    return new URL(rawUrl).hostname;
  } catch {
    return 'unknown';
  }
}

export function createTavilySearchAdapter({ transport }) {
  const spec = getProviderSpec('tavily');
  return {
    id: 'tavily',
    name: spec.name,
    async search({ query, maxResults = 5, slotId = null, apiKey = null, signal = null }) {
      const headers = { 'Content-Type': 'application/json' };
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

      let res;
      try {
        res = await transport.request({
          url: `${spec.baseUrl}/search`,
          method: 'POST',
          headers,
          body: {
            query: String(query),
            max_results: maxResults,
            search_depth: 'basic',
            include_raw_content: false,
          },
          slotId,
          authHeaderName: slotId ? 'Authorization' : null,
          authPrefix: 'Bearer ',
          signal,
        });
      } catch (networkError) {
        return {
          ok: false,
          sources: [],
          error: normalizeProviderError({ providerId: 'tavily', networkError, secretValues: [apiKey] }),
        };
      }

      if (!res.ok) {
        const bodyText = await res.text();
        return {
          ok: false,
          sources: [],
          error: normalizeProviderError({
            status: res.status,
            bodyText,
            headers: res.headers,
            providerId: 'tavily',
            secretValues: [apiKey, res.resolvedSecret],
          }),
        };
      }

      const json = await res.json();
      const results = Array.isArray(json?.results) ? json.results : [];
      const sources = results.map((r) => ({
        title: String(r.title || r.url || 'Untitled'),
        url: String(r.url || ''),
        domain: domainFromUrl(r.url),
        snippet: String(r.content || ''),
      }));
      return { ok: true, sources };
    },
  };
}

export function createExaSearchAdapter({ transport }) {
  const spec = getProviderSpec('exa');
  return {
    id: 'exa',
    name: spec.name,
    async search({ query, maxResults = 5, slotId = null, apiKey = null, signal = null }) {
      const headers = { 'Content-Type': 'application/json' };
      if (apiKey) headers['x-api-key'] = apiKey;

      let res;
      try {
        res = await transport.request({
          url: `${spec.baseUrl}/search`,
          method: 'POST',
          headers,
          body: {
            query: String(query),
            numResults: maxResults,
            contents: { text: { maxCharacters: 2500 } },
          },
          slotId,
          authHeaderName: slotId ? 'x-api-key' : null,
          signal,
        });
      } catch (networkError) {
        return {
          ok: false,
          sources: [],
          error: normalizeProviderError({ providerId: 'exa', networkError, secretValues: [apiKey] }),
        };
      }

      if (!res.ok) {
        const bodyText = await res.text();
        return {
          ok: false,
          sources: [],
          error: normalizeProviderError({
            status: res.status,
            bodyText,
            headers: res.headers,
            providerId: 'exa',
            secretValues: [apiKey, res.resolvedSecret],
          }),
        };
      }

      const json = await res.json();
      const results = Array.isArray(json?.results) ? json.results : [];
      const sources = results.map((r) => ({
        title: String(r.title || r.url || 'Untitled'),
        url: String(r.url || ''),
        domain: domainFromUrl(r.url),
        snippet: String(r.text || ''),
      }));
      return { ok: true, sources };
    },
  };
}
