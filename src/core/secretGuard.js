import { maskApiKey } from './redact.js';

const SECRET_RULES = [
  { label: 'Google / Gemini API Key', regex: new RegExp('AI' + 'za[0-9A-Za-z_-]{12,}', 'g') },
  { label: 'Groq API Key', regex: new RegExp('gs' + 'k_[0-9A-Za-z]{12,}', 'g') },
  { label: 'OpenRouter API Key', regex: new RegExp('sk-o' + 'r-[0-9A-Za-z_-]{12,}', 'g') },
  { label: 'Anthropic API Key', regex: new RegExp('sk-a' + 'nt-[0-9A-Za-z_-]{12,}', 'g') },
  { label: 'Tavily API Key', regex: new RegExp('tv' + 'ly-[0-9A-Za-z_-]{12,}', 'g') },
  { label: 'API Secret Token', regex: new RegExp('sk-[0-9A-Za-z_-]{20,}', 'g') },
];

export function scanForSecrets(text) {
  if (typeof text !== 'string' || text.length < 12) {
    return { hasSecret: false, matches: [] };
  }

  const matches = [];
  for (const rule of SECRET_RULES) {
    rule.regex.lastIndex = 0;
    let found;
    while ((found = rule.regex.exec(text)) !== null) {
      matches.push({
        type: rule.label,
        masked: maskApiKey(found[0]),
      });
    }
  }

  return {
    hasSecret: matches.length > 0,
    matches,
  };
}
