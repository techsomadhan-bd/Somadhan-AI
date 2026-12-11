export function validateCitations(claims = [], sources = []) {
  const validSourceMap = new Map();
  for (const src of sources) {
    if (src && src.sourceId && src.url) {
      validSourceMap.set(src.sourceId, src);
    }
  }

  const verifiedClaims = [];
  const unsupportedClaims = [];

  for (const rawClaim of claims) {
    if (!rawClaim || typeof rawClaim.text !== 'string' || !rawClaim.text.trim()) continue;
    const candidateIds = Array.isArray(rawClaim.sourceIds) ? rawClaim.sourceIds : [];
    const acceptedIds = [];
    const rejectedIds = [];

    for (const id of candidateIds) {
      if (validSourceMap.has(id)) {
        if (!acceptedIds.includes(id)) acceptedIds.push(id);
      } else {
        rejectedIds.push(id);
      }
    }

    if (acceptedIds.length > 0) {
      verifiedClaims.push({
        text: rawClaim.text.trim(),
        sourceIds: acceptedIds,
        verified: true,
      });
    } else {
      unsupportedClaims.push({
        text: rawClaim.text.trim(),
        rejectedSourceIds: rejectedIds,
        verified: false,
      });
    }
  }

  return { verifiedClaims, unsupportedClaims };
}

export function buildResearchReportMarkdown({
  query,
  summary = '',
  verifiedClaims = [],
  unsupportedClaims = [],
  sources = [],
  stoppedReason = '',
}) {
  const lines = [];
  lines.push(`# Research Report: ${query}`);
  lines.push('');
  lines.push(`**Objective:** ${query}`);
  lines.push('**Method:** Deterministic 7-step app-controlled research pipeline (search -> read -> citation verification).');
  if (stoppedReason) {
    lines.push(`**Run Notice:** ${stoppedReason}`);
  }
  lines.push('');

  if (summary) {
    lines.push('## Summary');
    lines.push(summary.trim());
    lines.push('');
  }

  lines.push('## Verified Findings');
  if (verifiedClaims.length === 0) {
    lines.push('_No verified source-backed findings were produced._');
  } else {
    for (const c of verifiedClaims) {
      const badges = c.sourceIds.map((id) => `[${id}]`).join(' ');
      lines.push(`- ${c.text} ${badges}`);
    }
  }
  lines.push('');

  lines.push('## Verified vs Unsupported / Uncertain');
  if (unsupportedClaims.length === 0) {
    lines.push('- All extracted claims matched valid fetched sources.');
  } else {
    for (const u of unsupportedClaims) {
      lines.push(`- **[UNSUPPORTED / NO VALID SOURCE]** ${u.text}`);
    }
  }
  lines.push('');

  lines.push('## Sources');
  if (sources.length === 0) {
    lines.push('_No sources available._');
  } else {
    for (const s of sources) {
      lines.push(
        `- **[${s.sourceId}]** [${s.title || s.domain}](${s.url}) — \`${s.domain}\` | status: \`${s.fetchStatus}\` | accessed: ${s.fetchedAt}`,
      );
    }
  }

  return lines.join('\n');
}
