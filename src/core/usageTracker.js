export const KNOWN_DAILY_LIMITS = Object.freeze({
  gemini: { unit: 'requests', dailyLimit: 250, label: 'Free RPD est. (varies by model in AI Studio)' },
  groq: { unit: 'requests', dailyLimit: 1000, label: 'Free RPD est. (~1,000–14,400/day)' },
  openrouter: { unit: 'requests', dailyLimit: 50, label: 'Free RPD (50/day <10 credits, 1,000/day 10+)' },
  ollama: { unit: 'requests', dailyLimit: null, label: 'Unlimited (Local)' },
  tavily: { unit: 'credits', dailyLimit: 1000, label: '1,000 credits/month (no card)' },
  exa: { unit: 'credits', dailyLimit: 1000, label: 'Free monthly starter credits' },
});

export function getQuotaDayKey(providerId, nowDate = new Date()) {
  if (providerId === 'gemini') {
    // Gemini RPD resets midnight Pacific Time (America/Los_Angeles)
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(nowDate);
    } catch {
      return nowDate.toISOString().slice(0, 10);
    }
  }
  if (providerId === 'tavily' || providerId === 'exa') {
    return nowDate.toISOString().slice(0, 7); // Monthly reset
  }
  return nowDate.toISOString().slice(0, 10); // UTC day
}

export function recordProviderUsage(usageMap = {}, { providerId, requests = 1, promptTokens = 0, outputTokens = 0 }, nowDate = new Date()) {
  const next = { ...usageMap };
  const periodKey = getQuotaDayKey(providerId, nowDate);
  const prev = next[providerId];

  const base = prev && prev.periodKey === periodKey
    ? prev
    : { periodKey, requests: 0, promptTokens: 0, outputTokens: 0, totalLifetimeRequests: prev?.totalLifetimeRequests || 0 };

  next[providerId] = {
    periodKey,
    requests: base.requests + requests,
    promptTokens: base.promptTokens + Number(promptTokens || 0),
    outputTokens: base.outputTokens + Number(outputTokens || 0),
    totalLifetimeRequests: base.totalLifetimeRequests + requests,
    updatedAt: nowDate.getTime(),
  };
  return next;
}

export function getUsageSummary(usageMap = {}, providerId, nowDate = new Date()) {
  const spec = KNOWN_DAILY_LIMITS[providerId] || { unit: 'requests', dailyLimit: null, label: 'Custom endpoint' };
  const periodKey = getQuotaDayKey(providerId, nowDate);
  const entry = usageMap[providerId];
  const current = entry && entry.periodKey === periodKey
    ? entry
    : { periodKey, requests: 0, promptTokens: 0, outputTokens: 0, totalLifetimeRequests: entry?.totalLifetimeRequests || 0 };

  const pct = spec.dailyLimit ? Math.min(100, Math.round((current.requests / spec.dailyLimit) * 100)) : 0;
  return {
    providerId,
    ...current,
    limit: spec.dailyLimit,
    unit: spec.unit,
    label: spec.label,
    percent: pct,
    nearLimit: Boolean(spec.dailyLimit && pct >= 80),
  };
}
