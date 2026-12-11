import { validateFetchUrl } from '../core/ssrfPolicy.js';

export function isCapacitorNative(win = globalThis.window) {
  return Boolean(win?.Capacitor?.isNativePlatform?.());
}

export function createNativePageFetcher(win = globalThis.window) {
  if (!isCapacitorNative(win)) return null;

  return async (rawUrl) => {
    const safeUrl = validateFetchUrl(rawUrl);
    const capHttp = win.Capacitor?.Plugins?.CapacitorHttp;
    if (capHttp && typeof capHttp.get === 'function') {
      const res = await capHttp.get({
        url: safeUrl,
        headers: { 'User-Agent': 'Somadhan-AI-Android/1.0' },
        connectTimeout: 10000,
        readTimeout: 15000,
      });
      return {
        ok: res.status >= 200 && res.status < 300,
        status: res.status,
        finalUrl: res.url || safeUrl,
        headers: res.headers || {},
        bodyText: typeof res.data === 'string' ? res.data : JSON.stringify(res.data || ''),
      };
    }

    const res = await fetch(safeUrl, { method: 'GET' });
    return {
      ok: res.ok,
      status: res.status,
      finalUrl: res.url || safeUrl,
      headers: Object.fromEntries(res.headers.entries()),
      bodyText: await res.text(),
    };
  };
}
