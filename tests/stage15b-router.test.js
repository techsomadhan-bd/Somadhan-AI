import { describe, it, expect } from 'vitest';
import { compactConversationMessages, estimateTokensBanglaAware } from '../src/core/banglaCompaction.js';
import { executeWithFailover } from '../src/core/failoverRunner.js';
import { detectTaskType, route } from '../src/core/router.js';

const ALL_SLOTS = [
  { slotId: 'gemini_slot_1', providerId: 'gemini' },
  { slotId: 'groq_slot_1', providerId: 'groq' },
  { slotId: 'openrouter_slot_1', providerId: 'openrouter' },
  { slotId: 'ollama_slot_1', providerId: 'ollama' },
];

describe('Stage 1.5b: Smart Router, Bangla Compaction & Private Isolation', () => {
  it('Section 9: classifies 24 synthetic test prompts accurately across 8 task types', () => {
    const cases = [
      // coding (3)
      { prompt: 'Write a JavaScript function to sort an array', expected: 'coding' },
      { prompt: 'Fix this Python error in my API', expected: 'coding' },
      { prompt: '```js\nconst x = 1;\n```\nDebug this bug', expected: 'coding' },
      // research (3)
      { prompt: 'Research the latest solar battery efficiency with citations', expected: 'research' },
      { prompt: 'Find verified sources on Bangladesh rice export 2026', expected: 'research' },
      { prompt: 'এই বিষয়ে রিসার্চ ও তথ্যসূত্র দাও', expected: 'research' },
      // long_document (3)
      { prompt: 'Summarize this document carefully', attachments: [{ mimeType: 'application/pdf' }], expected: 'long_document' },
      { prompt: 'A'.repeat(3600), expected: 'long_document' },
      { prompt: 'Give full pdf summary of this report', expected: 'long_document' },
      // quick_chat (3)
      { prompt: 'What is the capital of Japan?', expected: 'quick_chat' },
      { prompt: 'Give me 3 healthy breakfast ideas', expected: 'quick_chat' },
      { prompt: 'Explain gravity in two sentences', expected: 'quick_chat' },
      // vision (3)
      { prompt: 'What is in this photo?', attachments: [{ mimeType: 'image/png' }], expected: 'vision' },
      { prompt: 'Analyze this screenshot for UI issues', expected: 'vision' },
      { prompt: 'এই ছবি দেখে লেখাগুলো পড়ে দাও', expected: 'vision' },
      // bangla (3)
      { prompt: 'বাংলাদেশের মুক্তিযুদ্ধ সম্পর্কে সংক্ষেপে লেখো।', expected: 'bangla' },
      { prompt: 'আমার ছোট ভাইয়ের জন্য সুন্দর একটি বাংলা গল্প লিখে দাও।', expected: 'bangla' },
      { prompt: 'শীতকালের সকাল নিয়ে একটি অনুচ্ছেদ তৈরি করো।', expected: 'bangla' },
      // audit (3)
      { prompt: 'Run a website audit for my blog', expected: 'audit' },
      { prompt: 'Check Lighthouse and PageSpeed score issues', expected: 'audit' },
      { prompt: 'Inspect security headers and robots.txt for SEO audit', expected: 'audit' },
      // private (3)
      { prompt: 'Summarize my medical note', privacyLevel: 'private', expected: 'private' },
      { prompt: '@local keep this financial note offline', expected: 'private' },
      { prompt: 'Draft a personal diary entry', privacyLevel: 'private', expected: 'private' },
    ];

    expect(cases).toHaveLength(24);
    for (const c of cases) {
      const res = detectTaskType({
        prompt: c.prompt,
        attachments: c.attachments || [],
        privacyLevel: c.privacyLevel || 'normal',
      });
      expect(res.taskType).toBe(c.expected);
    }
  });

  it('T-S26: enforces zero cloud routing or failover in Private mode', () => {
    const cloudOnly = ALL_SLOTS.filter((s) => s.providerId !== 'ollama');
    const blocked = route({
      prompt: 'Secret medical data',
      configuredSlots: cloudOnly,
      privacyLevel: 'private',
    });
    expect(blocked.selectedSlotId).toBeNull();
    expect(blocked.fallbackChain).toEqual([]);

    const withLocal = route({
      prompt: 'Secret medical data',
      configuredSlots: ALL_SLOTS,
      privacyLevel: 'private',
    });
    expect(withLocal.selectedProviderId).toBe('ollama');
    expect(withLocal.fallbackChain).toEqual(['ollama_slot_1']);
  });

  it('F31 & @mention: manual override wins over auto-routing', () => {
    const res = route({
      prompt: '@groq write a poem in বাংলা',
      configuredSlots: ALL_SLOTS,
    });
    expect(res.selectedProviderId).toBe('groq');
    expect(res.detector).toBe('manual_override');
  });

  it('F13 & 26.6: fails over before first token on 429 and never silently overwrites partial output', async () => {
    const cooldowns = {};
    const decision = route({
      prompt: 'Quick question',
      configuredSlots: [
        { slotId: 'groq_slot_1', providerId: 'groq' },
        { slotId: 'gemini_slot_1', providerId: 'gemini' },
      ],
      cooldowns,
    });

    const events = [];
    for await (const ev of executeWithFailover({
      decision,
      configuredSlots: ALL_SLOTS,
      cooldowns,
      messages: [{ role: 'user', content: 'Hi' }],
      makeAdapter: (pid) => ({
        async *chat() {
          if (pid === 'groq') {
            yield { type: 'error', error: { type: 'quota_rpm', retryAfterSec: 30, retryable: true, safeMessage: '429' } };
            return;
          }
          yield { type: 'delta', text: 'Fallback works!' };
          yield { type: 'done' };
        },
      }),
    })) {
      events.push(ev);
    }

    expect(events.some((e) => e.type === 'failover' && e.toSlotId === 'gemini_slot_1')).toBe(true);
    expect(events.find((e) => e.type === 'delta')?.text).toBe('Fallback works!');
    expect(cooldowns.groq_slot_1).toBeGreaterThan(Date.now());
  });

  it('F33: estimates Bangla token density conservatively and compacts long threads', () => {
    const bnTokens = estimateTokensBanglaAware('বাংলা ইউনিকোড টেক্সট');
    const enTokens = estimateTokensBanglaAware('English ascii text!!');
    expect(bnTokens).toBeGreaterThan(enTokens);

    const longMsgs = Array.from({ length: 12 }, (_, idx) => ({
      role: idx % 2 === 0 ? 'user' : 'assistant',
      content: `বাংলা বার্তা নম্বর ${idx}: ${'ক'.repeat(400)}`,
    }));

    const compacted = compactConversationMessages(longMsgs, { maxInputTokens: 1200, keepRecentTurns: 2 });
    expect(compacted.compacted).toBe(true);
    expect(compacted.messages[0].role).toBe('system');
    expect(compacted.messages).toHaveLength(3);
  });
});
