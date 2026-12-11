import { createIcon } from './icons.js';
import { t } from '../core/i18n.js';

let speechRecognizer = null;
let isRecognizing = false;

export function renderChatView(container, options = {}) {
  const {
    messages = [],
    isGenerating = false,
    selectedTone = 'toneNormal',
    selectedModel = 'auto',
    onSendMessage = () => {},
    onStopGeneration = () => {},
    onRegenerate = () => {},
    onToneChange = () => {},
    onModelChange = () => {},
    lang = 'bn'
  } = options;

  container.innerHTML = '';

  const controlsBar = document.createElement('div');
  controlsBar.className = 'chat-controls';

  const modelSelect = document.createElement('select');
  modelSelect.className = 'select';
  const models = [
    { id: 'auto', label: '🤖 Auto Router (Best)' },
    { id: 'groq:llama-3.3-70b-versatile', label: '⚡ Groq Llama-3.3 70B' },
    { id: 'groq:deepseek-r1-distill-llama-70b', label: '🧠 Groq DeepSeek-R1 70B' },
    { id: 'groq:llama-3.1-8b-instant', label: '🚀 Groq Llama-3.1 8B' },
    { id: 'gemini:gemini-2.0-flash', label: '✨ Gemini 2.0 Flash' },
    { id: 'openrouter:nousresearch/hermes-3-llama-3.1-405b:free', label: '🔓 OpenRouter Hermes-3 (Direct)' }
  ];
  models.forEach(m => {
    const opt = document.createElement('option');
    opt.value = m.id;
    opt.textContent = m.label;
    if (m.id === selectedModel) opt.selected = true;
    modelSelect.appendChild(opt);
  });
  modelSelect.onchange = e => onModelChange(e.target.value);
  controlsBar.appendChild(modelSelect);

  const toneSelect = document.createElement('select');
  toneSelect.className = 'select';
  const tones = [
    { id: 'toneNormal', label: `🎯 ${t('toneNormal', lang)}` },
    { id: 'toneDirect', label: '⚡ সরাসরি (No-Lecture)' },
    { id: 'toneConcise', label: `✂️ ${t('toneConcise', lang)}` },
    { id: 'toneDetailed', label: `📚 ${t('toneDetailed', lang)}` },
    { id: 'toneTeacher', label: `👨‍🏫 ${t('toneTeacher', lang)}` },
    { id: 'toneCoder', label: `💻 ${t('toneCoder', lang)}` }
  ];
  tones.forEach(tone => {
    const opt = document.createElement('option');
    opt.value = tone.id;
    opt.textContent = tone.label;
    if (tone.id === selectedTone) opt.selected = true;
    toneSelect.appendChild(opt);
  });
  toneSelect.onchange = e => onToneChange(e.target.value);
  controlsBar.appendChild(toneSelect);

  container.appendChild(controlsBar);

  const messageArea = document.createElement('div');
  messageArea.className = 'main-area';
  messageArea.id = 'chat-messages-container';

  if (messages.length === 0) {
    const emptyState = document.createElement('div');
    emptyState.className = 'vault-card';
    emptyState.style.margin = 'auto';
    emptyState.style.textAlign = 'center';
    emptyState.innerHTML = `<div style="font-size:2rem;">✨</div><h3 style="margin:6px 0;">${t('emptyChatTitle', lang)}</h3><p class="muted-text">${t('emptyChatDesc', lang)}</p>`;
    messageArea.appendChild(emptyState);
  } else {
    messages.forEach((msg, idx) => messageArea.appendChild(createMessageBubble(msg, idx, lang, onRegenerate)));
  }

  if (isGenerating) {
    const typingBubble = document.createElement('div');
    typingBubble.className = 'message-bubble assistant';
    typingBubble.id = 'streaming-bubble';
    typingBubble.innerHTML = `<div class="message-meta"><span>🤖 Somadhan-AI</span></div><div class="typing-wave"><span></span><span></span><span></span></div>`;
    messageArea.appendChild(typingBubble);
  }

  const scrollFab = document.createElement('button');
  scrollFab.className = 'btn btn-pill scroll-fab';
  scrollFab.style.display = 'none';
  scrollFab.appendChild(createIcon('down', 16));
  scrollFab.onclick = () => scrollToBottom(messageArea, true);
  messageArea.appendChild(scrollFab);

  messageArea.onscroll = () => {
    const nearBottom = messageArea.scrollHeight - messageArea.scrollTop - messageArea.clientHeight <= 120;
    scrollFab.style.display = nearBottom ? 'none' : 'inline-flex';
  };

  container.appendChild(messageArea);
  container.appendChild(createComposer({ isGenerating, lang, onSendMessage, onStopGeneration }));
  scrollToBottom(messageArea, false);
}

