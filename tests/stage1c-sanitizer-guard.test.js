import { describe, it, expect } from 'vitest';
import { JSDOM } from 'jsdom';
import { createSanitizer } from '../src/core/sanitizer.js';
import { scanForSecrets } from '../src/core/secretGuard.js';
import { STRINGS } from '../src/core/i18n.js';
import { createThrottledStreamRenderer } from '../src/ui/streamThrottle.js';

const makeDummyKey = (...parts) => parts.join('');

describe('Stage 1C: Sanitizer, Secret Guard, Throttling & Bangla Parity', () => {
  it('T-S18: blocks XSS scripts, javascript: links, SVG scripts, and remote images by default', () => {
    const { window } = new JSDOM('');
    const { renderSafeMarkdown } = createSanitizer(window);

    const malicious = [
      '# বাংলা শিরোনাম',
      '<script>alert("xss")</script>',
      '<img src="x" onerror="alert(1)" />',
      '[click me](javascript:alert(1))',
      '[safe link](https://techsomadhan.example.com)',
      '<svg><script>alert(1)</script></svg>',
      '![tracker](https://tracker.example.com/pixel.png)',
    ].join('\n\n');

    const html = renderSafeMarkdown(malicious);
    expect(html).toContain('বাংলা শিরোনাম');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('onerror');
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('<svg');
    expect(html).not.toContain('<img');
    expect(html).toContain('Remote image blocked');
    expect(html).toContain('rel="noopener noreferrer"');
  });

  it('S15 & T-S15: Secret Guard detects accidentally pasted API keys before chat send', () => {
    const dummyGemini = makeDummyKey('AI', 'zaDummySecretGuardTest1234');
    const dummyGroq = makeDummyKey('gs', 'k_DummySecretGuardGroq999');

    const hit1 = scanForSecrets(`আমার কী হলো ${dummyGemini}`);
    expect(hit1.hasSecret).toBe(true);
    expect(hit1.matches[0].masked).not.toBe(dummyGemini);

    const hit2 = scanForSecrets(`Check ${dummyGroq}`);
    expect(hit2.hasSecret).toBe(true);

    const safe = scanForSecrets('বাংলাদেশের রাজধানী ঢাকা এবং প্রোগ্রামিং শেখার টিপস দাও।');
    expect(safe.hasSecret).toBe(false);
  });

  it('26.6: throttles rapid stream deltas and flushes complete output on finish', async () => {
    const renders = [];
    const renderer = createThrottledStreamRenderer({
      intervalMs: 80,
      onRender: (txt) => renders.push(txt),
    });

    renderer.push('প্রথম ');
    renderer.push('দ্বিতীয় ');
    renderer.push('তৃতীয়');
    const final = renderer.finish();

    expect(final).toBe('প্রথম দ্বিতীয় তৃতীয়');
    expect(renders.at(-1)).toBe('প্রথম দ্বিতীয় তৃতীয়');
  });

  it('UX-012: maintains full key parity between Bangla and English UI dictionaries', () => {
    const bnKeys = Object.keys(STRINGS.bn).sort();
    const enKeys = Object.keys(STRINGS.en).sort();
    expect(bnKeys).toEqual(enKeys);
  });
});
