import { normalizeProviderError } from '../core/errors.js';
import { validateFetchUrl } from '../core/ssrfPolicy.js';

const PSI_ENDPOINT = 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed';
const PSI_CATEGORIES = ['performance', 'seo', 'accessibility', 'best-practices'];

function classifyAuditSeverity(audit) {
  const savings = Number(audit?.details?.overallSavingsMs || 0);
  const score = Number(audit?.score ?? 1);
  if (savings >= 500 || score <= 0.25) return 'high';
  if (savings >= 150 || score <= 0.6) return 'medium';
  return 'low';
}

export function buildPageSpeedUrl(targetUrl, strategy = 'mobile') {
  const safeTarget = validateFetchUrl(targetUrl);
  const params = new URLSearchParams();
  params.set('url', safeTarget);
  params.set('strategy', strategy === 'desktop' ? 'desktop' : 'mobile');
  for (const cat of PSI_CATEGORIES) {
    params.append('category', cat);
  }
  return `${PSI_ENDPOINT}?${params.toString()}`;
}

export async function runPageSpeedAudit({
  url,
  strategy = 'mobile',
  apiKey = null,
  transport,
  signal = null,
  timeoutMs = 45000,
}) {
  const requestUrl = buildPageSpeedUrl(url, strategy);
  const headers = {};
  if (apiKey) {
    headers['x-goog-api-key'] = apiKey;
  }

  let res;
  try {
    res = await transport.request({
      url: requestUrl,
      method: 'GET',
      headers,
      signal,
      timeoutMs,
    });
  } catch (networkError) {
    return {
      ok: false,
      strategy,
      error: normalizeProviderError({
        providerId: 'pagespeed',
        networkError,
        secretValues: [apiKey],
      }),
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
        secretValues: [apiKey],
      }),
    };
  }

  const json = await res.json();
  const categories = json?.lighthouseResult?.categories || {};
  const scores = {
    performance: typeof categories.performance?.score === 'number' ? Math.round(categories.performance.score * 100) : null,
    seo: typeof categories.seo?.score === 'number' ? Math.round(categories.seo.score * 100) : null,
    accessibility: typeof categories.accessibility?.score === 'number' ? Math.round(categories.accessibility.score * 100) : null,
    bestPractices: typeof categories['best-practices']?.score === 'number' ? Math.round(categories['best-practices'].score * 100) : null,
  };

  const auditsObj = json?.lighthouseResult?.audits || {};
  const findings = [];
  for (const [id, audit] of Object.entries(auditsObj)) {
    if (!audit || audit.score === null || audit.score >= 0.9) continue;
    findings.push({
      id: `psi-${strategy}-${id}`,
      category: 'performance',
      severity: classifyAuditSeverity(audit),
      title: `[${strategy}] ${audit.title || id}`,
      evidence: audit.displayValue || `Lighthouse score: ${Math.round((audit.score || 0) * 100)}/100`,
      recommendation: audit.description ? String(audit.description).replace(/\[.*?\]\(.*?\)/g, '').slice(0, 220) : 'Optimize this audit item.',
      source: `PageSpeed Insights v5 (${strategy})`,
      status: 'measured',
      weightMs: Number(audit?.details?.overallSavingsMs || 0),
    });
  }

  findings.sort((a, b) => b.weightMs - a.weightMs);

  const metrics = json?.loadingExperience?.metrics || {};
  const crux = {
    lcpMs: metrics.LARGEST_CONTENTFUL_PAINT_MS?.percentile ?? null,
    inpMs: metrics.INTERACTION_TO_NEXT_PAINT?.percentile ?? null,
    cls: metrics.CUMULATIVE_LAYOUT_SHIFT_SCORE?.percentile ?? null,
  };

  return {
    ok: true,
    strategy,
    scores,
    crux,
    findings: findings.slice(0, 12),
  };
}
