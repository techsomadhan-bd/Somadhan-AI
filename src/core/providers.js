// ১০০% ফ্রি AI প্রোভাইডার ক্লায়েন্ট (Groq, Gemini, OpenRouter)

const TONE_PROMPTS = {
  toneConcise: 'উত্তর খুব সংক্ষিপ্ত, স্পষ্ট এবং বুলেট পয়েন্ট আকারে বাংলায় দিন। অপ্রয়োজনীয় কথা বাদ দিন।',
  toneDetailed: 'উত্তর অত্যন্ত বিস্তারিত, ধাপে ধাপে গভীর বিশ্লেষণ ও প্রাসঙ্গিক উদাহরণসহ দিন।',
  toneTeacher: 'একজন শিক্ষকের মতো সহজ-সরল ভাষায় সুন্দর উদাহরণ দিয়ে বুঝিয়ে বলুন।',
  toneCoder: 'একজন অভিজ্ঞ প্রোগ্রামারের মতো ক্লিন, কমেন্টেড ও প্রোডাকশন-রেডি কোড এবং স্পষ্ট ব্যাখ্যা দিন।',
  toneNormal: 'বন্ধুত্বপূর্ণ, স্পষ্ট এবং তথ্যবহুল ভাষায় উত্তর দিন।'
};

export async function streamGroq({ apiKey, messages, tone = 'toneNormal', signal, onChunk }) {
  const systemPrompt = TONE_PROMPTS[tone] || TONE_PROMPTS.toneNormal;
  const formattedMessages = [
    { role: 'system', content: systemPrompt },
    ...messages.map(m => ({ role: m.role, content: m.content }))
  ];

  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: 'llama-3.3-70b-versatile',
      messages: formattedMessages,
      stream: true,
      temperature: 0.6
    }),
    signal
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `Groq API Error: ${res.status}`);
  }

  return readEventStream(res, chunk => {
    try {
      const parsed = JSON.parse(chunk);
      const text = parsed.choices?.[0]?.delta?.content || '';
      if (text) onChunk(text);
    } catch {
      // json chunk boundary
    }
  });
}

export async function streamGemini({ apiKey, messages, tone = 'toneNormal', signal, onChunk }) {
  const systemInstruction = TONE_PROMPTS[tone] || TONE_PROMPTS.toneNormal;
  
  const contents = messages.map(m => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }]
  }));

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:streamGenerateContent?alt=sse&key=${apiKey}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents,
      generationConfig: { temperature: 0.6 }
    }),
    signal
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `Gemini API Error: ${res.status}`);
  }

  return readEventStream(res, chunk => {
    try {
      const parsed = JSON.parse(chunk);
      const text = parsed.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (text) onChunk(text);
    } catch {
      // json boundary
    }
  });
}

export async function streamOpenRouter({ apiKey, messages, tone = 'toneNormal', signal, onChunk }) {
  const systemPrompt = TONE_PROMPTS[tone] || TONE_PROMPTS.toneNormal;
  const formattedMessages = [
    { role: 'system', content: systemPrompt },
    ...messages.map(m => ({ role: m.role, content: m.content }))
  ];

  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
      'HTTP-Referer': 'https://techsomadhan.com',
      'X-Title': 'Somadhan-AI'
    },
    body: JSON.stringify({
      model: 'meta-llama/llama-3.3-70b-instruct:free',
      messages: formattedMessages,
      stream: true
    }),
    signal
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `OpenRouter API Error: ${res.status}`);
  }

  return readEventStream(res, chunk => {
    try {
      const parsed = JSON.parse(chunk);
      const text = parsed.choices?.[0]?.delta?.content || '';
      if (text) onChunk(text);
    } catch {
      // boundary
    }
  });
}

async function readEventStream(response, onData) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith('data: ')) {
        const payload = trimmed.slice(6);
        if (payload === '[DONE]') return;
        onData(payload);
      }
    }
  }
}
