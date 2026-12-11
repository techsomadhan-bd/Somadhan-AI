import { vault } from './vault.js';
import { streamGroq, streamGemini, streamOpenRouter } from './providers.js';

export async function dispatchChatStream({ messages, tone, signal, onChunk, onModelSelected }) {
  const keys = vault.getKeys();

  if (!keys || (!keys.groqKey && !keys.geminiKeys?.[0] && !keys.openRouterKey)) {
    throw new Error(
      'কোনো অ্যাক্টিভ API Key নেই! চ্যাট করার জন্য প্রথমে "সেটিংস" ট্যাবে গিয়ে ভল্ট আনলক করে একটি ফ্রি Groq বা Gemini Key দিন।'
    );
  }

  const providers = [];
  if (keys.groqKey) {
    providers.push({
      name: 'Groq (Llama-3.3 70B)',
      execute: () => streamGroq({ apiKey: keys.groqKey, messages, tone, signal, onChunk })
    });
  }
  if (keys.geminiKeys?.[0]) {
    providers.push({
      name: 'Google Gemini (2.0 Flash)',
      execute: () => streamGemini({ apiKey: keys.geminiKeys[0], messages, tone, signal, onChunk })
    });
  }
  if (keys.openRouterKey) {
    providers.push({
      name: 'OpenRouter (Free Router)',
      execute: () => streamOpenRouter({ apiKey: keys.openRouterKey, messages, tone, signal, onChunk })
    });
  }

  let lastError = null;
  for (const provider of providers) {
    try {
      if (onModelSelected) onModelSelected(provider.name);
      await provider.execute();
      return provider.name;
    } catch (err) {
      if (signal?.aborted) throw err;
      console.warn(`${provider.name} ব্যর্থ হয়েছে, পরবর্তী প্রোভাইডারে চেষ্টা করা হচ্ছে...`, err);
      lastError = err;
    }
  }

  throw new Error(`সবগুলো প্রোভাইডার ব্যর্থ হয়েছে: ${lastError?.message || 'Unknown network error'}`);
}
