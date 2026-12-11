# Somadhan-AI (by TechSomadhan)

**100% Free, Offline-Friendly, Privacy-First BYOK AI Chatbot, Research & Website Audit Platform (Web/PWA + Android APK).**

## ব্যবহার নির্দেশিকা (বাংলা)
1. **ভল্ট তৈরি করুন:** অ্যাপ ওপেন করে কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড দিয়ে আপনার লোকাল এনক্রিপ্টেড ভল্ট তৈরি করুন।
2. **ফ্রি API Key যোগ করুন:** **সেটিংস** ট্যাবে গিয়ে **ফ্রি Key নিন** বাটনে ক্লিক করে Gemini, Groq বা OpenRouter-এর ফ্রি কী তৈরি করুন (কোনো ক্রেডিট কার্ড লাগে না), পেস্ট করুন এবং **Key টেস্ট করুন** বাটনে চাপ দিন।
3. **চ্যাট / রিসার্চ / অডিট:**
   - **চ্যাট:** Smart Router স্বয়ংক্রিয়ভাবে কাজের ধরন (কোডিং, বাংলা, রিসার্চ, অডিট, প্রাইভেট) বুঝে সেরা ফ্রি প্রোভাইডার বাছাই করে এবং `429` লিমিটে পড়লে স্বয়ংক্রিয়ভাবে অন্য প্রোভাইডারে সুইচ করে।
   - **রিসার্চ:** Tavily বা Exa ফ্রি সার্চ কী দিয়ে সোর্স যাচাইকৃত রিপোর্ট ও বাংলা-সাপোর্টেড PDF প্রিন্ট করুন।
   - **অডিট:** অনুমোদিত ওয়েবসাইটের Mobile ও Desktop PageSpeed, SEO ও Security হেডার যাচাই করুন।
4. **নিরাপত্তা:** আপনার কোনো কী আমাদের সার্ভারে যায় না। কীগুলো শুধু আপনার ডিভাইসে PBKDF2-SHA256 (310,000+ rounds) + AES-GCM দিয়ে এনক্রিপ্ট থাকে।

## End-User Guide (English)
- **Zero Cost & Zero Owner Keys:** Users add their own free API keys inside Settings (`Get free key` -> `Test Key`).
- **Offline Friendly:** App UI and saved IndexedDB chats work offline; AI replies require internet unless using local Ollama.
- **APK vs PWA:** Android APK reads web pages via native HTTP without needing a proxy; Web/PWA users can optionally deploy `worker/index.js` on Cloudflare Workers Free.

## Developer Build (Termux + GitHub Actions)
```bash
npm install
npm run lint
npm test
npm run build


#### ধাপ ৫: Stage 5 & 6 প্যাকেজিং/সিকিউরিটি টেস্ট (`tests/stage5-6-packaging.test.js`) ও চূড়ান্ত `HANDOFF.md` তৈরি করা
```bash
cat > tests/stage5-6-packaging.test.js <<'EOF'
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
