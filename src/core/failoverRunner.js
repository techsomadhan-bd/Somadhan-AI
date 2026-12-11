import { getProviderSpec } from './providerRegistry.js';

export async function* executeWithFailover({
  decision,
  configuredSlots = [],
  cooldowns = {},
  modelsByProvider = {},
  makeAdapter,
  messages = [],
  signal = null,
  now = Date.now(),
}) {
  const candidates = (decision?.fallbackChain || [])
    .map((id) => configuredSlots.find((s) => s.slotId === id))
    .filter(Boolean)
    .filter((slot) => {
      const spec = getProviderSpec(slot.providerId);
      if (decision.privacyLevel === 'private' && !spec?.isLocal) return false;
      return (cooldowns[slot.slotId] || 0) <= now;
    });

  if (candidates.length === 0) {
    yield {
      type: 'error',
      error: {
        type: 'other',
        retryable: false,
        safeMessage: decision?.reason || 'No available provider.',
      },
    };
    return;
  }

  for (let i = 0; i < candidates.length; i += 1) {
    const slot = candidates[i];
    const spec = getProviderSpec(slot.providerId);
    const synced = modelsByProvider[slot.providerId];
    const modelId = (i === 0 && decision.selectedModelId)
      ? decision.selectedModelId
      : (Array.isArray(synced) && synced[0]?.id) || spec?.defaultModel || '';

    yield {
      type: 'provider_selected',
      slotId: slot.slotId,
      providerId: slot.providerId,
      modelId,
      failoverAttempt: i,
    };

    const adapter = makeAdapter(slot.providerId);
    let emittedDelta = false;
    let shouldFailover = false;
    let lastError = null;

    for await (const ev of adapter.chat({
      messages,
      model: modelId,
      stream: true,
      systemPrompt: decision.systemPrompt || '',
      slotId: slot.slotId,
      signal,
    })) {
      if (ev.type === 'delta') {
        emittedDelta = true;
        yield ev;
      } else if (ev.type === 'usage') {
        yield ev;
      } else if (ev.type === 'done') {
        yield ev;
        return;
      } else if (ev.type === 'error') {
        lastError = ev.error;
        const canSwitch = !emittedDelta && ev.error?.type !== 'safety_block' && i < candidates.length - 1;
        if (canSwitch && (ev.error?.retryable || ev.error?.type === 'auth')) {
          const waitSec = ev.error?.type === 'quota_rpd' ? 3600 : (ev.error?.retryAfterSec || 60);
          cooldowns[slot.slotId] = Date.now() + waitSec * 1000;
          shouldFailover = true;
          yield {
            type: 'failover',
            fromSlotId: slot.slotId,
            toSlotId: candidates[i + 1].slotId,
            reason: ev.error.safeMessage,
          };
          break;
        }
        yield ev;
        return;
      }
    }

    if (!shouldFailover) {
      if (lastError) {
        yield { type: 'error', error: lastError };
      }
      return;
    }
  }
}
