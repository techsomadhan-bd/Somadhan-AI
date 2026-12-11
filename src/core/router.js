import { getProviderSpec } from './providerRegistry.js';

export const TASK_TYPES = Object.freeze([
  'coding',
  'research',
  'long_document',
  'quick_chat',
  'vision',
  'bangla',
  'audit',
  'private',
]);

export const EXPERT_PROMPTS = Object.freeze({
  coding: 'You are a senior software engineer. Write clean, secure, tested code, explain edge cases, and reply in the user language (Bangla or English).',
  research: 'You are a careful research analyst. Separate verified facts from assumptions, cite sources accurately, and reply in the user language.',
  long_document: 'You are a precise document analyst. Summarize key points, preserve exact numbers/dates, and reply in the user language.',
  quick_chat: 'You are a helpful, concise assistant. Give clear, accurate answers in the user language (Bangla or English).',
  vision: 'You are a visual analyst. Describe only what is directly observable in the image without guessing unseen details.',
  bangla: 'আপনি একজন দক্ষ বাংলা ও ইংরেজি সহায়ক। স্পষ্ট, শুদ্ধ এবং সহজ বাংলায় উত্তর দিন।',
  audit: 'You are a web performance, SEO, and security auditor. Prioritize High/Medium/Low fixes using measured evidence only.',
  private: 'You are a private local assistant. Keep responses concise, accurate, and avoid requesting personal identifiers.',
});

const DEFAULT_PREFERENCE = Object.freeze({
  coding: ['groq', 'openrouter', 'gemini', 'ollama'],
  research: ['gemini', 'openrouter', 'groq', 'ollama'],
  long_document: ['gemini', 'openrouter', 'groq', 'ollama'],
  quick_chat: ['groq', 'gemini', 'openrouter', 'ollama'],
  vision: ['gemini', 'openrouter', 'ollama'],
  bangla: ['gemini', 'openrouter', 'groq', 'ollama'],
  audit: ['gemini', 'groq', 'openrouter', 'ollama'],
  private: ['ollama'],
});

const MENTION_MAP = Object.freeze({
  '@gemini': 'gemini',
  '@groq': 'groq',
  '@openrouter': 'openrouter',
  '@local': 'ollama',
  '@ollama': 'ollama',
});

export function extractMentionOverride(prompt = '') {
  const lower = String(prompt).toLowerCase();
  for (const [token, providerId] of Object.entries(MENTION_MAP)) {
    if (lower.includes(token)) return providerId;
  }
  return null;
}

export function detectTaskType({
  prompt = '',
  attachments = [],
  privacyLevel = 'normal',
  manualTaskType = null,
} = {}) {
  const text = String(prompt || '');

  if (privacyLevel === 'private') {
    return { taskType: 'private', confidence: 1, detector: 'manual_override' };
  }

  if (manualTaskType && TASK_TYPES.includes(manualTaskType)) {
    return { taskType: manualTaskType, confidence: 1, detector: 'manual_override' };
  }

  const mention = extractMentionOverride(text);
  if (mention === 'ollama') {
    return { taskType: 'private', confidence: 0.95, detector: 'manual_override', mentionProviderId: 'ollama' };
  }

  if (
    attachments.some((a) => String(a?.mimeType || '').startsWith('image/')) ||
    /\b(image|screenshot|photo|diagram)\b/i.test(text) ||
    /(ছবি|স্ক্রিনশট)/.test(text)
  ) {
    return { taskType: 'vision', confidence: 0.92, detector: 'attachment_rule' };
  }

  if (
    attachments.some((a) => String(a?.mimeType || '').includes('pdf')) ||
    text.length >= 3500 ||
    /\b(summarize this document|long document|full pdf)\b/i.test(text) ||
    /(বড় ডকুমেন্ট|পিডিএফ সারাংশ)/.test(text)
  ) {
    return { taskType: 'long_document', confidence: 0.9, detector: 'attachment_rule' };
  }

  if (
    /\b(lighthouse|pagespeed|seo audit|security headers|robots\.txt|website audit)\b/i.test(text) ||
    /(ওয়েবসাইট অডিট|এসইও অডিট)/.test(text)
  ) {
    return { taskType: 'audit', confidence: 0.9, detector: 'keyword_rule' };
  }

  if (
    /\b(research|sources|citations|latest news|fact check)\b/i.test(text) ||
    /(রিসার্চ|তথ্যসূত্র|গবেষণা)/.test(text)
  ) {
    return { taskType: 'research', confidence: 0.88, detector: 'keyword_rule' };
  }

  if (
    text.includes('```') ||
    /\b(code|debug|bug|function|class|javascript|typescript|python|html|css|sql|api error)\b/i.test(text) ||
    /(কোড|প্রোগ্রামিং|বাগ ফিক্স)/.test(text)
  ) {
    return { taskType: 'coding', confidence: 0.9, detector: 'keyword_rule' };
  }

  const banglaChars = (text.match(/[\u0980-\u09FF]/g) || []).length;
  if (banglaChars >= 4 && banglaChars / Math.max(1, text.trim().length) >= 0.25) {
    return { taskType: 'bangla', confidence: 0.85, detector: 'keyword_rule' };
  }

  return { taskType: 'quick_chat', confidence: 0.75, detector: 'keyword_rule' };
}

