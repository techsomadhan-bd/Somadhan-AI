const TOKEN_PATTERNS = [
  /AIza[0-9A-Za-z_-]{12,}/g,
  /gsk_[0-9A-Za-z]{12,}/g,
  /sk-or-[0-9A-Za-z_-]{10,}/g,
  /sk-ant-[0-9A-Za-z_-]{10,}/g,
  /tvly-[0-9A-Za-z_-]{10,}/g,
  /sk-[0-9A-Za-z_-]{16,}/g,
  /(Bearer\s+)[0-9A-Za-z._-]+/gi,
  /(x-goog-api-key["']?\s*[:=]\s*["']?)[0-9A-Za-z_-]{10,}/gi,
];

export function redactSecrets(input, extraSecrets = []) {
  if (input == null) return '';
  let text = typeof input === 'string' ? input : JSON.stringify(input);

  for (const secret of extraSecrets) {
    if (typeof secret === 'string' && secret.trim().length >= 6) {
      text = text.split(secret).join('[REDACTED]');
    }
  }

  for (const pattern of TOKEN_PATTERNS) {
    text = text.replace(pattern, (match, prefix) => {
      if (prefix && match.startsWith(prefix)) {
        return `${prefix}[REDACTED]`;
      }
      return '[REDACTED]';
    });
  }

  return text;
}

export function maskApiKey(apiKey) {
  if (typeof apiKey !== 'string' || apiKey.length < 8) {
    return '****';
  }
  return `${apiKey.slice(0, 4)}...${apiKey.slice(-4)}`;
}
