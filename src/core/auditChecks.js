import { validateFetchUrl } from './ssrfPolicy.js';

export function analyzeSecurityHeaders(headersObj = {}, targetUrl = '') {
  const normalized = {};
  for (const [k, v] of Object.entries(headersObj || {})) {
    if (v) normalized[k.toLowerCase()] = String(v);
  }

  const findings = [];
  const checks = [
    {
      header: 'strict-transport-security',
      severity: targetUrl.startsWith('https://') ? 'high' : 'medium',
      title: 'Missing Strict-Transport-Security (HSTS) header',
      recommendation: 'Send Strict-Transport-Security: max-age=31536000; includeSubDomains on HTTPS responses.',
      userImpact: 'Visitors on initial HTTP links can face downgrade attacks.',
    },
    {
      header: 'content-security-policy',
      severity: 'high',
      title: 'Missing Content-Security-Policy (CSP) header',
      recommendation: 'Add a restrictive Content-Security-Policy header to limit script/object execution.',
      userImpact: 'Increases impact of XSS vulnerabilities if user input is mishandled.',
    },
    {
      header: 'x-content-type-options',
      severity: 'medium',
      title: 'Missing X-Content-Type-Options: nosniff',
      recommendation: 'Set X-Content-Type-Options: nosniff on all responses.',
      userImpact: 'Prevents browsers from MIME-sniffing files into executable scripts.',
    },
    {
      header: 'x-frame-options',
      severity: 'low',
      title: 'Missing X-Frame-Options (or frame-ancestors CSP)',
      recommendation: 'Set X-Frame-Options: DENY or SAMEORIGIN (or CSP frame-ancestors).',
      userImpact: 'Helps defend pages against clickjacking in hidden iframes.',
    },
    {
      header: 'referrer-policy',
      severity: 'low',
      title: 'Missing Referrer-Policy header',
      recommendation: 'Set Referrer-Policy: strict-origin-when-cross-origin or no-referrer.',
      userImpact: 'Controls how much URL path information leaks to external sites.',
    },
  ];

  let presentCount = 0;
  for (const item of checks) {
    if (normalized[item.header]) {
      presentCount += 1;
    } else {
      findings.push({
        id: `hdr-${item.header}`,
        category: 'security',
        severity: item.severity,
        title: item.title,
        evidence: `Header "${item.header}" not found in HTTP response.`,
        recommendation: item.recommendation,
        userImpact: item.userImpact,
        source: 'Passive HTTP Header Check',
        status: 'measured',
      });
    }
  }

  return {
    checkedCount: checks.length,
    presentCount,
    score: Math.round((presentCount / checks.length) * 100),
    findings,
  };
}

