import { validateFetchUrl } from '../core/ssrfPolicy.js';

const OBSERVATORY_API = 'https://observatory-api.mdn.mozilla.net/api/v2/scan';

export function createObservatoryAdapter({ transport }) {
  return {
    id: 'mdn_observatory',
    async scanHost({ url, signal = null }) {
      const safeUrl = validateFetchUrl(url);
      const parsed = new URL(safeUrl);
      try {
        const res = await transport.request({
          url: `${OBSERVATORY_API}?host=${encodeURIComponent(parsed.hostname)}`,
          method: 'POST',
          headers: { Accept: 'application/json' },
          timeoutMs: 20000,
          signal,
        });
        if (!res.ok) {
          return { ok: false, status: 'unavailable', reason: `HTTP ${res.status}` };
        }
        const data = await res.json();
        return {
          ok: true,
          status: 'measured',
          grade: data?.grade || null,
          score: typeof data?.score === 'number' ? data.score : null,
          testsPassed: data?.tests_passed ?? null,
          testsQuantity: data?.tests_quantity ?? null,
        };
      } catch (err) {
        return {
          ok: false,
          status: 'unavailable',
          reason: err?.message || 'Blocked by CORS or network unavailable',
        };
      }
    },
  };
}
