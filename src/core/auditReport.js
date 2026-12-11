const SEVERITY_ORDER = { high: 0, medium: 1, low: 2, info: 3 };

export function aggregateMeasuredScores(scoreMap = {}) {
  const valid = Object.values(scoreMap).filter((v) => typeof v === 'number' && !Number.isNaN(v));
  if (valid.length === 0) return null;
  const sum = valid.reduce((a, b) => a + b, 0);
  return Math.round(sum / valid.length);
}

export function buildAuditReport({
  url,
  scanDate = new Date().toISOString(),
  psi = null,
  passive = null,
  observatory = null,
}) {
  const findings = [];
  const unavailableChecks = [
    'Qualys SSL Labs v4 TLS Grade (requires organization email registration; skipped per Q8)',
  ];

  const measuredCategories = [];

  if (psi?.mobile?.ok) {
    measuredCategories.push('PageSpeed Mobile (Performance, SEO, Accessibility, Best Practices)');
    findings.push(...(psi.mobile.findings || []));
  } else {
    unavailableChecks.push(`PageSpeed Insights Mobile (${psi?.mobile?.error?.safeMessage || 'failed or not run'})`);
  }

  if (psi?.desktop?.ok) {
    measuredCategories.push('PageSpeed Desktop (Performance, SEO, Accessibility, Best Practices)');
    for (const f of psi.desktop.findings || []) {
      if (!findings.some((existing) => existing.id === f.id)) {
        findings.push(f);
      }
    }
  } else {
    unavailableChecks.push(`PageSpeed Insights Desktop (${psi?.desktop?.error?.safeMessage || 'failed or not run'})`);
  }

  if (passive?.available) {
    measuredCategories.push('Passive Security Headers, HTML SEO Meta, robots.txt & sitemap.xml');
    findings.push(...(passive.findings || []));
  } else {
    unavailableChecks.push(...(passive?.unavailableChecks || ['Passive HTML/Header inspection (Worker not configured)']));
  }

  if (observatory?.ok) {
    measuredCategories.push(`MDN HTTP Observatory (Grade: ${observatory.grade || 'N/A'})`);
  } else {
    unavailableChecks.push(`MDN HTTP Observatory (${observatory?.reason || 'unavailable'})`);
  }

  findings.sort((a, b) => (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9));

  const mobileAvg = psi?.mobile?.ok ? aggregateMeasuredScores(psi.mobile.scores) : null;
  const desktopAvg = psi?.desktop?.ok ? aggregateMeasuredScores(psi.desktop.scores) : null;

  const lines = [];
  lines.push(`# Website Audit Report: ${url}`);
  lines.push('');
  lines.push(`- **Tested URL:** ${url}`);
  lines.push(`- **Scan Date:** ${scanDate}`);
  lines.push('- **Mode:** Read-only passive audit + Lighthouse via PageSpeed Insights v5 (S10, S27)');
  lines.push(`- **Coverage:** ${measuredCategories.length} check group(s) measured; ${unavailableChecks.length} check(s) unavailable.`);
  lines.push('');

  lines.push('## Measured Scores (0–100)');
  if (psi?.mobile?.ok) {
    const s = psi.mobile.scores;
    lines.push(
      `- **Mobile (Average ${mobileAvg ?? 'N/A'}):** Performance: ${s.performance ?? 'N/A'} | SEO: ${s.seo ?? 'N/A'} | Accessibility: ${s.accessibility ?? 'N/A'} | Best Practices: ${s.bestPractices ?? 'N/A'}`,
    );
  }
  if (psi?.desktop?.ok) {
    const s = psi.desktop.scores;
    lines.push(
      `- **Desktop (Average ${desktopAvg ?? 'N/A'}):** Performance: ${s.performance ?? 'N/A'} | SEO: ${s.seo ?? 'N/A'} | Accessibility: ${s.accessibility ?? 'N/A'} | Best Practices: ${s.bestPractices ?? 'N/A'}`,
    );
  }
  if (passive?.available && passive.headerReport?.score != null) {
    lines.push(`- **Passive Security Headers:** ${passive.headerReport.score}/100 (${passive.headerReport.presentCount}/${passive.headerReport.checkedCount} headers present)`);
  }
  if (observatory?.ok) {
    lines.push(`- **MDN HTTP Observatory:** Grade **${observatory.grade}** (Score: ${observatory.score ?? 'N/A'})`);
  }
  lines.push('');

  lines.push('## Prioritized Fixes (High -> Medium -> Low)');
  if (findings.length === 0) {
    lines.push('_No high/medium/low issues detected in the measured checks._');
  } else {
    for (const f of findings) {
      lines.push(`- **[${f.severity.toUpperCase()}] ${f.title}** (${f.category} · ${f.status} · source: ${f.source})`);
      lines.push(`  - Evidence: ${f.evidence}`);
      lines.push(`  - Impact: ${f.userImpact}`);
      if (f.recommendation) lines.push(`  - Fix: ${f.recommendation}`);
    }
  }
  lines.push('');

  lines.push('## Unavailable / Skipped Checks (Excluded from Scores)');
  for (const u of unavailableChecks) {
    lines.push(`- ${u}`);
  }

  return {
    url,
    scanDate,
    mobileScores: psi?.mobile?.scores || null,
    desktopScores: psi?.desktop?.scores || null,
    mobileAvg,
    desktopAvg,
    measuredCategories,
    unavailableChecks,
    findings,
    reportMarkdown: lines.join('\n'),
  };
}
