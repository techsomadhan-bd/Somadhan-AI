import {
  aggregateAndBuildAuditReport,
  analyzeHtmlSeo,
  analyzeRobotsAndSitemap,
  analyzeSecurityHeaders,
} from '../core/auditChecks.js';
import { validateFetchUrl } from '../core/ssrfPolicy.js';
import { runPageSpeedAudit } from './pagespeed.js';

async function checkMdnObservatory({ hostname, transport, signal }) {
  try {
    const res = await transport.request({
      url: `https://observatory-api.mdn.mozilla.net/api/v2/scan?host=${encodeURIComponent(hostname)}`,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      timeoutMs: 15000,
    });
    if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
    const data = await res.json();
    return {
      ok: true,
      grade: data?.grade || 'N/A',
      score: data?.score ?? 'N/A',
    };
  } catch (err) {
    return { ok: false, reason: err?.message || 'Unavailable' };
  }
}

export async function runWebsiteAudit({
  url,
  transport,
  psiApiKey = null,
  pageFetcher = null,
  signal = null,
  onProgress = () => {},
}) {
  const safeUrl = validateFetchUrl(url);
  const parsed = new URL(safeUrl);
  const scanDate = new Date().toISOString();
  const unavailableChecks = [
    'Qualys SSL Labs v4 (requires organization email registration; skipped per zero-org-email default)',
  ];

  onProgress({ step: 'pagespeed_mobile_desktop', status: 'running' });

  const [mobileRes, desktopRes, obsRes] = await Promise.allSettled([
    runPageSpeedAudit({ url: safeUrl, strategy: 'mobile', apiKey: psiApiKey, transport, signal }),
    runPageSpeedAudit({ url: safeUrl, strategy: 'desktop', apiKey: psiApiKey, transport, signal }),
    checkMdnObservatory({ hostname: parsed.hostname, transport, signal }),
  ]);

  const mobilePsi = mobileRes.status === 'fulfilled'
    ? mobileRes.value
    : { ok: false, error: { safeMessage: mobileRes.reason?.message || 'Failed' } };
  const desktopPsi = desktopRes.status === 'fulfilled'
    ? desktopRes.value
    : { ok: false, error: { safeMessage: desktopRes.reason?.message || 'Failed' } };

  if (!mobilePsi.ok) unavailableChecks.push(`PageSpeed Mobile (${mobilePsi.error?.safeMessage || 'Failed'})`);
  if (!desktopPsi.ok) unavailableChecks.push(`PageSpeed Desktop (${desktopPsi.error?.safeMessage || 'Failed'})`);

  const observatory = obsRes.status === 'fulfilled' ? obsRes.value : { ok: false };
  if (!observatory.ok) {
    unavailableChecks.push(`MDN HTTP Observatory (${observatory.reason || 'CORS/network unavailable'})`);
  }

  let passiveFindings = [];
  if (typeof pageFetcher === 'function') {
    onProgress({ step: 'passive_headers_seo', status: 'running' });
    try {
      const origin = parsed.origin;
      const [mainPage, robotsPage, sitemapPage] = await Promise.allSettled([
        pageFetcher(safeUrl, signal),
        pageFetcher(`${origin}/robots.txt`, signal),
        pageFetcher(`${origin}/sitemap.xml`, signal),
      ]);

      if (mainPage.status === 'fulfilled' && mainPage.value?.bodyText !== undefined) {
        passiveFindings = passiveFindings.concat(
          analyzeSecurityHeaders(mainPage.value.headers || {}, mainPage.value.finalUrl || safeUrl),
          analyzeHtmlSeo(mainPage.value.bodyText || ''),
        );
      } else {
        unavailableChecks.push('Passive HTML & Header Check (target fetch failed)');
      }

      const rVal = robotsPage.status === 'fulfilled' ? robotsPage.value : null;
      const sVal = sitemapPage.status === 'fulfilled' ? sitemapPage.value : null;
      passiveFindings = passiveFindings.concat(
        analyzeRobotsAndSitemap({
          robotsOk: Boolean(rVal?.ok),
          robotsStatus: rVal?.status || 0,
          sitemapOk: Boolean(sVal?.ok),
          sitemapStatus: sVal?.status || 0,
        }),
      );
    } catch {
      unavailableChecks.push('Passive HTML, Headers, robots.txt & sitemap.xml (fetch failed)');
    }
  } else {
    unavailableChecks.push('Passive HTTP Headers, HTML SEO, robots.txt & sitemap.xml (configure optional BYO Worker URL in Settings for browser checks)');
  }

  const aggregated = aggregateAndBuildAuditReport({
    url: safeUrl,
    scanDate,
    mobilePsi,
    desktopPsi,
    passiveFindings,
    observatory,
    unavailableChecks,
  });

  onProgress({ step: 'done', status: 'completed' });

  return {
    ok: true,
    url: safeUrl,
    scanDate,
    mobilePsi,
    desktopPsi,
    observatory,
    ...aggregated,
  };
}
