import { describe, it, expect } from 'vitest';
import { createPageSpeedAdapter } from '../src/adapters/pagespeed.js';
import { analyzeHtmlSeo, analyzeSecurityHeaders, runPassiveSiteChecks } from '../src/core/auditChecks.js';
import { buildAuditReport } from '../src/core/auditReport.js';
import { createWebTransport } from '../src/transport/webTransport.js';

describe('Stage 3: Website Audit Mode (PSI v5, Passive Checks, F26 Report)', () => {
  it('29.2: queries PSI v5 for mobile & desktop across all 4 categories and extracts scores', async () => {
    const seenUrls = [];
    const mockFetch = async (url) => {
      seenUrls.push(url);
      return new Response(
        JSON.stringify({
          id: 'https://example.com/',
          lighthouseResult: {
            categories: {
              performance: { score: 0.72 },
              seo: { score: 0.91 },
              accessibility: { score: 0.85 },
              'best-practices': { score: 0.95 },
            },
            audits: {
              'render-blocking-resources': {
                title: 'Eliminate render-blocking resources',
                score: 0.3,
                displayValue: 'Potential savings of 650 ms',
                details: { overallSavingsMs: 650 },
              },
            },
          },
          loadingExperience: {
            metrics: {
              LARGEST_CONTENTFUL_PAINT_MS: { percentile: 2400 },
              INTERACTION_TO_NEXT_PAINT: { percentile: 120 },
              CUMULATIVE_LAYOUT_SHIFT_SCORE: { percentile: 5 },
            },
          },
        }),
        { status: 200 },
      );
    };

    const psi = createPageSpeedAdapter({ transport: createWebTransport({ fetchImpl: mockFetch }) });
    const res = await psi.auditBoth({ url: 'https://example.com' });

    expect(seenUrls).toHaveLength(2);
    expect(seenUrls[0]).toContain('strategy=mobile');
    expect(seenUrls[1]).toContain('strategy=desktop');
    for (const u of seenUrls) {
      expect(u).toContain('category=performance');
      expect(u).toContain('category=seo');
      expect(u).toContain('category=accessibility');
      expect(u).toContain('category=best-practices');
    }

    expect(res.mobile.scores).toEqual({
      performance: 72,
      seo: 91,
      accessibility: 85,
      bestPractices: 95,
    });
    expect(res.mobile.crux.lcpMs).toBe(2400);
    expect(res.mobile.findings[0].severity).toBe('high');
  });

  it('S10 & S27: analyzes passive security headers, HTML SEO, and blocks SSRF', async () => {
    const hdrs = analyzeSecurityHeaders(
      { 'strict-transport-security': 'max-age=31536000', 'x-content-type-options': 'nosniff' },
      'https://example.com',
    );
    expect(hdrs.presentCount).toBe(2);
    expect(hdrs.findings.some((f) => f.id === 'hdr-content-security-policy')).toBe(true);

    const seo = analyzeHtmlSeo('<html lang="bn"><head><title>Test</title></head><body><h1>Hi</h1></body></html>');
    expect(seo.passed).toBe(3);
    expect(seo.findings.some((f) => f.id === 'seo-description')).toBe(true);

    await expect(
      runPassiveSiteChecks({ url: 'http://127.0.0.1/admin', pageFetcher: async () => ({ ok: true }) }),
    ).rejects.toThrow('SSRF_BLOCKED');
  });

  it('F26: sorts findings High->Med->Low and excludes unavailable checks from averages', () => {
    const report = buildAuditReport({
      url: 'https://example.com',
      psi: {
        mobile: {
          ok: true,
          scores: { performance: 80, seo: 100, accessibility: 90, bestPractices: 90 },
          findings: [{ id: 'low-1', category: 'seo', severity: 'low', title: 'Low fix', evidence: 'e', recommendation: 'r', userImpact: 'u', source: 'PSI', status: 'measured' }],
        },
        desktop: {
          ok: false,
          error: { safeMessage: 'Timeout' },
        },
      },
      passive: {
        available: true,
        headerReport: { score: 60, presentCount: 3, checkedCount: 5 },
        findings: [{ id: 'high-1', category: 'security', severity: 'high', title: 'High fix', evidence: 'e', recommendation: 'r', userImpact: 'u', source: 'Headers', status: 'measured' }],
      },
      observatory: { ok: false, status: 'unavailable', reason: 'CORS blocked' },
    });

    expect(report.mobileAvg).toBe(90);
    expect(report.desktopAvg).toBeNull();
    expect(report.findings.map((f) => f.severity)).toEqual(['high', 'low']);
    expect(report.unavailableChecks.some((u) => u.includes('PageSpeed Insights Desktop'))).toBe(true);
    expect(report.reportMarkdown).toContain('Unavailable / Skipped Checks');
  });
});
