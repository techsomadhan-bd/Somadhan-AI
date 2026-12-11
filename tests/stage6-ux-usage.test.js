import { describe, it, expect } from 'vitest';
import { normalizeProviderError } from '../src/core/errors.js';
import { getUsageSummary, recordProviderUsage } from '../src/core/usageTracker.js';
import { filterAndSortChats } from '../src/ui/historyView.js';

describe('Stage 6 UI & Usage Enhancements', () => {
  it('turns SLOT_NOT_FOUND into clear Settings prompt instead of network failure', () => {
    const err = normalizeProviderError({
      providerId: 'groq',
      networkError: new Error('SLOT_NOT_FOUND: No key stored in slot "groq_slot_1".'),
    });
    expect(err.type).toBe('auth');
    expect(err.safeMessage).toContain('Key not saved or vault locked');
  });

  it('tracks usage, tokens, and 80% quota warnings cleanly', () => {
    const now = new Date('2026-12-11T10:00:00Z');
    let map = {};
    map = recordProviderUsage(map, { providerId: 'openrouter', requests: 42, promptTokens: 500, outputTokens: 900 }, now);
    const summary = getUsageSummary(map, 'openrouter', now);
    expect(summary.requests).toBe(42);
    expect(summary.promptTokens).toBe(500);
    expect(summary.nearLimit).toBe(true);
  });

  it('searches message content and keeps pinned chats first', () => {
    const chats = [
      { id: '1', title: 'Normal', updatedAt: 200, pinned: false, messages: [{ content: 'Hello world' }] },
      { id: '2', title: 'Old', updatedAt: 100, pinned: true, messages: [{ content: 'বাংলা কন্টেন্ট' }] },
    ];
    expect(filterAndSortChats(chats, '')[0].id).toBe('2');
    expect(filterAndSortChats(chats, 'বাংলা')).toHaveLength(1);
  });
});
