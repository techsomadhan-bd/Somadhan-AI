const SEVERITY_RANK = { high: 0, medium: 1, low: 2 };

export function analyzeSecurityHeaders(headers = {}, finalUrl = '') {
  const findings = [];
  const lowerHeaders = {};
  for (const [k, v] of Object.entries(headers || {})) {
    lowerHeaders[k.toLowerCase()] = String(v || '');
  }

  if (finalUrl.startsWith('http://')) {
    findings.push({
      id: 'sec-https',
      category: 'security',
      severity: 'high',
      title: 'Site served over insecure HTTP',
      evidence: `Final URL is ${finalUrl}`,
      recommendation: 'Enable HTTPS and redirect all HTTP traffic to HTTPS.',
      source: 'Passive Header Check',
      status: 'measured',
    });
  }

  const requiredHeaders = [
    {
      key: 'strict-transport-security',
      severity: 'medium',
      title: 'Missing Strict-Transport-Security (HSTS) header',
      recommendation: 'Add Strict-Transport-Security to enforce HTTPS connections.',
    },
    {
      key: 'content-security-policy',
      severity: 'high',
      title: 'Missing Content-Security-Policy (CSP) header',
      recommendation: 'Configure a strict Content-Security-Policy to mitigate XSS attacks.',
    },
    {
      key: 'x-content-type-options',
      severity: 'medium',
      title: 'Missing X-Content-Type-Options: nosniff header',
      recommendation: 'Set X-Content-Type-Options: nosniff to prevent MIME sniffing.',
    },
    {
      key: 'x-frame-options',
      severity: 'low',
      title: 'Missing X-Frame-Options header',
      recommendation: 'Set X-Frame-Options: DENY or SAMEORIGIN (or CSP frame-ancestors) to prevent clickjacking.',
    },
    {
      key: 'referrer-policy',
      severity: 'low',
      title: 'Missing Referrer-Policy header',
      recommendation: 'Set Referrer-Policy (e.g. strict-origin-when-cross-origin or no-referrer).',
    },
  ];

  for (const h of requiredHeaders) {
    if (!lowerHeaders[h.key]) {
      findings.push({
        id: `sec-${h.key}`,
        category: 'security',
        severity: h.severity,
        title: h.title,
        evidence: `${h.key} header not returned`,
        recommendation: h.recommendation,
        source: 'Passive HTTP Headers',
        status: 'measured',
      });
    }
  }

  return findings;
}

