import { describe, it, expect } from 'vitest';
import { buildPageSpeedUrl, runPageSpeedAudit } from '../src/adapters/pagespeed.js';
import { runWebsiteAudit } from '../src/adapters/auditRunner.js';
import { analyzeHtmlSeo, analyzeRobotsAndSitemap, analyzeSecurityHeaders } from '../src/core/auditChecks.js';
import { createWebTransport } from '../src/transport/webTransport.js';

const makeDummyKey = (...parts) => parts.join('');

describe('Stage 3: Website Audit Mode (PSI v5, Passive Headers/SEO, Partial Results)', () => {
  it('29.2 & S14: builds PSI v5 URL with all 4 categories and sends optional key via header only', async () => {
    const url = buildPageSpeedUrl('https://techsomadhan.example.com', 'mobile');
    expect(url).toContain('strategy=mobile');
    expect(url).toContain('category=performance');
    expect(url).toContain('category=seo');
    expect(url).toContain('category=accessibility');
    expect(url).toContain('category=best-practices');

    const dummyKey = makeDummyKey('AI', 'zaDummyPsiHeaderKey123456');
    let capturedUrl = '';
    let capturedHeaders = {};

    const mockFetch = async (reqUrl, init) => {
      capturedUrl = reqUrl;
      capturedHeaders = init.headers;
      return new Response(
        JSON.stringify({
          lighthouseResult: {
            categories: {
              performance: { score: 0.91 },
              seo: { score: 0.85 },
              accessibility: { score: 0.95 },
              'best-practices': { score: 1.0 },
            },
            audits: {
              'render-blocking-resources': {
                score: 0.4,
                title: 'Eliminate render-blocking resources',
                displayValue: 'Potential savings of 650 ms',
                details: { overallSavingsMs: 650 },
              },
            },
          },
        }),
        { status: 200 },
      );
    };

    const res = await runPageSpeedAudit({
      url: 'https://techsomadhan.example.com',
      strategy: 'mobile',
      apiKey: dummyKey,
      transport: createWebTransport({ fetchImpl: mockFetch }),
    });

    expect(capturedUrl).not.toContain(dummyKey);
    expect(capturedHeaders['x-goog-api-key']).toBe(dummyKey);
    expect(res.ok).toBe(true);
    expect(res.scores).toEqual({
      performance: 91,
      seo: 85,
      accessibility: 95,
      bestPractices: 100,
    });
    expect(res.findings[0].severity).toBe('high');
  });

  it('S10 & S27: detects missing security headers, SEO tags, and robots/sitemap passively', () => {
    const secFindings = analyzeSecurityHeaders(
      { 'content-type': 'text/html' },
      'http://example.com',
    );
    expect(secFindings.some((f) => f.id === 'sec-https' && f.severity === 'high')).toBe(true);
    expect(secFindings.some((f) => f.id === 'sec-content-security-policy')).toBe(true);

    const seoFindings = analyzeHtmlSeo('<html><body><h1>Hello</h1></body></html>');
    expect(seoFindings.some((f) => f.id === 'seo-missing-title')).toBe(true);
    expect(seoFindings.some((f) => f.id === 'seo-meta-desc')).toBe(true);
    expect(seoFindings.some((f) => f.id === 'a11y-html-lang')).toBe(true);

    const crawlFindings = analyzeRobotsAndSitemap({
      robotsOk: false,
      robotsStatus: 404,
      sitemapOk: false,
      sitemapStatus: 404,
    });
    expect(crawlFindings).toHaveLength(2);
  });

  it('F26: handles mobile + desktop partial failures and discloses unavailable checks cleanly', async () => {
    const mockFetch = async (reqUrl) => {
      if (reqUrl.includes('strategy=mobile')) {
        return new Response(
          JSON.stringify({
            lighthouseResult: {
              categories: {
                performance: { score: 0.78 },
                seo: { score: 0.9 },
                accessibility: { score: 0.88 },
                'best-practices': { score: 0.92 },
              },
              audits: {},
            },
          }),
          { status: 200 },
        );
      }
      if (reqUrl.includes('strategy=desktop')) {
        return new Response('Upstream error', { status: 503 });
      }
      return new Response('Not found', { status: 404 });
    };

    const result = await runWebsiteAudit({
      url: 'https://example.com',
      transport: createWebTransport({ fetchImpl: mockFetch }),
      pageFetcher: async (target) => {
        if (target.endsWith('/robots.txt') || target.endsWith('/sitemap.xml')) {
          return { ok: false, status: 404 };
        }
        return {
          ok: true,
          status: 200,
          finalUrl: 'https://example.com/',
          headers: {},
          bodyText: '<html><head><title>Short</title></head><body>Hi</body></html>',
        };
      },
    });

    expect(result.ok).toBe(true);
    expect(result.mobilePsi.ok).toBe(true);
    expect(result.desktopPsi.ok).toBe(false);
    expect(result.unavailableChecks.some((u) => u.includes('PageSpeed Desktop'))).toBe(true);
    expect(result.reportMarkdown).toContain('**Mobile:** Performance 78');
    expect(result.reportMarkdown).toContain('**Desktop PageSpeed:** Unavailable');
    expect(result.findings.length).toBeGreaterThan(0);
  });

  it('S22: blocks SSRF targets before running any audit request', async () => {
    await expect(
      runWebsiteAudit({
        url: 'http://127.0.0.1:8080',
        transport: createWebTransport({ fetchImpl: async () => new Response('{}') }),
      }),
    ).rejects.toThrow('SSRF_BLOCKED');
  });
});
