import { vault } from './vault.js';
import { streamGroq, streamGemini, streamOpenRouter } from './providers.js';

export async function dispatchChatStream({ messages, tone, selectedModel = 'auto', signal, onChunk, onModelSelected }) {
  const keys = vault.getKeys();
  if (!keys || (!keys.groqKey && !keys.geminiKeys?.[0] && !keys.openRouterKey)) {
    throw new Error('কোনো API Key নেই! সেটিংস ট্যাবে গিয়ে ভল্ট আনলক করে ফ্রি Groq বা Gemini Key দিন।');
  }

  const hasImage = messages.some(m => m.attachment?.type?.startsWith('image/'));
  const queue = [];

  if (selectedModel !== 'auto') {
    const [prov, ...rest] = selectedModel.split(':');
    const modelId = rest.join(':');
    if (prov === 'groq' && keys.groqKey) queue.push({ name: `Groq (${modelId})`, run: () => streamGroq({ apiKey: keys.groqKey, messages, model: modelId, tone, signal, onChunk }) });
    if (prov === 'gemini' && keys.geminiKeys?.[0]) queue.push({ name: `Gemini (${modelId})`, run: () => streamGemini({ apiKey: keys.geminiKeys[0], messages, model: modelId, tone, signal, onChunk }) });
    if (prov === 'openrouter' && keys.openRouterKey) queue.push({ name: `OpenRouter (${modelId.split('/')[1] || modelId})`, run: () => streamOpenRouter({ apiKey: keys.openRouterKey, messages, model: modelId, tone, signal, onChunk }) });
  }

  if (hasImage && keys.geminiKeys?.[0]) {
    queue.push({ name: 'Gemini Vision (2.0 Flash)', run: () => streamGemini({ apiKey: keys.geminiKeys[0], messages, tone, signal, onChunk }) });
  }
  if (keys.groqKey) queue.push({ name: 'Groq (Llama-3.3 70B)', run: () => streamGroq({ apiKey: keys.groqKey, messages, tone, signal, onChunk }) });
  if (keys.geminiKeys?.[0]) queue.push({ name: 'Google Gemini (2.0 Flash)', run: () => streamGemini({ apiKey: keys.geminiKeys[0], messages, tone, signal, onChunk }) });
  if (keys.openRouterKey) queue.push({ name: 'OpenRouter (Free Llama-3.3)', run: () => streamOpenRouter({ apiKey: keys.openRouterKey, messages, tone, signal, onChunk }) });

  let lastErr = null;
  for (const item of queue) {
    try {
      if (onModelSelected) onModelSelected(item.name);
      await item.run();
      return item.name;
    } catch (err) {
      if (signal?.aborted) throw err;
      lastErr = err;
    }
  }
  throw new Error(`সব প্রোভাইডার ব্যর্থ হয়েছে: ${lastErr?.message || 'Network Error'}`);
}
