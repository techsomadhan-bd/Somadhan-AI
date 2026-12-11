import { redactSecrets } from './redact.js';

export function parseRetryAfter(headers) {
  if (!headers) return undefined;
  const raw = typeof headers.get === 'function'
    ? headers.get('retry-after')
    : headers['retry-after'];
  if (!raw) return undefined;
  const seconds = Number(raw);
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : undefined;
}

export function normalizeProviderError({
  status = 0,
  bodyText = '',
  headers = null,
  providerId = 'unknown',
  secretValues = [],
  networkError = null,
}) {
  const safeBody = redactSecrets(bodyText, secretValues);
  const lower = safeBody.toLowerCase();
  const retryAfterSec = parseRetryAfter(headers);

  if (networkError) {
    const msg = String(networkError.message || '');
    if (msg.startsWith('SLOT_NOT_FOUND') || msg.startsWith('VAULT_LOCKED')) {
      return {
        type: 'auth',
        httpStatus: 0,
        retryable: false,
        safeMessage: `[${providerId}] Key not saved or vault locked. Paste and save your key in Settings first.`,
      };
    }
    if (msg.startsWith('KEY_HOST_MISMATCH')) {
      return {
        type: 'auth',
        httpStatus: 0,
        retryable: false,
        safeMessage: `[${providerId}] Security check blocked key for mismatched host.`,
      };
    }
    if (networkError.name === 'AbortError') {
      return {
        type: 'network',
        httpStatus: 0,
        retryable: false,
        safeMessage: `[${providerId}] Request cancelled or timed out.`,
      };
    }
    return {
      type: 'network',
      httpStatus: 0,
      retryable: true,
      safeMessage: `[${providerId}] Network connection failed: ${redactSecrets(msg || 'Offline', secretValues)}`,
    };
  }

  if (status === 401 || status === 403) {
    return {
      type: 'auth',
      httpStatus: status,
      retryable: false,
      safeMessage: `[${providerId}] Invalid or unauthorized API key (HTTP ${status}).`,
    };
  }

  if (status === 402) {
    return {
      type: 'quota_rpd',
      httpStatus: 402,
      retryable: true,
      safeMessage: `[${providerId}] Credit balance issue (HTTP 402). Check account or switch provider.`,
    };
  }

  if (status === 429) {
    const isDaily =
      lower.includes('per day') ||
      lower.includes('rpd') ||
      lower.includes('daily');
    return {
      type: isDaily ? 'quota_rpd' : 'quota_rpm',
      httpStatus: 429,
      retryAfterSec: retryAfterSec || (isDaily ? undefined : 60),
      retryable: true,
      safeMessage: isDaily
        ? `[${providerId}] Daily free limit reached (HTTP 429). Try another provider.`
        : `[${providerId}] Rate limit reached (HTTP 429). Retry after ${retryAfterSec || 60}s.`,
    };
  }

  if (status === 400 || status === 413 || status === 422) {
    const isContext =
      lower.includes('context') ||
      lower.includes('token') ||
      lower.includes('too long') ||
      lower.includes('maximum');
    return {
      type: isContext ? 'context_length' : 'bad_request',
      httpStatus: status,
      retryable: false,
      safeMessage: isContext
        ? `[${providerId}] Prompt exceeds model context length (HTTP ${status}).`
        : `[${providerId}] Bad request (HTTP ${status}): ${safeBody.slice(0, 160)}`,
    };
  }

  if (status >= 500) {
    return {
      type: 'network',
      httpStatus: status,
      retryable: true,
      safeMessage: `[${providerId}] Provider server error (HTTP ${status}).`,
    };
  }

  return {
    type: 'other',
    httpStatus: status,
    retryable: false,
    safeMessage: `[${providerId}] Unexpected error (HTTP ${status}): ${safeBody.slice(0, 160)}`,
  };
}
