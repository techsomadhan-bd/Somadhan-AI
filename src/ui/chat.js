import { createIcon } from './icons.js';
import { t } from '../core/i18n.js';

let speechRecognizer = null;
let isRecognizing = false;

export function renderChatView(container, options = {}) {
  const {
    messages = [],
    isGenerating = false,
    selectedTone = 'toneNormal',
    onSendMessage = () => {},
    onStopGeneration = () => {},
    onRegenerate = () => {},
    onToneChange = () => {},
    lang = 'bn'
  } = options;

  container.innerHTML = '';

  const controlsBar = document.createElement('div');
  controlsBar.className = 'chat-controls';

  const toneSelect = document.createElement('select');
  toneSelect.className = 'select';
  toneSelect.setAttribute('aria-label', 'Tone');
  const tones = [
    { id: 'toneNormal', label: t('toneNormal', lang) },
    { id: 'toneConcise', label: t('toneConcise', lang) },
    { id: 'toneDetailed', label: t('toneDetailed', lang) },
    { id: 'toneTeacher', label: t('toneTeacher', lang) },
    { id: 'toneCoder', label: t('toneCoder', lang) }
  ];
  tones.forEach(tone => {
    const opt = document.createElement('option');
    opt.value = tone.id;
    opt.textContent = `🎯 ${tone.label}`;
    if (tone.id === selectedTone) opt.selected = true;
    toneSelect.appendChild(opt);
  });
  toneSelect.onchange = (e) => onToneChange(e.target.value);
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
    emptyState.innerHTML = `
      <div style="font-size: 2.2rem; margin-bottom: 8px;">✨</div>
      <h3 style="margin: 0; font-weight: 800;">${t('emptyChatTitle', lang)}</h3>
      <p class="muted-text" style="margin: 6px 0 12px;">${t('emptyChatDesc', lang)}</p>
    `;
    messageArea.appendChild(emptyState);
  } else {
    messages.forEach((msg, idx) => {
      const bubble = createMessageBubble(msg, idx, lang, onRegenerate);
      messageArea.appendChild(bubble);
    });
  }

  if (isGenerating) {
    const typingBubble = document.createElement('div');
    typingBubble.className = 'message-bubble assistant';
    typingBubble.id = 'streaming-bubble';
    typingBubble.innerHTML = `
      <div class="message-meta">
        <span>🤖 Somadhan-AI</span>
      </div>
      <div class="typing-wave">
        <span></span><span></span><span></span>
      </div>
    `;
    messageArea.appendChild(typingBubble);
  }

  const scrollFab = document.createElement('button');
  scrollFab.className = 'btn btn-pill scroll-fab';
  scrollFab.style.display = 'none';
  scrollFab.appendChild(createIcon('down', 16));
  scrollFab.onclick = () => scrollToBottom(messageArea, true);
  messageArea.appendChild(scrollFab);

  messageArea.onscroll = () => {
    const threshold = 120;
    const isNearBottom = messageArea.scrollHeight - messageArea.scrollTop - messageArea.clientHeight <= threshold;
    scrollFab.style.display = isNearBottom ? 'none' : 'inline-flex';
  };

  container.appendChild(messageArea);

  const composer = createComposer({
    isGenerating,
    lang,
    onSendMessage,
    onStopGeneration
  });
  container.appendChild(composer);

  scrollToBottom(messageArea, false);
}

export function scrollToBottom(el, smooth = true) {
  if (!el) return;
  requestAnimationFrame(() => {
    el.scrollTo({
      top: el.scrollHeight,
      behavior: smooth ? 'smooth' : 'auto'
    });
  });
}