export function route({
  prompt = '',
  attachments = [],
  configuredSlots = [],
  cooldowns = {},
  privacyLevel = 'normal',
  manualSlotId = null,
  manualModelId = null,
  manualTaskType = null,
  modelsByProvider = {},
  now = Date.now(),
} = {}) {
  const detection = detectTaskType({ prompt, attachments, privacyLevel, manualTaskType });
  const effectivePrivacy = privacyLevel === 'private' || detection.taskType === 'private'
    ? 'private'
    : 'normal';

  const eligibleSlots = configuredSlots.filter((slot) => {
    if (!slot || !slot.slotId) return false;
    const spec = getProviderSpec(slot.providerId);
    if (!spec) return false;
    if (effectivePrivacy === 'private' && !spec.isLocal) return false;
    const coolUntil = cooldowns[slot.slotId] || 0;
    return coolUntil <= now;
  });

  const mentionProvider = extractMentionOverride(prompt);
  let orderedSlots = [];
  let detector = detection.detector;
  let reason = `Best free fit for ${detection.taskType}`;

  if (manualSlotId) {
    const picked = eligibleSlots.find((s) => s.slotId === manualSlotId);
    if (picked) {
      orderedSlots = [picked, ...eligibleSlots.filter((s) => s.slotId !== manualSlotId)];
      detector = 'manual_override';
      reason = `Manual selection (${picked.providerId})`;
    }
  } else if (mentionProvider) {
    const matched = eligibleSlots.filter((s) => s.providerId === mentionProvider);
    if (matched.length > 0) {
      orderedSlots = [...matched, ...eligibleSlots.filter((s) => s.providerId !== mentionProvider)];
      detector = 'manual_override';
      reason = `@mention override (${mentionProvider})`;
    }
  }

  if (orderedSlots.length === 0) {
    const pref = DEFAULT_PREFERENCE[detection.taskType] || DEFAULT_PREFERENCE.quick_chat;
    orderedSlots = [...eligibleSlots].sort((a, b) => {
      const ia = pref.indexOf(a.providerId);
      const ib = pref.indexOf(b.providerId);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
  }

  const safeChain = orderedSlots.filter((slot) => {
    const spec = getProviderSpec(slot.providerId);
    return effectivePrivacy === 'private' ? Boolean(spec?.isLocal) : true;
  });

  const primary = safeChain[0] || null;
  const primarySpec = primary ? getProviderSpec(primary.providerId) : null;
  const synced = primary ? modelsByProvider[primary.providerId] : null;
  const selectedModelId = manualModelId || (Array.isArray(synced) && synced[0]?.id) || primarySpec?.defaultModel || '';

  return {
    taskType: detection.taskType,
    confidence: detection.confidence,
    detector,
    selectedSlotId: primary ? primary.slotId : null,
    selectedProviderId: primary ? primary.providerId : null,
    selectedModelId,
    fallbackChain: safeChain.map((s) => s.slotId),
    privacyLevel: effectivePrivacy,
    systemPrompt: EXPERT_PROMPTS[detection.taskType] || EXPERT_PROMPTS.quick_chat,
    reason: primary ? reason : (effectivePrivacy === 'private' ? 'No local Ollama provider configured for Private mode' : 'No active provider available'),
  };
}