export function analyzeHtmlSeo(html = '') {
  const findings = [];
  const hasTitle = /<title[^>]*>([^<]+)<\/title>/i.test(html);
  const hasMetaDesc = /<meta[^>]+name=["']description["'][^>]+content=["'][^"']+["']/i.test(html)
    || /<meta[^>]+content=["'][^"']+["'][^>]+name=["']description["']/i.test(html);
  const hasCanonical = /<link[^>]+rel=["']canonical["'][^>]+href=["'][^"']+["']/i.test(html);
  const hasH1 = /<h1[^>]*>[\s\S]+?<\/h1>/i.test(html);
  const hasLang = /<html[^>]+lang=["'][a-zA-Z-]+["']/i.test(html);
  const hasViewport = /<meta[^>]+name=["']viewport["']/i.test(html);

  const items = [
    {
      ok: hasTitle,
      id: 'seo-title',
      severity: 'high',
      title: 'Missing <title> tag',
      recommendation: 'Add a unique, descriptive <title> inside <head>.',
      userImpact: 'Search engines and browser tabs cannot label the page clearly.',
    },
    {
      ok: hasMetaDesc,
      id: 'seo-description',
      severity: 'medium',
      title: 'Missing meta description',
      recommendation: 'Add <meta name="description" content="..."> summarizing the page.',
      userImpact: 'Search results may display random body snippets.',
    },
    {
      ok: hasViewport,
      id: 'seo-viewport',
      severity: 'high',
      title: 'Missing mobile viewport meta tag',
      recommendation: 'Add <meta name="viewport" content="width=device-width, initial-scale=1.0">.',
      userImpact: 'Mobile users may see zoomed-out desktop layout.',
    },
    {
      ok: hasCanonical,
      id: 'seo-canonical',
      severity: 'low',
      title: 'Missing canonical link tag',
      recommendation: 'Add <link rel="canonical" href="..."> to avoid duplicate URL indexing.',
      userImpact: 'Duplicate query/trailing-slash URLs may split search ranking.',
    },
    {
      ok: hasLang,
      id: 'seo-lang',
      severity: 'medium',
      title: 'Missing <html lang="..."> attribute',
      recommendation: 'Declare the primary language, e.g., <html lang="bn"> or <html lang="en">.',
      userImpact: 'Screen readers and translation tools rely on lang for pronunciation.',
    },
    {
      ok: hasH1,
      id: 'seo-h1',
      severity: 'low',
      title: 'Missing primary <h1> heading',
      recommendation: 'Include one clear <h1> heading describing the main topic.',
      userImpact: 'Weakens document outline for accessibility and SEO.',
    },
  ];

  let passed = 0;
  for (const item of items) {
    if (item.ok) {
      passed += 1;
    } else {
      findings.push({
        id: item.id,
        category: 'seo',
        severity: item.severity,
        title: item.title,
        evidence: 'Tag not detected in fetched HTML.',
        recommendation: item.recommendation,
        userImpact: item.userImpact,
        source: 'Passive HTML SEO Check',
        status: 'measured',
      });
    }
  }

  return {
    passed,
    total: items.length,
    score: Math.round((passed / items.length) * 100),
    findings,
  };
}

export async function runPassiveSiteChecks({ url, pageFetcher, signal = null }) {
  const safeUrl = validateFetchUrl(url);
  const parsed = new URL(safeUrl);

  if (typeof pageFetcher !== 'function') {
    return {
      available: false,
      reason: 'No BYO Cloudflare Worker or native HTTP fetcher configured.',
      findings: [],
      unavailableChecks: [
        'Passive HTTP Security Headers (requires Worker /v1/fetch or APK native HTTP)',
        'Passive HTML SEO Meta Tags',
        'robots.txt & sitemap.xml check',
      ],
    };
  }

  const pageRes = await pageFetcher(safeUrl, signal);
  const headerReport = pageRes?.headers
    ? analyzeSecurityHeaders(pageRes.headers, safeUrl)
    : { checkedCount: 0, presentCount: 0, score: null, findings: [] };

  const htmlSeo = pageRes?.bodyText
    ? analyzeHtmlSeo(pageRes.bodyText)
    : { passed: 0, total: 0, score: null, findings: [] };

  const extraFindings = [];
  let robotsOk = false;
  let sitemapOk = false;

  try {
    const robotsRes = await pageFetcher(`${parsed.origin}/robots.txt`, signal);
    robotsOk = Boolean(robotsRes?.ok && robotsRes.status === 200);
    if (!robotsOk) {
      extraFindings.push({
        id: 'crawl-robots',
        category: 'seo',
        severity: 'low',
        title: 'robots.txt not found (or non-200)',
        evidence: `GET /robots.txt returned status ${robotsRes?.status ?? 'unavailable'}.`,
        recommendation: 'Add a clean /robots.txt file specifying crawl rules and Sitemap URL.',
        userImpact: 'Search crawlers lack explicit crawl guidance.',
        source: 'Passive Crawl Check',
        status: 'measured',
      });
    }
  } catch {
    // Non-fatal
  }

  try {
    const mapRes = await pageFetcher(`${parsed.origin}/sitemap.xml`, signal);
    sitemapOk = Boolean(mapRes?.ok && mapRes.status === 200);
    if (!sitemapOk) {
      extraFindings.push({
        id: 'crawl-sitemap',
        category: 'seo',
        severity: 'low',
        title: 'sitemap.xml not found at default path',
        evidence: `GET /sitemap.xml returned status ${mapRes?.status ?? 'unavailable'}.`,
        recommendation: 'Publish an XML sitemap and link it from robots.txt.',
        userImpact: 'New or deep pages may be discovered more slowly by search engines.',
        source: 'Passive Crawl Check',
        status: 'measured',
      });
    }
  } catch {
    // Non-fatal
  }

  return {
    available: true,
    headerReport,
    htmlSeo,
    robotsOk,
    sitemapOk,
    findings: [...headerReport.findings, ...htmlSeo.findings, ...extraFindings],
    unavailableChecks: [],
  };
}