export function scrollToBottom(el, smooth = true) {
  if (!el) return;
  requestAnimationFrame(() => el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' }));
}

function createMessageBubble(msg, index, lang, onRegenerate) {
  const bubble = document.createElement('div');
  bubble.className = `message-bubble ${msg.role === 'user' ? 'user' : 'assistant'}`;

  const meta = document.createElement('div');
  meta.className = 'message-meta';
  meta.innerHTML = `<strong>${msg.role === 'user' ? '👤 আপনি' : '🤖 ' + (msg.model || 'Somadhan-AI')}</strong><span>${msg.time || ''}</span>`;
  bubble.appendChild(meta);

  if (msg.attachment) {
    const attachDiv = document.createElement('div');
    attachDiv.style.marginBottom = '6px';
    if (msg.attachment.type?.startsWith('image/') && msg.attachment.dataUrl) {
      const img = document.createElement('img');
      img.src = msg.attachment.dataUrl;
      img.style.maxWidth = '200px';
      img.style.borderRadius = '8px';
      attachDiv.appendChild(img);
    } else {
      attachDiv.innerHTML = `<span class="badge">📎 ${escapeHtml(msg.attachment.name || 'File')}</span>`;
    }
    bubble.appendChild(attachDiv);
  }

  const body = document.createElement('div');
  body.className = 'message-body';
  body.innerHTML = formatMarkdown(msg.content);

  body.querySelectorAll('pre').forEach(pre => {
    const cBtn = document.createElement('button');
    cBtn.className = 'btn btn-sm';
    cBtn.textContent = `📋 ${t('copyCodeBtn', lang)}`;
    cBtn.style.marginTop = '6px';
    cBtn.onclick = async () => {
      await navigator.clipboard.writeText(pre.querySelector('code')?.textContent || pre.textContent);
      cBtn.textContent = `✅ ${t('copiedBtn', lang)}`;
      setTimeout(() => (cBtn.textContent = `📋 ${t('copyCodeBtn', lang)}`), 1800);
    };
    pre.after(cBtn);
  });

  bubble.appendChild(body);

  const actions = document.createElement('div');
  actions.className = 'message-actions';

  const copyBtn = document.createElement('button');
  copyBtn.className = 'btn btn-sm';
  copyBtn.textContent = `📋 ${t('copyMsgBtn', lang)}`;
  copyBtn.onclick = async () => {
    await navigator.clipboard.writeText(msg.content);
    copyBtn.textContent = `✅ ${t('copiedBtn', lang)}`;
    setTimeout(() => (copyBtn.textContent = `📋 ${t('copyMsgBtn', lang)}`), 2000);
  };
  actions.appendChild(copyBtn);

  if (msg.role === 'assistant') {
    const speakBtn = document.createElement('button');
    speakBtn.className = 'btn btn-sm';
    speakBtn.textContent = `🔊 ${t('speakBtn', lang)}`;
    speakBtn.onclick = () => speakText(msg.content);
    actions.appendChild(speakBtn);

    const regenBtn = document.createElement('button');
    regenBtn.className = 'btn btn-sm';
    regenBtn.textContent = `🔄 ${t('regenerateBtn', lang)}`;
    regenBtn.onclick = () => onRegenerate(index);
    actions.appendChild(regenBtn);
  }

  bubble.appendChild(actions);
  return bubble;
}

function createComposer({ isGenerating, lang, onSendMessage, onStopGeneration }) {
  const composer = document.createElement('div');
  composer.className = 'composer';
  let currentAttachment = null;

  const metaBar = document.createElement('div');
  metaBar.className = 'composer-meta-bar';
  composer.appendChild(metaBar);

  const row = document.createElement('div');
  row.className = 'composer-row';

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.style.display = 'none';
  fileInput.onchange = e => {
    const file = e.target.files[0];
    if (!file) return;
    const isText = file.type.startsWith('text/') || /\.(txt|md|js|ts|py|json|css|html|csv)$/i.test(file.name);
    const reader = new FileReader();
    reader.onload = ev => {
      currentAttachment = isText
        ? { name: file.name, type: 'text/plain', textContent: ev.target.result }
        : { name: file.name, type: file.type, dataUrl: ev.target.result };
      metaBar.innerHTML = `<span class="badge ok">📎 ${escapeHtml(file.name)}</span> <button class="btn btn-sm" id="del-attach">✕</button>`;
      metaBar.querySelector('#del-attach').onclick = () => {
        currentAttachment = null;
        fileInput.value = '';
        metaBar.innerHTML = '';
      };
    };
    isText ? reader.readAsText(file) : reader.readAsDataURL(file);
  };
  row.appendChild(fileInput);

  const attachBtn = document.createElement('button');
  attachBtn.className = 'btn';
  attachBtn.type = 'button';
  attachBtn.appendChild(createIcon('attach', 18));
  attachBtn.onclick = () => fileInput.click();
  row.appendChild(attachBtn);

  const micBtn = document.createElement('button');
  micBtn.className = 'btn';
  micBtn.type = 'button';
  micBtn.appendChild(createIcon('mic', 18));
  row.appendChild(micBtn);

  const textarea = document.createElement('textarea');
  textarea.className = 'textarea';
  textarea.rows = 1;
  textarea.placeholder = t('composerPlaceholder', lang);
  textarea.onkeydown = e => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      triggerSend();
    }
  };
  micBtn.onclick = () => toggleVoice(textarea, micBtn);
  row.appendChild(textarea);

  const submitBtn = document.createElement('button');
  submitBtn.className = `btn ${isGenerating ? 'btn-danger' : 'btn-primary'}`;
  submitBtn.type = 'button';
  submitBtn.appendChild(createIcon(isGenerating ? 'stop' : 'send', 18));
  submitBtn.onclick = () => (isGenerating ? onStopGeneration() : triggerSend());
  row.appendChild(submitBtn);

  composer.appendChild(row);

  function triggerSend() {
    const text = textarea.value.trim();
    if (!text && !currentAttachment) return;
    if (/AIzaSy[A-Za-z0-9_-]{33}|gsk_[A-Za-z0-9]{48}/.test(text)) {
      alert(t('secretGuardWarning', lang));
      return;
    }
    onSendMessage({ content: text, attachment: currentAttachment });
    textarea.value = '';
    currentAttachment = null;
    fileInput.value = '';
    metaBar.innerHTML = '';
  }

  return composer;
}

function toggleVoice(inputEl, micBtn) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return alert('ভয়েস টাইপিং এই ব্রাউজারে সাপোর্ট করে না।');
  if (isRecognizing && speechRecognizer) return speechRecognizer.stop();
  speechRecognizer = new SR();
  speechRecognizer.lang = 'bn-BD';
  speechRecognizer.onstart = () => { isRecognizing = true; micBtn.style.color = 'var(--status-danger)'; };
  speechRecognizer.onresult = e => { inputEl.value += (inputEl.value ? ' ' : '') + e.results[0][0].transcript; };
  speechRecognizer.onend = () => { isRecognizing = false; micBtn.style.color = ''; };
  speechRecognizer.start();
}

function speakText(text) {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'bn-BD';
  window.speechSynthesis.speak(u);
}

function formatMarkdown(raw) {
  if (!raw) return '';
  let safe = escapeHtml(raw);
  safe = safe.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_, _l, code) => `<pre><code>${code}</code></pre>`);
  safe = safe.replace(/`([^`]+)`/g, '<code>$1</code>');
  safe = safe.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  return safe.replace(/\n/g, '<br/>');
}

function escapeHtml(str) {
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}
