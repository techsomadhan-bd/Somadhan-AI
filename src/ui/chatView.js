import { compactConversationMessages, estimateTokensBanglaAware } from '../core/banglaCompaction.js';
import { executeWithFailover } from '../core/failoverRunner.js';
import { t } from '../core/i18n.js';
import { getProviderSpec } from '../core/providerRegistry.js';
import { route } from '../core/router.js';
import { scanForSecrets } from '../core/secretGuard.js';
import { recordProviderUsage } from '../core/usageTracker.js';
import { saveChat, setMeta } from '../storage/db.js';
import { createIcon } from './icons.js';
import { createThrottledStreamRenderer } from './streamThrottle.js';

const SUGGESTIONS_BN = [
  'বাংলায় একটি সুন্দর জীবনবৃত্তান্ত (CV) ফরম্যাট লিখে দাও',
  'একটি রেসপন্সিভ ওয়েবসাইটের জন্য JavaScript কোড অপটিমাইজ টিপস দাও',
  'বাংলাদেশের ফ্রিল্যান্সারদের জন্য সেরা স্কিলগুলো কী কী?',
];
const SUGGESTIONS_EN = [
  'Write a clean JavaScript async retry helper with tests',
  'Summarize top SEO & speed fixes for a mobile website',
  'Explain how PBKDF2 and AES-GCM protect keys locally',
];

