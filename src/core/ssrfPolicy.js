function parseIpv4Octets(hostname) {
  const parts = hostname.split('.');
  if (parts.length !== 4) return null;
  const nums = [];
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    nums.push(n);
  }
  return nums;
}

function isPrivateIpv4Octets([a, b]) {
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 127) return true; // Loopback 127.0.0.0/8
  if (a === 169 && b === 254) return true; // Link-local 169.254.0.0/16
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

function isForbiddenIpv6(host) {
  const clean = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (!clean.includes(':')) return false;

  if (clean === '::' || clean === '::1') return true;
  if (clean.startsWith('fe80:') || clean.startsWith('fc') || clean.startsWith('fd')) return true;

  // IPv4-mapped IPv6 e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1
  if (clean.includes('::ffff:')) {
    const tail = clean.split('::ffff:').pop() || '';
    const v4 = parseIpv4Octets(tail);
    if (v4) return isPrivateIpv4Octets(v4);
    const hexParts = tail.split(':');
    if (hexParts.length === 2 && /^[0-9a-f]{1,4}$/.test(hexParts[0]) && /^[0-9a-f]{1,4}$/.test(hexParts[1])) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      const octets = [(hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff];
      return isPrivateIpv4Octets(octets);
    }
    return true;
  }

  return false;
}

function isNumericOrEncodedHost(rawHost) {
  if (!rawHost) return true;
  if (/^\d+$/.test(rawHost)) return true; // Decimal IP literal e.g. 2130706433
  if (/^0x[0-9a-f]+$/i.test(rawHost)) return true; // Hex IP literal e.g. 0x7f000001
  if (/^0[0-7]+\./.test(rawHost)) return true; // Octal IP literal
  return false;
}

export function validateFetchUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new Error('SSRF_BLOCKED: Empty URL.');
  }

  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('SSRF_BLOCKED: Invalid URL.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`SSRF_BLOCKED: Disallowed scheme "${parsed.protocol}".`);
  }

  if (parsed.username || parsed.password) {
    throw new Error('SSRF_BLOCKED: Credentials inside URL are forbidden.');
  }

  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    throw new Error(`SSRF_BLOCKED: Disallowed port "${parsed.port}".`);
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error(`SSRF_BLOCKED: Local/internal hostname "${host}" is forbidden.`);
  }

  if (isNumericOrEncodedHost(host)) {
    throw new Error(`SSRF_BLOCKED: Encoded IP host "${host}" is forbidden.`);
  }

  const v4 = parseIpv4Octets(host);
  if (v4 && isPrivateIpv4Octets(v4)) {
    throw new Error(`SSRF_BLOCKED: Private or reserved IPv4 "${host}" is forbidden.`);
  }

  if (isForbiddenIpv6(host)) {
    throw new Error(`SSRF_BLOCKED: Private or loopback IPv6 "${host}" is forbidden.`);
  }

  return parsed.toString();
}

export function isAllowedResearchFetchUrl(targetUrl, { searchResultUrls = [], userEnteredUrls = [] } = {}) {
  const normalized = validateFetchUrl(targetUrl);
  const allowedSet = new Set([
    ...searchResultUrls.map((u) => {
      try {
        return new URL(u).toString();
      } catch {
        return '';
      }
    }),
    ...userEnteredUrls.map((u) => {
      try {
        return new URL(u).toString();
      } catch {
        return '';
      }
    }),
  ]);
  return allowedSet.has(normalized);
}
