export const BUILTIN_PROVIDER_HOSTS = Object.freeze({
  gemini: 'generativelanguage.googleapis.com',
  groq: 'api.groq.com',
  openrouter: 'openrouter.ai',
  workers_ai: 'api.cloudflare.com',
  cohere: 'api.cohere.com',
  tavily: 'api.tavily.com',
  exa: 'api.exa.ai',
  pagespeed: 'www.googleapis.com',
});

const LOCALHOST_NAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

export function isLocalhostName(hostname) {
  return LOCALHOST_NAMES.has(String(hostname || '').toLowerCase());
}

export function validateProviderBaseUrl(rawUrl, options = {}) {
  const {
    providerId = 'custom',
    confirmedCustomHost = false,
  } = options;

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('INVALID_BASE_URL: URL format is invalid.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('UNSAFE_BASE_URL: Credentials inside URL are forbidden.');
  }

  const hostname = parsed.hostname.toLowerCase();
  const isLocal = isLocalhostName(hostname);

  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocal)) {
    throw new Error('INSECURE_BASE_URL: Only HTTPS is allowed (HTTP allowed only for localhost/Ollama).');
  }

  const expectedHost = BUILTIN_PROVIDER_HOSTS[providerId];
  if (expectedHost) {
    if (hostname !== expectedHost) {
      throw new Error(`HOST_POLICY_VIOLATION: Provider "${providerId}" must bind only to "${expectedHost}".`);
    }
    return {
      normalizedOrigin: parsed.origin,
      allowedHost: expectedHost,
      isCustom: false,
    };
  }

  if (!confirmedCustomHost) {
    throw new Error('CUSTOM_HOST_CONFIRMATION_REQUIRED: Explicit user confirmation required for custom host.');
  }

  return {
    normalizedOrigin: parsed.origin,
    allowedHost: hostname,
    isCustom: true,
  };
}

export function assertKeyHostBinding(vaultEntry, targetUrl) {
  if (!vaultEntry || !vaultEntry.allowedHost) {
    throw new Error('KEY_HOST_MISSING: Vault entry has no bound host.');
  }

  let parsed;
  try {
    parsed = new URL(targetUrl);
  } catch {
    throw new Error('INVALID_TARGET_URL: Target URL is invalid.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('KEY_HOST_MISMATCH: Credentials in target URL are forbidden.');
  }

  const targetHost = parsed.hostname.toLowerCase();
  const boundHost = vaultEntry.allowedHost.toLowerCase();
  const isLocal = isLocalhostName(targetHost);

  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocal)) {
    throw new Error('KEY_HOST_MISMATCH: Refusing to send API key over insecure HTTP.');
  }

  if (targetHost !== boundHost) {
    throw new Error(`KEY_HOST_MISMATCH: Key bound to "${boundHost}" cannot be sent to "${targetHost}".`);
  }

  return true;
}

export function validateSettingsImport(importedData, currentSettings = {}) {
  if (!importedData || typeof importedData !== 'object') {
    throw new Error('INVALID_IMPORT: Expected JSON object.');
  }

  if ('apiKey' in importedData || 'keys' in importedData || 'vault' in importedData) {
    throw new Error('UNSAFE_IMPORT: Imported settings must never contain API keys or vault data.');
  }

  const sanitized = { ...importedData };
  const pendingConfirmations = [];

  if (Array.isArray(sanitized.customProviders)) {
    for (const provider of sanitized.customProviders) {
      if (provider && provider.baseUrl && provider.baseUrl !== currentSettings?.baseUrl) {
        pendingConfirmations.push({
          providerId: provider.id || 'custom',
          baseUrl: String(provider.baseUrl),
        });
      }
    }
  }

  return {
    requiresHostConfirmation: pendingConfirmations.length > 0,
    pendingConfirmations,
    safeSettings: sanitized,
  };
}