export function analyzeHtmlSeo(html = '') {
  const findings = [];
  if (typeof html !== 'string' || !html.trim()) {
    return findings;
  }

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '';
  if (!title) {
    findings.push({
      id: 'seo-missing-title',
      category: 'seo',
      severity: 'high',
      title: 'Missing <title> tag',
      evidence: 'No <title> element detected in HTML.',
      recommendation: 'Add a unique, descriptive <title> (50-60 characters).',
      source: 'Passive HTML Check',
      status: 'measured',
    });
  } else if (title.length < 15 || title.length > 70) {
    findings.push({
      id: 'seo-title-length',
      category: 'seo',
      severity: 'low',
      title: 'Sub-optimal <title> length',
      evidence: `Title length is ${title.length} characters.`,
      recommendation: 'Keep <title> between 15 and 65 characters for search snippets.',
      source: 'Passive HTML Check',
      status: 'heuristic',
    });
  }

  if (!/<meta[^>]+name=["']description["'][^>]*content=["'][^"']+["']/i.test(html)) {
    findings.push({
      id: 'seo-meta-desc',
      category: 'seo',
      severity: 'medium',
      title: 'Missing meta description',
      evidence: 'No <meta name="description"> tag found.',
      recommendation: 'Add a concise 120-160 character meta description.',
      source: 'Passive HTML Check',
      status: 'measured',
    });
  }

  if (!/<meta[^>]+name=["']viewport["']/i.test(html)) {
    findings.push({
      id: 'seo-viewport',
      category: 'accessibility',
      severity: 'high',
      title: 'Missing mobile viewport meta tag',
      evidence: 'No <meta name="viewport"> found.',
      recommendation: 'Add <meta name="viewport" content="width=device-width, initial-scale=1.0"> for mobile rendering.',
      source: 'Passive HTML Check',
      status: 'measured',
    });
  }

  if (!/<link[^>]+rel=["']canonical["']/i.test(html)) {
    findings.push({
      id: 'seo-canonical',
      category: 'seo',
      severity: 'low',
      title: 'Missing canonical link tag',
      evidence: 'No <link rel="canonical"> found.',
      recommendation: 'Add a canonical link to prevent duplicate URL indexing.',
      source: 'Passive HTML Check',
      status: 'heuristic',
    });
  }

  if (!/<html[^>]+lang=/i.test(html)) {
    findings.push({
      id: 'a11y-html-lang',
      category: 'accessibility',
      severity: 'medium',
      title: 'Missing lang attribute on <html>',
      evidence: '<html> tag does not specify a language attribute.',
      recommendation: 'Set lang="bn" or lang="en" on <html> so screen readers use the right pronunciation.',
      source: 'Passive HTML Check',
      status: 'measured',
    });
  }

  return findings;
}

export function analyzeRobotsAndSitemap({ robotsOk = false, robotsStatus = 0, sitemapOk = false, sitemapStatus = 0 }) {
  const findings = [];
  if (!robotsOk) {
    findings.push({
      id: 'seo-robots-txt',
      category: 'seo',
      severity: 'low',
      title: 'robots.txt missing or unreachable',
      evidence: `GET /robots.txt returned status ${robotsStatus || 'unavailable'}.`,
      recommendation: 'Add a valid /robots.txt file to guide search engine crawlers.',
      source: 'Passive Crawl Check',
      status: 'measured',
    });
  }
  if (!sitemapOk) {
    findings.push({
      id: 'seo-sitemap-xml',
      category: 'seo',
      severity: 'low',
      title: 'sitemap.xml missing or unreachable',
      evidence: `GET /sitemap.xml returned status ${sitemapStatus || 'unavailable'}.`,
      recommendation: 'Provide an XML sitemap and reference it in robots.txt.',
      source: 'Passive Crawl Check',
      status: 'measured',
    });
  }
  return findings;
}

export function aggregateAndBuildAuditReport({
  url,
  scanDate,
  mobilePsi,
  desktopPsi,
  passiveFindings = [],
  observatory = null,
  unavailableChecks = [],
}) {
  const allFindings = [
    ...(mobilePsi?.ok ? mobilePsi.findings : []),
    ...(desktopPsi?.ok ? desktopPsi.findings : []),
    ...passiveFindings,
  ];

  allFindings.sort((a, b) => (SEVERITY_RANK[a.severity] ?? 9) - (SEVERITY_RANK[b.severity] ?? 9));

  const lines = [];
  lines.push(`# Website Audit Report: ${url}`);
  lines.push('');
  lines.push(`- **Target URL:** ${url}`);
  lines.push(`- **Scan Date:** ${scanDate}`);
  lines.push('- **Mode:** Read-only passive checks + Google PageSpeed Insights v5 (S10, S27)');
  lines.push('');

  lines.push('## Measured Scores (0-100)');
  if (mobilePsi?.ok) {
    const s = mobilePsi.scores;
    lines.push(`- **Mobile:** Performance ${s.performance ?? 'N/A'} | SEO ${s.seo ?? 'N/A'} | Accessibility ${s.accessibility ?? 'N/A'} | Best Practices ${s.bestPractices ?? 'N/A'}`);
  } else {
    lines.push(`- **Mobile PageSpeed:** Unavailable (${mobilePsi?.error?.safeMessage || 'Not run'})`);
  }

  if (desktopPsi?.ok) {
    const s = desktopPsi.scores;
    lines.push(`- **Desktop:** Performance ${s.performance ?? 'N/A'} | SEO ${s.seo ?? 'N/A'} | Accessibility ${s.accessibility ?? 'N/A'} | Best Practices ${s.bestPractices ?? 'N/A'}`);
  } else {
    lines.push(`- **Desktop PageSpeed:** Unavailable (${desktopPsi?.error?.safeMessage || 'Not run'})`);
  }

  if (observatory?.ok) {
    lines.push(`- **MDN HTTP Observatory:** Grade **${observatory.grade}** (Score: ${observatory.score})`);
  }
  lines.push('');

  lines.push('## Test Coverage & Unavailable Checks');
  if (unavailableChecks.length === 0) {
    lines.push('- All configured audit checks executed.');
  } else {
    for (const u of unavailableChecks) {
      lines.push(`- **Unavailable:** ${u}`);
    }
  }
  lines.push('');

  lines.push('## Prioritized Fixes (High -> Medium -> Low)');
  if (allFindings.length === 0) {
    lines.push('- No critical issues found in the measured checks.');
  } else {
    for (const f of allFindings) {
      lines.push(`- **[${f.severity.toUpperCase()}]** (${f.category} | \`${f.status}\`) **${f.title}** — ${f.evidence}. *Fix:* ${f.recommendation} _(Source: ${f.source})_`);
    }
  }

  return {
    findings: allFindings,
    unavailableChecks,
    reportMarkdown: lines.join('\n'),
  };
}