function createMessageBubble(msg, index, lang, onRegenerate) {
  const bubble = document.createElement('div');
  bubble.className = `message-bubble ${msg.role === 'user' ? 'user' : 'assistant'}`;

  const meta = document.createElement('div');
  meta.className = 'message-meta';
  meta.innerHTML = `
    <strong>${msg.role === 'user' ? '👤 আপনি' : '🤖 ' + (msg.model || 'Somadhan-AI')}</strong>
    <span>${msg.time || ''}</span>
  `;
  bubble.appendChild(meta);

  if (msg.attachment) {
    const attachDiv = document.createElement('div');
    attachDiv.style.marginBottom = '6px';
    if (msg.attachment.type && msg.attachment.type.startsWith('image/')) {
      const img = document.createElement('img');
      img.src = msg.attachment.dataUrl;
      img.style.maxWidth = '200px';
      img.style.borderRadius = '8px';
      img.alt = 'Attachment';
      attachDiv.appendChild(img);
    } else {
      attachDiv.innerHTML = `<span class="badge">📎 ${escapeHtml(msg.attachment.name || 'ফাইল')}</span>`;
    }
    bubble.appendChild(attachDiv);
  }

  const body = document.createElement('div');
  body.className = 'message-body';
  body.innerHTML = formatMarkdown(msg.content);
  bubble.appendChild(body);

  const actions = document.createElement('div');
  actions.className = 'message-actions';

  const copyBtn = document.createElement('button');
  copyBtn.className = 'btn btn-sm';
  copyBtn.textContent = `📋 ${t('copyMsgBtn', lang)}`;
  copyBtn.onclick = async () => {
    try {
      await navigator.clipboard.writeText(msg.content);
      copyBtn.textContent = `✅ ${t('copiedBtn', lang)}`;
      setTimeout(() => (copyBtn.textContent = `📋 ${t('copyMsgBtn', lang)}`), 2000);
    } catch {
      // ignore
    }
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
  metaBar.id = 'attachment-indicator';
  composer.appendChild(metaBar);

  const row = document.createElement('div');
  row.className = 'composer-row';

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.style.display = 'none';
  fileInput.onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      currentAttachment = {
        name: file.name,
        type: file.type,
        dataUrl: event.target.result
      };
      metaBar.innerHTML = `<span class="badge ok">📎 ${escapeHtml(file.name)}</span> <button class="btn btn-sm" id="del-attach">✕</button>`;
      document.getElementById('del-attach').onclick = () => {
        currentAttachment = null;
        fileInput.value = '';
        metaBar.innerHTML = '';
      };
    };
    reader.readAsDataURL(file);
  };
  row.appendChild(fileInput);

  const attachBtn = document.createElement('button');
  attachBtn.className = 'btn';
  attachBtn.type = 'button';
  attachBtn.title = t('attachFile', lang);
  attachBtn.appendChild(createIcon('attach', 18));
  attachBtn.onclick = () => fileInput.click();
  row.appendChild(attachBtn);

  const micBtn = document.createElement('button');
  micBtn.className = 'btn';
  micBtn.type = 'button';
  micBtn.title = t('voiceInput', lang);
  micBtn.appendChild(createIcon('mic', 18));

  const textarea = document.createElement('textarea');
  textarea.className = 'textarea';
  textarea.rows = 1;
  textarea.placeholder = t('composerPlaceholder', lang);

  textarea.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      triggerSend();
    }
  };

  micBtn.onclick = () => {
    toggleVoiceRecognition(textarea, micBtn);
  };
  row.appendChild(micBtn);

  row.appendChild(textarea);

  const submitBtn = document.createElement('button');
  submitBtn.className = `btn ${isGenerating ? 'btn-danger' : 'btn-primary'}`;
  submitBtn.type = 'button';
  submitBtn.appendChild(createIcon(isGenerating ? 'stop' : 'send', 18));
  submitBtn.onclick = () => {
    if (isGenerating) {
      onStopGeneration();
    } else {
      triggerSend();
    }
  };
  row.appendChild(submitBtn);

  composer.appendChild(row);

  function triggerSend() {
    const text = textarea.value.trim();
    if (!text && !currentAttachment) return;

    if (/AIzaSy[A-Za-z0-9_-]{33}|gsk_[A-Za-z0-9]{48}/.test(text)) {
      alert(t('secretGuardWarning', lang));
      return;
    }

    onSendMessage({
      content: text,
      attachment: currentAttachment
    });

    textarea.value = '';
    currentAttachment = null;
    fileInput.value = '';
    metaBar.innerHTML = '';
    textarea.style.height = 'auto';
  }

  return composer;
}

function toggleVoiceRecognition(inputEl, micBtn) {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    alert('এই ডিভাইসে ভয়েস টাইপিং সাপোর্ট করে না। Chrome বা সমর্থিত ব্রাউজার ব্যবহার করুন।');
    return;
  }

  if (isRecognizing && speechRecognizer) {
    speechRecognizer.stop();
    return;
  }

  speechRecognizer = new SpeechRec();
  speechRecognizer.continuous = false;
  speechRecognizer.interimResults = false;
  speechRecognizer.lang = 'bn-BD';

  speechRecognizer.onstart = () => {
    isRecognizing = true;
    micBtn.style.color = 'var(--status-danger)';
    micBtn.style.borderColor = 'var(--status-danger)';
  };

  speechRecognizer.onresult = (event) => {
    const transcript = event.results[0][0].transcript;
    inputEl.value = inputEl.value ? `${inputEl.value} ${transcript}` : transcript;
  };

  speechRecognizer.onerror = () => {
    isRecognizing = false;
    micBtn.style.color = '';
    micBtn.style.borderColor = '';
  };

  speechRecognizer.onend = () => {
    isRecognizing = false;
    micBtn.style.color = '';
    micBtn.style.borderColor = '';
  };

  speechRecognizer.start();
}

function speakText(text) {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'bn-BD';
  window.speechSynthesis.speak(utterance);
}

function formatMarkdown(raw) {
  if (!raw) return '';
  let safe = escapeHtml(raw);

  safe = safe.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
    return `<pre><code>${code}</code></pre>`;
  });

  safe = safe.replace(/`([^`]+)`/g, '<code>$1</code>');
  safe = safe.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  safe = safe.replace(/\n/g, '<br/>');

  return safe;
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
