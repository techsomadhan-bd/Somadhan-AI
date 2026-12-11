import { normalizeProviderError } from '../core/errors.js';
import { validateFetchUrl } from '../core/ssrfPolicy.js';

const PSI_ENDPOINT = 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed';
const PSI_CATEGORIES = ['performance', 'seo', 'accessibility', 'best-practices'];

function extractCruxMetrics(loadingExperience) {
  const metrics = loadingExperience?.metrics;
  if (!metrics) return null;
  return {
    lcpMs: metrics.LARGEST_CONTENTFUL_PAINT_MS?.percentile ?? null,
    inpMs: metrics.INTERACTION_TO_NEXT_PAINT?.percentile ?? null,
    clsScore: metrics.CUMULATIVE_LAYOUT_SHIFT_SCORE?.percentile ?? null,
  };
}

function extractTopAudits(audits = {}) {
  const findings = [];
  for (const [id, audit] of Object.entries(audits)) {
    if (!audit || audit.score === null || audit.score === undefined) continue;
    if (audit.score >= 0.9) continue;

    const savingsMs = Number(audit.details?.overallSavingsMs || 0);
    const severity = audit.score < 0.5 || savingsMs >= 500 ? 'high' : 'medium';

    findings.push({
      id: `psi-${id}`,
      category: 'performance',
      severity,
      title: String(audit.title || id),
      evidence: audit.displayValue ? String(audit.displayValue) : `Score: ${Math.round(audit.score * 100)}/100`,
      recommendation: String(audit.description || '').replace(/\[.*?\]\((.*?)\)/g, '$1').slice(0, 260),
      userImpact: savingsMs > 0 ? `Potential load saving ~${Math.round(savingsMs)} ms.` : 'Impacts page speed or Lighthouse quality.',
      source: 'PageSpeed Insights v5',
      status: 'measured',
      weight: savingsMs || (1 - audit.score) * 100,
    });
  }
  return findings.sort((a, b) => b.weight - a.weight).slice(0, 10);
}

export function createPageSpeedAdapter({ transport }) {
  return {
    id: 'pagespeed',

    async runStrategy({ url, strategy = 'mobile', apiKey = null, slotId = null, signal = null }) {
      const safeUrl = validateFetchUrl(url);
      const params = new URLSearchParams();
      params.set('url', safeUrl);
      params.set('strategy', strategy === 'desktop' ? 'desktop' : 'mobile');
      for (const cat of PSI_CATEGORIES) {
        params.append('category', cat);
      }

      const targetUrl = `${PSI_ENDPOINT}?${params.toString()}`;
      const headers = {};
      if (apiKey) headers['x-goog-api-key'] = apiKey;

      let res;
      try {
        res = await transport.request({
          url: targetUrl,
          method: 'GET',
          headers,
          slotId,
          authHeaderName: slotId ? 'x-goog-api-key' : null,
          timeoutMs: 45000,
          signal,
        });
      } catch (networkError) {
        return {
          ok: false,
          strategy,
          error: normalizeProviderError({ providerId: 'pagespeed', networkError, secretValues: [apiKey] }),
        };
      }

      if (!res.ok) {
        const bodyText = await res.text();
        return {
          ok: false,
          strategy,
          error: normalizeProviderError({
            status: res.status,
            bodyText,
            headers: res.headers,
            providerId: 'pagespeed',
            secretValues: [apiKey, res.resolvedSecret],
          }),
        };
      }

      const json = await res.json();
      const cats = json?.lighthouseResult?.categories || {};
      const scores = {
        performance: cats.performance?.score != null ? Math.round(cats.performance.score * 100) : null,
        seo: cats.seo?.score != null ? Math.round(cats.seo.score * 100) : null,
        accessibility: cats.accessibility?.score != null ? Math.round(cats.accessibility.score * 100) : null,
        bestPractices: cats['best-practices']?.score != null ? Math.round(cats['best-practices'].score * 100) : null,
      };

      return {
        ok: true,
        strategy,
        finalUrl: json?.id || safeUrl,
        scores,
        crux: extractCruxMetrics(json?.loadingExperience),
        findings: extractTopAudits(json?.lighthouseResult?.audits),
      };
    },

    async auditBoth({ url, apiKey = null, slotId = null, signal = null }) {
      const mobile = await this.runStrategy({ url, strategy: 'mobile', apiKey, slotId, signal });
      if (signal?.aborted) {
        return { mobile, desktop: { ok: false, strategy: 'desktop', error: { safeMessage: 'Aborted' } } };
      }
      const desktop = await this.runStrategy({ url, strategy: 'desktop', apiKey, slotId, signal });
      return { mobile, desktop };
    },
  };
}
