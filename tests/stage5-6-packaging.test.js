import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createNativePageFetcher } from '../src/transport/nativeTransport.js';

describe('Stage 5 & 6: PWA, Capacitor Hardening (S21, S29) & Native Transport', () => {
  it('validates PWA manifest.json and S21 app-shell-only service worker', () => {
    const manifest = JSON.parse(readFileSync('public/manifest.json', 'utf8'));
    expect(manifest.name).toBe('Somadhan-AI');
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');

    const sw = readFileSync('public/sw.js', 'utf8');
    expect(sw).toContain('SHELL_CACHE');
    expect(sw).toContain('url.origin !== self.location.origin');
    expect(sw).toContain("req.method !== 'GET'");
  });

  it('T-S29: verifies Capacitor Android config hardening', () => {
    const cap = JSON.parse(readFileSync('capacitor.config.json', 'utf8'));
    expect(cap.appId).toBe('com.techsomadhan.somadhanai');
    expect(cap.appName).toBe('Somadhan-AI');
    expect(cap.webDir).toBe('dist');
    expect(cap.plugins?.CapacitorHttp?.enabled).toBe(true);
    expect(cap.android?.allowMixedContent).toBe(false);
    expect(cap.android?.webContentsDebuggingEnabled).toBe(false);
  });

  it('D-018 & S22: native page fetcher enforces SSRF checks inside Capacitor APK', async () => {
    const fakeCapWindow = {
      Capacitor: {
        isNativePlatform: () => true,
        Plugins: {
          CapacitorHttp: {
            get: async ({ url }) => ({
              status: 200,
              url,
              headers: { 'content-type': 'text/html' },
              data: '<title>Native OK</title>',
            }),
          },
        },
      },
    };

    const fetcher = createNativePageFetcher(fakeCapWindow);
    expect(typeof fetcher).toBe('function');

    await expect(fetcher('http://169.254.169.254/latest/meta-data/')).rejects.toThrow('SSRF_BLOCKED');

    const res = await fetcher('https://example.com');
    expect(res.ok).toBe(true);
    expect(res.bodyText).toContain('Native OK');
  });
});
