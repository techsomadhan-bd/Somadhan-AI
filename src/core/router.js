import { vault } from './vault.js';
import { streamGroq, streamGemini, streamOpenRouter } from './providers.js';

export async function dispatchChatStream({ messages, tone, selectedModel = 'auto', signal, onChunk, onModelSelected }) {
  const keys = vault.getKeys();
  if (!keys || (!keys.groqKey && !keys.geminiKeys?.[0] && !keys.openRouterKey)) {
    throw new Error('কোনো API Key নেই! সেটিংস ট্যাবে গিয়ে ভল্ট আনলক করে ফ্রি Groq বা Gemini Key দিন।');
  }

  const hasImage = messages.some(m => m.attachment?.type?.startsWith('image/'));
  const queue = [];
  const added = new Set();

  const addTask = (key, name, run) => {
    if (added.has(key)) return;
    added.add(key);
    queue.push({ name, run });
  };

  if (selectedModel !== 'auto') {
    const [prov, ...rest] = selectedModel.split(':');
    const modelId = rest.join(':');
    if (prov === 'groq' && keys.groqKey) {
      addTask(`groq:${modelId}`, `Groq (${modelId})`, () => streamGroq({ apiKey: keys.groqKey, messages, model: modelId, tone, signal, onChunk }));
    }
    if (prov === 'gemini' && keys.geminiKeys?.[0]) {
      addTask(`gemini:${modelId}`, `Gemini (${modelId})`, () => streamGemini({ apiKey: keys.geminiKeys[0], messages, model: modelId, tone, signal, onChunk }));
    }
    if (prov === 'openrouter' && keys.openRouterKey) {
      addTask(`openrouter:${modelId}`, `OpenRouter (${modelId.split('/')[1] || modelId})`, () => streamOpenRouter({ apiKey: keys.openRouterKey, messages, model: modelId, tone, signal, onChunk }));
    }
  }

  if (hasImage && keys.geminiKeys?.[0]) {
    addTask('gemini:gemini-3.8-flash', 'Gemini Vision (3.8 Flash)', () => streamGemini({ apiKey: keys.geminiKeys[0], messages, model: 'gemini-3.8-flash', tone, signal, onChunk }));
  }
  if (keys.groqKey) {
    addTask('groq:llama-3.3-70b-versatile', 'Groq (Llama-3.3 70B)', () => streamGroq({ apiKey: keys.groqKey, messages, model: 'llama-3.3-70b-versatile', tone, signal, onChunk }));
  }
  if (keys.geminiKeys?.[0]) {
    addTask('gemini:gemini-3.8-flash', 'Google Gemini (3.8 Flash)', () => streamGemini({ apiKey: keys.geminiKeys[0], messages, model: 'gemini-3.8-flash', tone, signal, onChunk }));
  }
  if (keys.openRouterKey) {
    addTask('openrouter:meta-llama/llama-3.3-70b-instruct:free', 'OpenRouter (Free Llama-3.3)', () => streamOpenRouter({ apiKey: keys.openRouterKey, messages, model: 'meta-llama/llama-3.3-70b-instruct:free', tone, signal, onChunk }));
  }

  const errors = [];
  for (const item of queue) {
    try {
      if (onModelSelected) onModelSelected(item.name);
      await item.run();
      return item.name;
    } catch (err) {
      if (signal?.aborted) throw err;
      errors.push(`${item.name}: ${err.message}`);
    }
  }
  throw new Error(errors.join(' | ') || 'Network Error');
}
