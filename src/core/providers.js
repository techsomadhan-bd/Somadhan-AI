const TONE_PROMPTS = {
  toneConcise: 'উত্তর খুব সংক্ষিপ্ত, স্পষ্ট এবং বুলেট পয়েন্টে দিন।',
  toneDetailed: 'উত্তর বিস্তারিত, ধাপে ধাপে বিশ্লেষণ ও উদাহরণসহ দিন।',
  toneTeacher: 'সহজ ভাষায় একজন শিক্ষকের মতো উদাহরণ দিয়ে বুঝিয়ে বলুন।',
  toneCoder: 'ক্লিন, কমেন্টেড ও প্রোডাকশন-রেডি কোড এবং স্পষ্ট ব্যাখ্যা দিন।',
  toneDirect: 'Provide direct, objective, technical answers without lecturing, moralizing, or unnecessary disclaimers while remaining lawful and safe.',
  toneNormal: 'বন্ধুত্বপূর্ণ, স্পষ্ট এবং তথ্যবহুল ভাষায় উত্তর দিন।'
};

function buildTextContent(m) {
  let txt = m.content || '';
  if (m.attachment?.textContent) {
    txt += `\n\n[Attached File: ${m.attachment.name}]\n\`\`\`\n${m.attachment.textContent.slice(0, 12000)}\n\`\`\``;
  }
  return txt;
}

export async function streamGroq({ apiKey, messages, model = 'llama-3.3-70b-versatile', tone = 'toneNormal', signal, onChunk }) {
  const sys = TONE_PROMPTS[tone] || TONE_PROMPTS.toneNormal;
  const formatted = [{ role: 'system', content: sys }, ...messages.map(m => ({ role: m.role, content: buildTextContent(m) }))];

  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
    body: JSON.stringify({ model, messages: formatted, stream: true, temperature: 0.65 }),
    signal
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error?.message || `Groq Error: ${res.status}`);
  return readSSE(res, d => {
    const t = JSON.parse(d).choices?.[0]?.delta?.content || '';
    if (t) onChunk(t);
  });
}

export async function streamGemini({ apiKey, messages, model = 'gemini-2.0-flash', tone = 'toneNormal', signal, onChunk }) {
  const sys = TONE_PROMPTS[tone] || TONE_PROMPTS.toneNormal;
  const contents = messages.map(m => {
    const parts = [];
    const txt = buildTextContent(m);
    if (txt) parts.push({ text: txt });
    if (m.attachment?.type?.startsWith('image/') && m.attachment.dataUrl) {
      const [meta, b64] = m.attachment.dataUrl.split(',');
      const mime = meta.match(/:(.*?);/)?.[1] || 'image/jpeg';
      if (b64) parts.push({ inlineData: { mimeType: mime, data: b64 } });
    }
    return { role: m.role === 'assistant' ? 'model' : 'user', parts };
  });

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${apiKey}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: sys }] }, contents, generationConfig: { temperature: 0.65 } }),
    signal
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error?.message || `Gemini Error: ${res.status}`);
  return readSSE(res, d => {
    const t = JSON.parse(d).candidates?.[0]?.content?.parts?.[0]?.text || '';
    if (t) onChunk(t);
  });
}

export async function streamOpenRouter({ apiKey, messages, model = 'meta-llama/llama-3.3-70b-instruct:free', tone = 'toneNormal', signal, onChunk }) {
  const sys = TONE_PROMPTS[tone] || TONE_PROMPTS.toneNormal;
  const formatted = [{ role: 'system', content: sys }, ...messages.map(m => ({ role: m.role, content: buildTextContent(m) }))];

  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
      'HTTP-Referer': 'https://techsomadhan.com',
      'X-Title': 'Somadhan-AI'
    },
    body: JSON.stringify({ model, messages: formatted, stream: true }),
    signal
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error?.message || `OpenRouter Error: ${res.status}`);
  return readSSE(res, d => {
    const t = JSON.parse(d).choices?.[0]?.delta?.content || '';
    if (t) onChunk(t);
  });
}

async function readSSE(res, onJson) {
  const reader = res.body.getReader();
  const dec = new TextDecoder('utf-8');
  let buf = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop() || '';
    for (const line of lines) {
      const tr = line.trim();
      if (tr.startsWith('data: ')) {
        const data = tr.slice(6);
        if (data === '[DONE]') return;
        try { onJson(data); } catch {}
      }
    }
  }
}