export function renderChatView({
  shell,
  state,
  slots,
  activeChat,
  getAvailableModels,
  makeAdapter,
  renderSafeMarkdown,
  render,
}) {
  if (state.selectedSlotId !== 'auto' && !slots.some((s) => s.slotId === state.selectedSlotId)) {
    state.selectedSlotId = 'auto';
  }
  const manualSlot = state.selectedSlotId === 'auto'
    ? null
    : slots.find((s) => s.slotId === state.selectedSlotId) || null;

  const controls = document.createElement('div');
  controls.className = 'chat-controls';

  const slotSelect = document.createElement('select');
  slotSelect.className = 'select';
  slotSelect.setAttribute('aria-label', 'Provider');

  const autoOpt = document.createElement('option');
  autoOpt.value = 'auto';
  autoOpt.textContent = t(state.lang, 'autoRouterOpt');
  if (state.selectedSlotId === 'auto') autoOpt.selected = true;
  slotSelect.appendChild(autoOpt);

  for (const s of slots) {
    const opt = document.createElement('option');
    opt.value = s.slotId;
    opt.textContent = `${s.label} (${s.maskedKey})`;
    if (s.slotId === state.selectedSlotId) opt.selected = true;
    slotSelect.appendChild(opt);
  }
  slotSelect.onchange = () => {
    state.selectedSlotId = slotSelect.value;
    state.selectedModelId = '';
    render();
  };

  const modelSelect = document.createElement('select');
  modelSelect.className = 'select';
  modelSelect.setAttribute('aria-label', 'Model');
  if (manualSlot) {
    const models = getAvailableModels(manualSlot.providerId);
    if (!state.selectedModelId || !models.some((m) => m.id === state.selectedModelId)) {
      state.selectedModelId = models[0]?.id || '';
    }
    for (const m of models) {
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = m.id;
      if (m.id === state.selectedModelId) opt.selected = true;
      modelSelect.appendChild(opt);
    }
    modelSelect.onchange = () => {
      state.selectedModelId = modelSelect.value;
    };
  } else {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'Smart Model';
    modelSelect.appendChild(opt);
  }

  const privBtn = document.createElement('button');
  privBtn.type = 'button';
  privBtn.className = state.privacyLevel === 'private' ? 'btn btn-sm btn-primary' : 'btn btn-sm';
  privBtn.textContent = state.privacyLevel === 'private' ? t(state.lang, 'privacyPrivate') : t(state.lang, 'privacyNormal');
  privBtn.onclick = () => {
    state.privacyLevel = state.privacyLevel === 'private' ? 'normal' : 'private';
    render();
  };

  controls.append(slotSelect, modelSelect, privBtn);
  shell.appendChild(controls);

  const main = document.createElement('main');
  main.className = 'main-area';

  const textarea = document.createElement('textarea');
  textarea.className = 'textarea';
  textarea.rows = 2;
  textarea.placeholder = t(state.lang, 'composerPlaceholder');

  async function dispatchPrompt(promptText, { overrideSlotId = null, compareTwo = false } = {}) {
    if (state.streaming) return;
    const text = promptText.trim();
    if (!text) return;
    if (slots.length === 0) {
      state.chatError = t(state.lang, 'noProviderSelected');
      render();
      return;
    }

    const guard = scanForSecrets(text);
    if (guard.hasSecret) {
      state.chatError = t(state.lang, 'secretGuardWarning');
      render();
      return;
    }

    state.chatError = '';
    const decision = route({
      prompt: text,
      configuredSlots: slots,
      cooldowns: state.cooldowns,
      privacyLevel: state.privacyLevel,
      manualSlotId: overrideSlotId || (manualSlot ? manualSlot.slotId : null),
      manualModelId: (!overrideSlotId && manualSlot) ? state.selectedModelId : null,
      modelsByProvider: state.modelsByProvider,
    });

    if (state.customPrompts?.[decision.taskType]) {
      decision.systemPrompt = state.customPrompts[decision.taskType];
    }

    if (!decision.selectedSlotId) {
      state.chatError = decision.reason;
      render();
      return;
    }

    state.lastRouterDecision = decision;
    state.routerLogs = [
      { time: new Date().toISOString(), taskType: decision.taskType, provider: decision.selectedProviderId, model: decision.selectedModelId, reason: decision.reason },
      ...state.routerLogs,
    ].slice(0, 15);

    if (activeChat.messages.length === 0) activeChat.title = text.slice(0, 42);
    activeChat.messages.push({ role: 'user', content: text, timestamp: Date.now() });

    const compacted = compactConversationMessages(activeChat.messages, {
      maxInputTokens: decision.selectedProviderId === 'groq' ? 4000 : 12000,
    });
    state.lastCompacted = compacted.compacted;

    const assistantMsg = {
      role: 'assistant',
      content: '',
      provider: decision.selectedProviderId,
      model: decision.selectedModelId,
      taskType: decision.taskType,
      timestamp: Date.now(),
    };
    activeChat.messages.push(assistantMsg);
    activeChat.updatedAt = Date.now();
    await saveChat(activeChat);

    state.streaming = true;
    state.abortController = new AbortController();
    render();

    const throttled = createThrottledStreamRenderer({
      intervalMs: 100,
      onRender: (accumulated) => {
        assistantMsg.content = accumulated;
        const bubbles = shell.querySelectorAll('.message-bubble.assistant .message-body');
        const lastBubble = bubbles[bubbles.length - 1];
        if (lastBubble) lastBubble.innerHTML = renderSafeMarkdown(accumulated);
      },
    });

    let promptToks = compacted.estimatedTokens;
    let outputToks = 0;

    try {
      if (compareTwo && slots.length >= 2 && state.privacyLevel !== 'private') {
        const pair = slots.slice(0, 2);
        const results = await Promise.all(pair.map(async (s) => {
          const modelId = getAvailableModels(s.providerId)[0]?.id || '';
          const adapter = makeAdapter(s.providerId, s.baseOrigin);
          let txt = '';
          for await (const ev of adapter.chat({
            messages: compacted.messages,
            model: modelId,
            stream: false,
            systemPrompt: decision.systemPrompt,
            slotId: s.slotId,
            signal: state.abortController.signal,
          })) {
            if (ev.type === 'delta') txt += ev.text;
            if (ev.type === 'error') txt += `\nError: ${ev.error.safeMessage}`;
          }
          state.usageMap = recordProviderUsage(state.usageMap, { providerId: s.providerId, promptTokens: promptToks, outputTokens: estimateTokensBanglaAware(txt) });
          return `### ${s.label} (${modelId})\n\n${txt}`;
        }));
        assistantMsg.provider = 'Compare';
        assistantMsg.model = pair.map((p) => p.providerId).join(' vs ');
        throttled.push(results.join('\n\n---\n\n'));
      } else {
        for await (const ev of executeWithFailover({
          decision,
          configuredSlots: slots,
          cooldowns: state.cooldowns,
          modelsByProvider: state.modelsByProvider,
          makeAdapter: (pid) => {
            const matched = slots.find((s) => s.providerId === pid);
            return makeAdapter(pid, matched?.baseOrigin);
          },
          messages: compacted.messages,
          signal: state.abortController.signal,
        })) {
          if (ev.type === 'provider_selected') {
            assistantMsg.provider = ev.providerId;
            assistantMsg.model = ev.modelId;
          } else if (ev.type === 'delta') {
            throttled.push(ev.text);
          } else if (ev.type === 'usage') {
            promptToks = ev.usage?.promptTokens ?? promptToks;
            outputToks = ev.usage?.outputTokens ?? outputToks;
          } else if (ev.type === 'error') {
            throttled.push(`\n\n**Error:** ${ev.error.safeMessage}`);
          }
        }
        state.usageMap = recordProviderUsage(state.usageMap, {
          providerId: assistantMsg.provider,
          promptTokens: promptToks,
          outputTokens: outputToks || estimateTokensBanglaAware(throttled.getText()),
        });
      }
      assistantMsg.content = throttled.finish();
    } catch (err) {
      assistantMsg.content = err?.name === 'AbortError'
        ? `${throttled.finish()}\n\n_${t(state.lang, 'stoppedNote')}_`
        : `${throttled.finish()}\n\n**Error:** Request interrupted.`;
    } finally {
      state.streaming = false;
      state.abortController = null;
      activeChat.updatedAt = Date.now();
      await setMeta('usage_stats_v1', state.usageMap);
      await saveChat(activeChat);
      render();
    }
  }

  if (!activeChat || activeChat.messages.length === 0) {
    const emptyCard = document.createElement('section');
    emptyCard.className = 'card';
    const h2 = document.createElement('h2');
    h2.textContent = t(state.lang, 'emptyChatTitle');
    const p = document.createElement('p');
    p.className = 'muted-text';
    p.textContent = t(state.lang, 'emptyChatDesc');
    emptyCard.append(h2, p);

    const chips = document.createElement('div');
    chips.className = 'row-wrap';
    for (const s of (state.lang === 'bn' ? SUGGESTIONS_BN : SUGGESTIONS_EN)) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'btn btn-sm btn-pill';
      chip.textContent = s;
      chip.onclick = () => {
        textarea.value = s;
        textarea.focus();
      };
      chips.appendChild(chip);
    }
    emptyCard.appendChild(chips);

    if (slots.length === 0) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-primary';
      btn.textContent = t(state.lang, 'goToSettingsBtn');
      btn.onclick = () => {
        state.tab = 'settings';
        render();
      };
      emptyCard.appendChild(btn);
    }
    main.appendChild(emptyCard);
  } else {
    activeChat.messages.forEach((msg, idx) => {
      const bubble = document.createElement('article');
      bubble.className = `message-bubble ${msg.role === 'user' ? 'user' : 'assistant'}`;

      const meta = document.createElement('div');
      meta.className = 'message-meta';
      const who = document.createElement('span');
      who.textContent = msg.role === 'user'
        ? 'You'
        : `${msg.provider || 'AI'} · ${msg.model || ''}${msg.taskType ? ` · ${msg.taskType}` : ''}`;
      meta.appendChild(who);

      const body = document.createElement('div');
      body.className = 'message-body';
      body.innerHTML = renderSafeMarkdown(msg.content);

      for (const pre of body.querySelectorAll('pre')) {
        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'btn btn-sm';
        copyBtn.textContent = t(state.lang, 'copyCodeBtn');
        copyBtn.onclick = async () => {
          try {
            await navigator.clipboard.writeText(pre.textContent || '');
            copyBtn.textContent = t(state.lang, 'copiedBtn');
            setTimeout(() => { copyBtn.textContent = t(state.lang, 'copyCodeBtn'); }, 1500);
          } catch {}
        };
        pre.parentNode.insertBefore(copyBtn, pre);
      }

      const actions = document.createElement('div');
      actions.className = 'message-actions';

      const copyAll = document.createElement('button');
      copyAll.type = 'button';
      copyAll.className = 'btn btn-sm';
      copyAll.textContent = t(state.lang, 'copyMsgBtn');
      copyAll.onclick = async () => {
        try {
          await navigator.clipboard.writeText(msg.content);
          copyAll.textContent = t(state.lang, 'copiedBtn');
          setTimeout(() => { copyAll.textContent = t(state.lang, 'copyMsgBtn'); }, 1500);
        } catch {}
      };
      actions.appendChild(copyAll);

      if (msg.role === 'user' && !state.streaming) {
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'btn btn-sm';
        editBtn.textContent = t(state.lang, 'editBtn');
        editBtn.onclick = () => {
          textarea.value = msg.content;
          textarea.focus();
        };
        actions.appendChild(editBtn);
      }

      if (msg.role === 'assistant' && !state.streaming && idx > 0) {
        const prevUser = activeChat.messages.slice(0, idx).reverse().find((m) => m.role === 'user');
        if (prevUser) {
          const regen = document.createElement('button');
          regen.type = 'button';
          regen.className = 'btn btn-sm';
          regen.textContent = t(state.lang, 'regenerateBtn');
          regen.onclick = () => dispatchPrompt(prevUser.content);
          actions.appendChild(regen);

          if (slots.length > 1) {
            const altSlot = slots.find((s) => s.providerId !== msg.provider) || slots[0];
            const switchBtn = document.createElement('button');
            switchBtn.type = 'button';
            switchBtn.className = 'btn btn-sm';
            switchBtn.textContent = `${t(state.lang, 'switchAiBtn')} (${altSlot.providerId})`;
            switchBtn.onclick = () => dispatchPrompt(prevUser.content, { overrideSlotId: altSlot.slotId });
            actions.appendChild(switchBtn);
          }
        }
      }

      bubble.append(meta, body, actions);
      main.appendChild(bubble);
    });
  }

  shell.appendChild(main);
  main.scrollTop = main.scrollHeight;

  const composer = document.createElement('form');
  composer.className = 'composer';

  const metaBar = document.createElement('div');
  metaBar.className = 'composer-meta-bar';
  const contextTokens = activeChat.messages.reduce((sum, m) => sum + estimateTokensBanglaAware(m.content || ''), 0);
  const tokenInfo = document.createElement('span');
  tokenInfo.textContent = `Context: ~${contextTokens} tokens${state.lastCompacted ? ' (Compacted)' : ''}`;
  metaBar.appendChild(tokenInfo);

  if (slots.length >= 2 && state.privacyLevel !== 'private' && !state.streaming) {
    const compareBtn = document.createElement('button');
    compareBtn.type = 'button';
    compareBtn.className = 'btn btn-sm';
    compareBtn.textContent = t(state.lang, 'compareBtn');
    compareBtn.onclick = () => dispatchPrompt(textarea.value, { compareTwo: true });
    metaBar.appendChild(compareBtn);
  }

  const warnBox = document.createElement('div');
  warnBox.className = 'error-text';
  if (state.chatError) warnBox.textContent = state.chatError;

  const row = document.createElement('div');
  row.className = 'composer-row';

  textarea.onkeydown = (e) => {
    if (state.enterToSend && e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      composer.requestSubmit();
    }
  };

  const sendBtn = document.createElement('button');
  sendBtn.type = state.streaming ? 'button' : 'submit';
  sendBtn.className = state.streaming ? 'btn btn-danger' : 'btn btn-primary';
  sendBtn.appendChild(createIcon(state.streaming ? 'stop' : 'send', 16));
  sendBtn.appendChild(document.createTextNode(state.streaming ? t(state.lang, 'stopBtn') : t(state.lang, 'sendBtn')));
  if (state.streaming) {
    sendBtn.onclick = () => state.abortController?.abort();
  }

  composer.onsubmit = async (e) => {
    e.preventDefault();
    const val = textarea.value;
    if (!val.trim()) return;
    textarea.value = '';
    await dispatchPrompt(val);
  };

  row.append(textarea, sendBtn);
  composer.append(metaBar, warnBox, row);
  shell.appendChild(composer);
}
