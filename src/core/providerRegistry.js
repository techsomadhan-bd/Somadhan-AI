export const PROVIDER_REGISTRY = Object.freeze({
  gemini: {
    id: 'gemini',
    name: 'Google Gemini (AI Studio)',
    tier: 1,
    adapter: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    allowedHost: 'generativelanguage.googleapis.com',
    getKeyUrl: 'https://aistudio.google.com/apikey',
    docsUrl: 'https://ai.google.dev/gemini-api/docs/rate-limits',
    defaultModel: 'gemini-2.5-flash',
    authType: 'x-goog-api-key',
    isLocal: false,
    dataUsedForTraining: true,
    verifiedOn: '2026-12-07',
    limitsNote: 'Free tier per GCP project (RPM/TPM/RPD reset midnight Pacific). Content may improve Google products.',
    capabilities: { streaming: true, vision: true, jsonMode: true, tools: true },
  },
  groq: {
    id: 'groq',
    name: 'Groq (Ultra-Fast)',
    tier: 1,
    adapter: 'openai_compat',
    baseUrl: 'https://api.groq.com/openai/v1',
    allowedHost: 'api.groq.com',
    getKeyUrl: 'https://console.groq.com/keys',
    docsUrl: 'https://console.groq.com/docs/rate-limits',
    defaultModel: 'llama-3.3-70b-versatile',
    authType: 'bearer',
    isLocal: false,
    dataUsedForTraining: 'unknown',
    verifiedOn: '2026-12-07',
    limitsNote: 'Free tier per organization (~30 RPM, 6K-12K TPM, 1K-14.4K RPD depending on model).',
    capabilities: { streaming: true, vision: false, jsonMode: true, tools: true },
  },
  openrouter: {
    id: 'openrouter',
    name: 'OpenRouter (:free)',
    tier: 1,
    adapter: 'openai_compat',
    baseUrl: 'https://openrouter.ai/api/v1',
    allowedHost: 'openrouter.ai',
    getKeyUrl: 'https://openrouter.ai/keys',
    docsUrl: 'https://openrouter.ai/docs/api-reference/limits',
    defaultModel: 'openrouter/free',
    authType: 'bearer',
    isLocal: false,
    dataUsedForTraining: 'unknown',
    verifiedOn: '2026-12-07',
    limitsNote: 'Free models: 20 RPM, 50 RPD (<10 credits purchased) or 1,000 RPD (10+ credits).',
    capabilities: { streaming: true, vision: true, jsonMode: true, tools: true },
  },
  ollama: {
    id: 'ollama',
    name: 'Ollama (Local PC/LAN)',
    tier: 1,
    adapter: 'openai_compat',
    baseUrl: 'http://localhost:11434/v1',
    allowedHost: 'localhost',
    getKeyUrl: 'https://ollama.com/download',
    docsUrl: 'https://ollama.com/',
    defaultModel: 'llama3.2',
    authType: 'bearer',
    isLocal: true,
    dataUsedForTraining: false,
    verifiedOn: '2026-12-07',
    limitsNote: '100% local and private. No cloud quota limits.',
    capabilities: { streaming: true, vision: false, jsonMode: true, tools: false },
  },
});

export const SEARCH_PROVIDER_REGISTRY = Object.freeze({
  tavily: {
    id: 'tavily',
    name: 'Tavily Search (Free 1,000/mo)',
    baseUrl: 'https://api.tavily.com',
    allowedHost: 'api.tavily.com',
    getKeyUrl: 'https://app.tavily.com/',
    docsUrl: 'https://docs.tavily.com/documentation/api-credits',
    authType: 'bearer',
    verifiedOn: '2026-12-07',
    limitsNote: '1,000 credits/month, no credit card required.',
  },
  exa: {
    id: 'exa',
    name: 'Exa Search (Starter Free)',
    baseUrl: 'https://api.exa.ai',
    allowedHost: 'api.exa.ai',
    getKeyUrl: 'https://dashboard.exa.ai/api-keys',
    docsUrl: 'https://exa.ai/pricing',
    authType: 'x-api-key',
    verifiedOn: '2026-12-07',
    limitsNote: 'Free starter monthly credits, no credit card required.',
  },
});

export function getProviderSpec(providerId) {
  if (PROVIDER_REGISTRY[providerId]) return PROVIDER_REGISTRY[providerId];
  if (SEARCH_PROVIDER_REGISTRY[providerId]) return SEARCH_PROVIDER_REGISTRY[providerId];
  if (String(providerId || '').startsWith('custom')) {
    return {
      id: providerId,
      name: 'Custom OpenAI-Compatible',
      adapter: 'openai_compat',
      defaultModel: 'gpt-4o-mini',
      isLocal: false,
      isCustom: true,
    };
  }
  return null;
}

export function listBuiltinProviders() {
  return Object.values(PROVIDER_REGISTRY);
}

export function listSearchProviders() {
  return Object.values(SEARCH_PROVIDER_REGISTRY);
}
