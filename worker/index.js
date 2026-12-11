// Stateless BYO Cloudflare Worker for Somadhan-AI (/v1/fetch)
// Security rules: S5, S22, S23, P-007 (zero logs, zero key storage, strict SSRF + manual redirects)

const ALLOWED_CONTENT_TYPES = [
  'text/html',
  'text/plain',
  'application/json',
  'application/xml',
  'text/xml',
  'application/pdf',
];

function parseIpv4(host) {
  const parts = host.split('.');
  if (parts.length !== 4) return null;
  const nums = [];
  for (const p of parts) {
    if (!/^\d+$/.test(p)) return null;
    const n = Number(p);
    if (n < 0 || n > 255) return null;
    nums.push(n);
  }
  return nums;
}

function isPrivateV4([a, b]) {
  return (
    a === 0 ||
    a === 10 ||
    (a === 100 && b >= 64 && b <= 127) ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224
  );
}

export function assertSafeWorkerUrl(rawUrl) {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('SSRF_BLOCKED: Invalid scheme');
  }
  if (parsed.username || parsed.password) {
    throw new Error('SSRF_BLOCKED: Credentials forbidden');
  }
  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    throw new Error('SSRF_BLOCKED: Port forbidden');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^\d+$/.test(host) ||
    /^0x[0-9a-f]+$/i.test(host)
  ) {
    throw new Error('SSRF_BLOCKED: Internal or encoded host');
  }
  const v4 = parseIpv4(host);
  if (v4 && isPrivateV4(v4)) {
    throw new Error('SSRF_BLOCKED: Private IPv4');
  }
  if (host.includes(':')) {
    const clean = host.replace(/^\[|\]$/g, '');
    if (clean === '::' || clean === '::1' || clean.startsWith('fe80:') || clean.startsWith('fc') || clean.startsWith('fd') || clean.includes('::ffff:')) {
      throw new Error('SSRF_BLOCKED: Private IPv6');
    }
  }
  return parsed.toString();
}

function corsHeaders(origin, allowedOrigin) {
  const allow = allowedOrigin || origin || '*';
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Somadhan-Token',
    'Content-Type': 'application/json; charset=utf-8',
  };
}

export default {
  async fetch(request, env = {}) {
    const origin = request.headers.get('Origin') || '';
    const headers = corsHeaders(origin, env.ALLOWED_ORIGIN);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    const urlObj = new URL(request.url);
    if (request.method !== 'POST' || urlObj.pathname !== '/v1/fetch') {
      return new Response(JSON.stringify({ ok: false, error: 'Not found' }), { status: 404, headers });
    }

    if (env.ALLOWED_ORIGIN && origin && origin !== env.ALLOWED_ORIGIN) {
      return new Response(JSON.stringify({ ok: false, error: 'Origin denied' }), { status: 403, headers });
    }

    if (env.WORKER_ACCESS_TOKEN) {
      const provided = request.headers.get('X-Somadhan-Token');
      if (provided !== env.WORKER_ACCESS_TOKEN) {
        return new Response(JSON.stringify({ ok: false, error: 'Unauthorized token' }), { status: 401, headers });
      }
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return new Response(JSON.stringify({ ok: false, error: 'Invalid JSON body' }), { status: 400, headers });
    }

    const maxBytes = Math.min(Math.max(Number(body.maxBytes || 200000), 1024), 350000);
    const timeoutMs = Math.min(Math.max(Number(body.timeoutMs || 10000), 1000), 15000);

    let currentUrl;
    try {
      currentUrl = assertSafeWorkerUrl(body.url);
    } catch (err) {
      return new Response(JSON.stringify({ ok: false, error: err.message }), { status: 400, headers });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      let response;
      for (let hop = 0; hop <= 3; hop += 1) {
        response = await fetch(currentUrl, {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            'User-Agent': 'Somadhan-AI-ResearchReader/1.0',
            Accept: 'text/html, text/plain, application/json',
          },
        });

        if (response.status >= 300 && response.status < 400) {
          const location = response.headers.get('Location');
          if (!location || hop === 3) {
            return new Response(JSON.stringify({ ok: false, error: 'Too many redirects' }), { status: 400, headers });
          }
          currentUrl = assertSafeWorkerUrl(new URL(location, currentUrl).toString());
          continue;
        }
        break;
      }

      const contentType = (response.headers.get('content-type') || 'text/plain').toLowerCase();
      if (!ALLOWED_CONTENT_TYPES.some((t) => contentType.includes(t))) {
        return new Response(JSON.stringify({ ok: false, error: `Unsupported content-type: ${contentType}` }), { status: 415, headers });
      }

      const rawText = await response.text();
      const truncated = rawText.length > maxBytes;
      const bodyText = truncated ? rawText.slice(0, maxBytes) : rawText;

      return new Response(
        JSON.stringify({
          ok: response.ok,
          status: response.status,
          finalUrl: currentUrl,
          contentType,
          bodyText,
          truncated,
          headers: {
            'content-security-policy': response.headers.get('content-security-policy') || '',
            'strict-transport-security': response.headers.get('strict-transport-security') || '',
            'x-frame-options': response.headers.get('x-frame-options') || '',
            'x-content-type-options': response.headers.get('x-content-type-options') || '',
            'referrer-policy': response.headers.get('referrer-policy') || '',
          },
        }),
        { status: 200, headers },
      );
    } catch (err) {
      return new Response(JSON.stringify({ ok: false, error: err.message }), { status: 502, headers });
    } finally {
      clearTimeout(timer);
    }
  },
};
