import { createGeminiAdapter } from './adapters/gemini.js';
import { createObservatoryAdapter } from './adapters/observatory.js';
import { createOpenAiCompatAdapter } from './adapters/openaiCompat.js';
import { createPageSpeedAdapter } from './adapters/pagespeed.js';
import { createExaSearchAdapter, createTavilySearchAdapter } from './adapters/search.js';
import { runPassiveSiteChecks } from './core/auditChecks.js';
import { buildAuditReport } from './core/auditReport.js';
import { compactConversationMessages } from './core/banglaCompaction.js';
import { executeWithFailover } from './core/failoverRunner.js';
import { t } from './core/i18n.js';
import { getProviderSpec, listBuiltinProviders, listSearchProviders } from './core/providerRegistry.js';
import { runResearchPipeline } from './core/researchPipeline.js';
import { route } from './core/router.js';
import { createSanitizer } from './core/sanitizer.js';
import { scanForSecrets } from './core/secretGuard.js';
import { validateFetchUrl } from './core/ssrfPolicy.js';
import {
  deleteAllData,
  deleteChat,
  exportChatsSafe,
  getMeta,
  importChatsSafe,
  listChats,
  requestPersistentStorage,
  saveChat,
  setMeta,
} from './storage/db.js';
import { KeyVault } from './storage/vault.js';
import { createNativePageFetcher, isCapacitorNative } from './transport/nativeTransport.js';
import { createWebTransport } from './transport/webTransport.js';
import { createThrottledStreamRenderer } from './ui/streamThrottle.js';

const vault = new KeyVault();
const transport = createWebTransport({ keyResolver: vault });
const { renderSafeMarkdown } = createSanitizer(window);

const state = {
  lang: 'bn',
  tab: 'chat',
  hasVault: false,
  unlocked: false,
  chats: [],
  activeChatId: null,
  selectedSlotId: 'auto',
  selectedModelId: '',
  privacyLevel: 'normal',
  cooldowns: {},
  modelsByProvider: {},
  workerUrl: '',
  streaming: false,
  abortController: null,
  researchRunning: false,
  researchAbort: null,
  researchProgress: null,
  researchResult: null,
  auditRunning: false,
  auditAbort: null,
  auditStatus: '',
  auditResult: null,
  isOffline: !navigator.onLine,
};

function makeAdapter(providerId) {
  if (providerId === 'gemini') return createGeminiAdapter({ transport });
  return createOpenAiCompatAdapter({ providerId, transport });
}

function makeSearchAdapter(searchId) {
  if (searchId === 'exa') return createExaSearchAdapter({ transport });
  return createTavilySearchAdapter({ transport });
}

function createPageFetcher() {
  // D-018: APK uses native HTTP directly without requiring a proxy
  const nativeFetcher = createNativePageFetcher(window);
  if (nativeFetcher) return nativeFetcher;

  if (!state.workerUrl) return null;
  const endpoint = `${state.workerUrl.replace(/\/+$/, '')}/v1/fetch`;
  return async (url, signal) => {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
      signal,
    });
    return res.json();
  };
}

function getActiveChat() {
  return state.chats.find((c) => c.id === state.activeChatId) || null;
}

function createNewChatObject() {
  return {
    id: `chat-${Date.now()}`,
    title: t(state.lang, 'newChat'),
    privacyLevel: state.privacyLevel,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    messages: [],
  };
}

async function refreshChats() {
  state.chats = await listChats();
  if (!state.activeChatId && state.chats.length > 0) {
    state.activeChatId = state.chats[0].id;
  }
  if (!state.activeChatId) {
    const fresh = createNewChatObject();
    await saveChat(fresh);
    state.chats = [fresh];
    state.activeChatId = fresh.id;
  }
}

async function init() {
  requestPersistentStorage();
  if (
    !isCapacitorNative(window) &&
    'serviceWorker' in navigator &&
    (location.protocol === 'https:' || location.hostname === 'localhost')
  ) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  const savedLang = await getMeta('ui_lang');
  if (savedLang === 'en' || savedLang === 'bn') state.lang = savedLang;

  const savedModels = await getMeta('synced_models_v1');
  if (savedModels && typeof savedModels === 'object') {
    state.modelsByProvider = savedModels;
  }

  const savedWorker = await getMeta('worker_url_v1');
  if (typeof savedWorker === 'string') {
    state.workerUrl = savedWorker;
  }

  state.hasVault = await vault.hasVault();
  state.unlocked = vault.isUnlocked();
  await refreshChats();

  window.addEventListener('online', () => {
    state.isOffline = false;
    render();
  });
  window.addEventListener('offline', () => {
    state.isOffline = true;
    render();
  });

  render();
}

function getAvailableModels(providerId) {
  const synced = state.modelsByProvider[providerId];
  if (Array.isArray(synced) && synced.length > 0) return synced;
  const spec = getProviderSpec(providerId);
  return spec ? [{ id: spec.defaultModel, name: spec.defaultModel }] : [];
}

function getAiSlots() {
  const aiIds = new Set(listBuiltinProviders().map((p) => p.id));
  return vault.listKeySlots().filter((s) => aiIds.has(s.providerId));
}

function getSearchSlots() {
  const searchIds = new Set(listSearchProviders().map((p) => p.id));
  return vault.listKeySlots().filter((s) => searchIds.has(s.providerId));
}

function downloadTextFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const u = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = u;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(u);
}

function renderReportExportButtons(container, prefix, markdown) {
  const actionsRow = document.createElement('div');
  actionsRow.className = 'row-wrap no-print';

  const printBtn = document.createElement('button');
  printBtn.type = 'button';
  printBtn.className = 'btn btn-primary';
  printBtn.textContent = t(state.lang, 'printPdfBtn');
  printBtn.onclick = () => window.print();

  const mdBtn = document.createElement('button');
  mdBtn.type = 'button';
  mdBtn.className = 'btn';
  mdBtn.textContent = t(state.lang, 'exportMdBtn');
  mdBtn.onclick = () => downloadTextFile(`${prefix}-${Date.now()}.md`, markdown, 'text/markdown');

  const txtBtn = document.createElement('button');
  txtBtn.type = 'button';
  txtBtn.className = 'btn';
  txtBtn.textContent = t(state.lang, 'exportTxtBtn');
  txtBtn.onclick = () => downloadTextFile(`${prefix}-${Date.now()}.txt`, markdown, 'text/plain');

  actionsRow.append(printBtn, mdBtn, txtBtn);
  container.appendChild(actionsRow);
}

function renderHeader(root) {
  const header = document.createElement('header');
  header.className = 'top-bar';

  const title = document.createElement('h1');
  title.className = 'top-bar-title';
  title.textContent = t(state.lang, 'appName');

  const actions = document.createElement('div');
  actions.className = 'top-bar-actions';

  const langBtn = document.createElement('button');
  langBtn.className = 'btn';
  langBtn.type = 'button';
  langBtn.textContent = state.lang === 'bn' ? 'EN' : 'বাংলা';
  langBtn.onclick = async () => {
    state.lang = state.lang === 'bn' ? 'en' : 'bn';
    await setMeta('ui_lang', state.lang);
    render();
  };
  actions.appendChild(langBtn);

  if (state.unlocked) {
    const lockBtn = document.createElement('button');
    lockBtn.className = 'btn';
    lockBtn.type = 'button';
    lockBtn.textContent = t(state.lang, 'lockVault');
    lockBtn.onclick = () => {
      vault.lock();
      state.unlocked = false;
      render();
    };
    actions.appendChild(lockBtn);
  }

  header.append(title, actions);
  root.appendChild(header);
}

function renderVaultGate(main) {
  const card = document.createElement('section');
  card.className = 'vault-card';

  const h2 = document.createElement('h2');
  h2.textContent = state.hasVault
    ? t(state.lang, 'unlockVaultTitle')
    : t(state.lang, 'createVaultTitle');

  const note = document.createElement('p');
  note.className = 'muted-text';
  note.textContent = t(state.lang, 'vaultHonestNote');

  const form = document.createElement('form');
  form.className = 'vault-card';
  form.style.padding = '0';
  form.style.border = 'none';

  const input = document.createElement('input');
  input.type = 'password';
  input.className = 'input';
  input.placeholder = t(state.lang, 'passphrasePlaceholder');
  input.autocomplete = 'current-password';

  const errEl = document.createElement('div');
  errEl.className = 'error-text';

  const submitBtn = document.createElement('button');
  submitBtn.type = 'submit';
  submitBtn.className = 'btn btn-primary';
  submitBtn.textContent = state.hasVault
    ? t(state.lang, 'unlockBtn')
    : t(state.lang, 'createVaultBtn');

  form.onsubmit = async (e) => {
    e.preventDefault();
    errEl.textContent = '';
    const pass = input.value;
    if (!pass || pass.length < 6) {
      errEl.textContent = t(state.lang, 'weakPassphrase');
      return;
    }
    try {
      if (state.hasVault) await vault.unlock(pass);
      else {
        await vault.createVault(pass);
        state.hasVault = true;
      }
      state.unlocked = true;
      render();
    } catch {
      errEl.textContent = t(state.lang, 'wrongPassphrase');
    }
  };

  form.append(input, errEl, submitBtn);
  card.append(h2, note, form);
  main.appendChild(card);
}

function renderChatTab(shell) {
  const slots = getAiSlots();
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
  privBtn.className = state.privacyLevel === 'private' ? 'btn btn-primary' : 'btn';
  privBtn.textContent = state.privacyLevel === 'private'
    ? t(state.lang, 'privacyPrivate')
    : t(state.lang, 'privacyNormal');
  privBtn.onclick = () => {
    state.privacyLevel = state.privacyLevel === 'private' ? 'normal' : 'private';
    render();
  };

  controls.append(slotSelect, modelSelect, privBtn);
  shell.appendChild(controls);

  const main = document.createElement('main');
  main.className = 'main-area';

  const activeChat = getActiveChat();
  if (!activeChat || activeChat.messages.length === 0) {
    const emptyCard = document.createElement('section');
    emptyCard.className = 'card';
    const h2 = document.createElement('h2');
    h2.textContent = t(state.lang, 'emptyChatTitle');
    const p = document.createElement('p');
    p.className = 'muted-text';
    p.textContent = t(state.lang, 'emptyChatDesc');
    emptyCard.append(h2, p);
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
    for (const msg of activeChat.messages) {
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
        copyBtn.className = 'btn';
        copyBtn.style.marginBottom = '6px';
        copyBtn.textContent = t(state.lang, 'copyCodeBtn');
        copyBtn.onclick = async () => {
          try {
            await navigator.clipboard.writeText(pre.textContent || '');
            copyBtn.textContent = t(state.lang, 'copiedBtn');
            setTimeout(() => {
              copyBtn.textContent = t(state.lang, 'copyCodeBtn');
            }, 1500);
          } catch {
            // Clipboard unavailable
          }
        };
        pre.parentNode.insertBefore(copyBtn, pre);
      }

      bubble.append(meta, body);
      main.appendChild(bubble);
    }
  }

  shell.appendChild(main);
  main.scrollTop = main.scrollHeight;

  const composer = document.createElement('form');
  composer.className = 'composer';
  const warnBox = document.createElement('div');
  warnBox.className = 'error-text';

  const row = document.createElement('div');
  row.className = 'composer-row';

  const textarea = document.createElement('textarea');
  textarea.className = 'textarea';
  textarea.rows = 2;
  textarea.placeholder = t(state.lang, 'composerPlaceholder');

  const sendBtn = document.createElement('button');
  sendBtn.type = state.streaming ? 'button' : 'submit';
  sendBtn.className = state.streaming ? 'btn btn-danger' : 'btn btn-primary';
  sendBtn.textContent = state.streaming ? t(state.lang, 'stopBtn') : t(state.lang, 'sendBtn');
  if (state.streaming) {
    sendBtn.onclick = () => state.abortController?.abort();
  }

  composer.onsubmit = async (e) => {
    e.preventDefault();
    if (state.streaming) return;
    warnBox.textContent = '';
    const text = textarea.value.trim();
    if (!text) return;
    if (slots.length === 0) {
      warnBox.textContent = t(state.lang, 'noProviderSelected');
      return;
    }

    const guard = scanForSecrets(text);
    if (guard.hasSecret) {
      warnBox.textContent = t(state.lang, 'secretGuardWarning');
      return;
    }

    const decision = route({
      prompt: text,
      configuredSlots: slots,
      cooldowns: state.cooldowns,
      privacyLevel: state.privacyLevel,
      manualSlotId: manualSlot ? manualSlot.slotId : null,
      manualModelId: manualSlot ? state.selectedModelId : null,
      modelsByProvider: state.modelsByProvider,
    });

    if (!decision.selectedSlotId) {
      warnBox.textContent = decision.reason;
      return;
    }

    textarea.value = '';
    const chat = getActiveChat();
    if (chat.messages.length === 0) chat.title = text.slice(0, 40);
    chat.messages.push({ role: 'user', content: text, timestamp: Date.now() });

    const compacted = compactConversationMessages(chat.messages, {
      maxInputTokens: decision.selectedProviderId === 'groq' ? 4000 : 12000,
    });

    const assistantMsg = {
      role: 'assistant',
      content: '',
      provider: decision.selectedProviderId,
      model: decision.selectedModelId,
      taskType: decision.taskType,
      timestamp: Date.now(),
    };
    chat.messages.push(assistantMsg);
    chat.updatedAt = Date.now();
    await saveChat(chat);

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

    try {
      for await (const ev of executeWithFailover({
        decision,
        configuredSlots: slots,
        cooldowns: state.cooldowns,
        modelsByProvider: state.modelsByProvider,
        makeAdapter,
        messages: compacted.messages,
        signal: state.abortController.signal,
      })) {
        if (ev.type === 'provider_selected') {
          assistantMsg.provider = ev.providerId;
          assistantMsg.model = ev.modelId;
        } else if (ev.type === 'delta') {
          throttled.push(ev.text);
        } else if (ev.type === 'error') {
          throttled.push(`\n\n**Error:** ${ev.error.safeMessage}`);
        }
      }
      assistantMsg.content = throttled.finish();
    } catch (err) {
      assistantMsg.content = err?.name === 'AbortError'
        ? `${throttled.finish()}\n\n_${t(state.lang, 'stoppedNote')}_`
        : `${throttled.finish()}\n\n**Error:** Request interrupted.`;
    } finally {
      state.streaming = false;
      state.abortController = null;
      chat.updatedAt = Date.now();
      await saveChat(chat);
      render();
    }
  };

  row.append(textarea, sendBtn);
  composer.append(warnBox, row);
  shell.appendChild(composer);
}

function renderResearchTab(shell) {
  const main = document.createElement('main');
  main.className = 'main-area';

  const aiSlots = getAiSlots();
  const searchSlots = getSearchSlots();

  const card = document.createElement('section');
  card.className = 'card no-print';
  const h2 = document.createElement('h2');
  h2.textContent = t(state.lang, 'researchTitle');
  card.appendChild(h2);

  if (aiSlots.length === 0 || searchSlots.length === 0) {
    const warn = document.createElement('p');
    warn.className = 'error-text';
    warn.textContent = t(state.lang, 'needSearchKeyMsg');
    const goBtn = document.createElement('button');
    goBtn.type = 'button';
    goBtn.className = 'btn btn-primary';
    goBtn.textContent = t(state.lang, 'goToSettingsBtn');
    goBtn.onclick = () => {
      state.tab = 'settings';
      render();
    };
    card.append(warn, goBtn);
  } else {
    const form = document.createElement('form');
    form.className = 'vault-card';
    form.style.padding = '0';
    form.style.border = 'none';

    const queryInput = document.createElement('textarea');
    queryInput.className = 'textarea';
    queryInput.rows = 2;
    queryInput.placeholder = t(state.lang, 'researchPlaceholder');

    const aiSel = document.createElement('select');
    aiSel.className = 'select';
    for (const s of aiSlots) {
      const opt = document.createElement('option');
      opt.value = s.slotId;
      opt.textContent = `${s.label}`;
      aiSel.appendChild(opt);
    }

    const searchSel = document.createElement('select');
    searchSel.className = 'select';
    for (const s of searchSlots) {
      const opt = document.createElement('option');
      opt.value = s.slotId;
      opt.textContent = `${s.label}`;
      searchSel.appendChild(opt);
    }

    const runBtn = document.createElement('button');
    runBtn.type = state.researchRunning ? 'button' : 'submit';
    runBtn.className = state.researchRunning ? 'btn btn-danger' : 'btn btn-primary';
    runBtn.textContent = state.researchRunning ? t(state.lang, 'stopBtn') : t(state.lang, 'startResearchBtn');
    if (state.researchRunning) {
      runBtn.onclick = () => state.researchAbort?.abort();
    }

    form.onsubmit = async (e) => {
      e.preventDefault();
      if (state.researchRunning) return;
      const q = queryInput.value.trim();
      if (!q) return;

      const aiSlot = aiSlots.find((s) => s.slotId === aiSel.value) || aiSlots[0];
      const sSlot = searchSlots.find((s) => s.slotId === searchSel.value) || searchSlots[0];
      const aiModels = getAvailableModels(aiSlot.providerId);

      state.researchRunning = true;
      state.researchAbort = new AbortController();
      state.researchProgress = { step: 'plan', status: 'running', sourcesCount: 0 };
      render();

      const res = await runResearchPipeline({
        query: q,
        aiAdapter: makeAdapter(aiSlot.providerId),
        aiModel: aiModels[0]?.id,
        aiSlotId: aiSlot.slotId,
        searchAdapter: makeSearchAdapter(sSlot.providerId),
        searchSlotId: sSlot.slotId,
        pageFetcher: createPageFetcher(),
        signal: state.researchAbort.signal,
        onProgress: (p) => {
          state.researchProgress = p;
          const badge = shell.querySelector('#research-progress-badge');
          if (badge) {
            badge.textContent = `Step: ${p.step} | Status: ${p.status} | Sources: ${p.sourcesCount ?? 0}`;
          }
        },
      });

      state.researchRunning = false;
      state.researchAbort = null;
      state.researchResult = res;
      render();
    };

    form.append(queryInput, aiSel, searchSel, runBtn);
    card.appendChild(form);
  }

  if (state.researchProgress) {
    const pBadge = document.createElement('div');
    pBadge.id = 'research-progress-badge';
    pBadge.className = 'muted-text';
    pBadge.textContent = `Step: ${state.researchProgress.step} | Status: ${state.researchProgress.status} | Sources: ${state.researchProgress.sourcesCount ?? 0}`;
    card.appendChild(pBadge);
  }

  main.appendChild(card);

  if (state.researchResult) {
    renderReportExportButtons(main, 'somadhan-research', state.researchResult.reportMarkdown);
    const reportCard = document.createElement('article');
    reportCard.className = 'card printable-report';
    reportCard.innerHTML = renderSafeMarkdown(state.researchResult.reportMarkdown);
    main.appendChild(reportCard);
  }

  shell.appendChild(main);
}

function renderAuditTab(shell) {
  const main = document.createElement('main');
  main.className = 'main-area';

  const card = document.createElement('section');
  card.className = 'card no-print';

  const h2 = document.createElement('h2');
  h2.textContent = t(state.lang, 'auditTitle');
  const note = document.createElement('p');
  note.className = 'muted-text';
  note.textContent = t(state.lang, 'auditNote');

  const form = document.createElement('form');
  form.className = 'vault-card';
  form.style.padding = '0';
  form.style.border = 'none';

  const urlInput = document.createElement('input');
  urlInput.type = 'url';
  urlInput.className = 'input';
  urlInput.placeholder = t(state.lang, 'auditUrlPlaceholder');

  const errEl = document.createElement('div');
  errEl.className = 'error-text';

  const runBtn = document.createElement('button');
  runBtn.type = state.auditRunning ? 'button' : 'submit';
  runBtn.className = state.auditRunning ? 'btn btn-danger' : 'btn btn-primary';
  runBtn.textContent = state.auditRunning ? t(state.lang, 'stopBtn') : t(state.lang, 'startAuditBtn');
  if (state.auditRunning) {
    runBtn.onclick = () => state.auditAbort?.abort();
  }

  form.onsubmit = async (e) => {
    e.preventDefault();
    if (state.auditRunning) return;
    errEl.textContent = '';

    let safeUrl;
    try {
      safeUrl = validateFetchUrl(urlInput.value);
    } catch (err) {
      errEl.textContent = err.message;
      return;
    }

    state.auditRunning = true;
    state.auditAbort = new AbortController();
    state.auditStatus = 'Running PageSpeed Insights (Mobile + Desktop)...';
    render();

    const psiAdapter = createPageSpeedAdapter({ transport });
    const obsAdapter = createObservatoryAdapter({ transport });

    const [psiRes, passiveRes, obsRes] = await Promise.all([
      psiAdapter.auditBoth({ url: safeUrl, signal: state.auditAbort.signal }),
      runPassiveSiteChecks({
        url: safeUrl,
        pageFetcher: createPageFetcher(),
        signal: state.auditAbort.signal,
      }),
      obsAdapter.scanHost({ url: safeUrl, signal: state.auditAbort.signal }),
    ]);

    state.auditResult = buildAuditReport({
      url: safeUrl,
      psi: psiRes,
      passive: passiveRes,
      observatory: obsRes,
    });
    state.auditRunning = false;
    state.auditAbort = null;
    state.auditStatus = 'Audit complete.';
    render();
  };

  form.append(urlInput, errEl, runBtn);
  card.append(h2, note, form);

  if (state.auditStatus) {
    const st = document.createElement('div');
    st.className = 'muted-text';
    st.textContent = state.auditStatus;
    card.appendChild(st);
  }

  main.appendChild(card);

  if (state.auditResult) {
    renderReportExportButtons(main, 'somadhan-audit', state.auditResult.reportMarkdown);
    const reportCard = document.createElement('article');
    reportCard.className = 'card printable-report';
    reportCard.innerHTML = renderSafeMarkdown(state.auditResult.reportMarkdown);
    main.appendChild(reportCard);
  }

  shell.appendChild(main);
}

function renderSettingsTab(shell) {
  const main = document.createElement('main');
  main.className = 'main-area';

  const heading = document.createElement('h2');
  heading.textContent = t(state.lang, 'settingsTitle');
  main.appendChild(heading);

  const slots = vault.listKeySlots();

  for (const spec of listBuiltinProviders()) {
    const card = document.createElement('section');
    card.className = 'card';

    const top = document.createElement('div');
    top.className = 'row-wrap';
    const title = document.createElement('strong');
    title.textContent = spec.name;
    const link = document.createElement('a');
    link.href = spec.getKeyUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.className = 'btn';
    link.textContent = t(state.lang, 'getFreeKey');
    top.append(title, link);

    const existing = slots.find((s) => s.providerId === spec.id);
    const info = document.createElement('div');
    info.className = 'muted-text';
    info.textContent = existing ? `Saved: ${existing.maskedKey} (${spec.allowedHost})` : spec.limitsNote;

    const keyInput = document.createElement('input');
    keyInput.type = 'password';
    keyInput.className = 'input';
    keyInput.placeholder = t(state.lang, 'apiKeyPlaceholder');

    let confirmCheckbox = null;
    if (spec.isLocal) {
      const lbl = document.createElement('label');
      lbl.className = 'muted-text row-wrap';
      confirmCheckbox = document.createElement('input');
      confirmCheckbox.type = 'checkbox';
      lbl.append(confirmCheckbox, document.createTextNode(t(state.lang, 'confirmOllamaHost')));
      card.append(top, info, lbl, keyInput);
    } else {
      card.append(top, info, keyInput);
    }

    if (spec.id === 'gemini') {
      const priv = document.createElement('div');
      priv.className = 'muted-text';
      priv.textContent = t(state.lang, 'geminiPrivacyNote');
      card.appendChild(priv);
    }

    const msgEl = document.createElement('div');
    msgEl.className = 'muted-text';
    const btnRow = document.createElement('div');
    btnRow.className = 'row-wrap';
    const slotId = `${spec.id}_slot_1`;

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'btn btn-primary';
    saveBtn.textContent = t(state.lang, 'saveKeyBtn');
    saveBtn.onclick = async () => {
      try {
        await vault.setKeySlot({
          slotId,
          providerId: spec.id,
          label: spec.name,
          apiKey: spec.isLocal && !keyInput.value.trim() ? 'ollama-local-token' : keyInput.value,
          baseUrl: spec.baseUrl,
          confirmedCustomHost: Boolean(confirmCheckbox?.checked),
        });
        keyInput.value = '';
        msgEl.className = 'success-text';
        msgEl.textContent = t(state.lang, 'keySavedMsg');
        render();
      } catch (err) {
        msgEl.className = 'error-text';
        msgEl.textContent = err.message;
      }
    };

    const testBtn = document.createElement('button');
    testBtn.type = 'button';
    testBtn.className = 'btn';
    testBtn.textContent = t(state.lang, 'testKeyBtn');
    testBtn.onclick = async () => {
      msgEl.className = 'muted-text';
      msgEl.textContent = t(state.lang, 'testingKeyMsg');
      try {
        const res = await makeAdapter(spec.id).testKey({ slotId });
        if (res.ok) {
          msgEl.className = 'success-text';
          msgEl.textContent = `${t(state.lang, 'testKeyOkMsg')} ${res.modelsCount}`;
        } else {
          msgEl.className = 'error-text';
          msgEl.textContent = res.error?.safeMessage || 'Test failed';
        }
      } catch (err) {
        msgEl.className = 'error-text';
        msgEl.textContent = err.safeMessage || err.message;
      }
    };

    const syncBtn = document.createElement('button');
    syncBtn.type = 'button';
    syncBtn.className = 'btn';
    syncBtn.textContent = t(state.lang, 'syncModelsBtn');
    syncBtn.onclick = async () => {
      try {
        const models = await makeAdapter(spec.id).listModels({ slotId });
        state.modelsByProvider[spec.id] = models;
        await setMeta('synced_models_v1', state.modelsByProvider);
        msgEl.className = 'success-text';
        msgEl.textContent = `${t(state.lang, 'syncModelsOkMsg')} ${models.length}`;
      } catch (err) {
        msgEl.className = 'error-text';
        msgEl.textContent = err.safeMessage || err.message;
      }
    };

    btnRow.append(saveBtn, testBtn, syncBtn);
    card.append(btnRow, msgEl);
    main.appendChild(card);
  }

  const searchHeading = document.createElement('h2');
  searchHeading.textContent = t(state.lang, 'searchProvidersTitle');
  main.appendChild(searchHeading);

  for (const sSpec of listSearchProviders()) {
    const card = document.createElement('section');
    card.className = 'card';
    const top = document.createElement('div');
    top.className = 'row-wrap';
    const title = document.createElement('strong');
    title.textContent = sSpec.name;
    const link = document.createElement('a');
    link.href = sSpec.getKeyUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.className = 'btn';
    link.textContent = t(state.lang, 'getFreeKey');
    top.append(title, link);

    const existing = slots.find((s) => s.providerId === sSpec.id);
    const info = document.createElement('div');
    info.className = 'muted-text';
    info.textContent = existing ? `Saved: ${existing.maskedKey}` : sSpec.limitsNote;

    const keyInput = document.createElement('input');
    keyInput.type = 'password';
    keyInput.className = 'input';
    keyInput.placeholder = t(state.lang, 'apiKeyPlaceholder');

    const msgEl = document.createElement('div');
    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'btn btn-primary';
    saveBtn.textContent = t(state.lang, 'saveKeyBtn');
    saveBtn.onclick = async () => {
      try {
        await vault.setKeySlot({
          slotId: `${sSpec.id}_slot_1`,
          providerId: sSpec.id,
          label: sSpec.name,
          apiKey: keyInput.value,
          baseUrl: sSpec.baseUrl,
        });
        keyInput.value = '';
        render();
      } catch (err) {
        msgEl.className = 'error-text';
        msgEl.textContent = err.message;
      }
    };

    card.append(top, info, keyInput, saveBtn, msgEl);
    main.appendChild(card);
  }

  const workerCard = document.createElement('section');
  workerCard.className = 'card';
  const workerInput = document.createElement('input');
  workerInput.type = 'url';
  workerInput.className = 'input';
  workerInput.value = state.workerUrl;
  workerInput.placeholder = t(state.lang, 'workerUrlPlaceholder');
  const workerSave = document.createElement('button');
  workerSave.type = 'button';
  workerSave.className = 'btn';
  workerSave.textContent = t(state.lang, 'saveWorkerBtn');
  workerSave.onclick = async () => {
    state.workerUrl = workerInput.value.trim();
    await setMeta('worker_url_v1', state.workerUrl);
    render();
  };
  workerCard.append(workerInput, workerSave);
  main.appendChild(workerCard);

  const safetyCard = document.createElement('section');
  safetyCard.className = 'card';
  const safetyTitle = document.createElement('strong');
  safetyTitle.textContent = t(state.lang, 'dataSafetyTitle');

  const safetyRow = document.createElement('div');
  safetyRow.className = 'row-wrap';

  const exportBtn = document.createElement('button');
  exportBtn.type = 'button';
  exportBtn.className = 'btn';
  exportBtn.textContent = t(state.lang, 'exportChatsBtn');
  exportBtn.onclick = async () => {
    const data = await exportChatsSafe();
    downloadTextFile(`somadhan-ai-chats-${Date.now()}.json`, JSON.stringify(data, null, 2), 'application/json');
  };

  const importInput = document.createElement('input');
  importInput.type = 'file';
  importInput.accept = 'application/json';
  importInput.style.display = 'none';
  importInput.onchange = async () => {
    const file = importInput.files?.[0];
    if (!file) return;
    try {
      const json = JSON.parse(await file.text());
      await importChatsSafe(json);
      await refreshChats();
      render();
    } catch (err) {
      alert(err.message);
    }
  };

  const importBtn = document.createElement('button');
  importBtn.type = 'button';
  importBtn.className = 'btn';
  importBtn.textContent = t(state.lang, 'importChatsBtn');
  importBtn.onclick = () => importInput.click();

  const deleteAllBtn = document.createElement('button');
  deleteAllBtn.type = 'button';
  deleteAllBtn.className = 'btn btn-danger';
  deleteAllBtn.textContent = t(state.lang, 'deleteAllBtn');
  deleteAllBtn.onclick = async () => {
    if (!confirm(t(state.lang, 'deleteAllConfirm'))) return;
    vault.lock();
    await deleteAllData();
    state.hasVault = false;
    state.unlocked = false;
    state.chats = [];
    state.activeChatId = null;
    await refreshChats();
    render();
  };

  safetyRow.append(exportBtn, importBtn, importInput, deleteAllBtn);
  safetyCard.append(safetyTitle, safetyRow);
  main.appendChild(safetyCard);
  shell.appendChild(main);
}

function renderHistoryTab(shell) {
  const main = document.createElement('main');
  main.className = 'main-area';

  const newBtn = document.createElement('button');
  newBtn.type = 'button';
  newBtn.className = 'btn btn-primary';
  newBtn.textContent = `+ ${t(state.lang, 'newChat')}`;
  newBtn.onclick = async () => {
    const fresh = createNewChatObject();
    await saveChat(fresh);
    await refreshChats();
    state.activeChatId = fresh.id;
    state.tab = 'chat';
    render();
  };
  main.appendChild(newBtn);

  for (const chat of state.chats) {
    const card = document.createElement('div');
    card.className = 'card row-wrap';
    card.style.justifyContent = 'space-between';

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'btn';
    openBtn.style.flex = '1';
    openBtn.textContent = chat.title || 'Chat';
    openBtn.onclick = () => {
      state.activeChatId = chat.id;
      state.tab = 'chat';
      render();
    };

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-danger';
    delBtn.textContent = 'X';
    delBtn.onclick = async () => {
      await deleteChat(chat.id);
      if (state.activeChatId === chat.id) state.activeChatId = null;
      await refreshChats();
      render();
    };

    card.append(openBtn, delBtn);
    main.appendChild(card);
  }

  shell.appendChild(main);
}

function render() {
  const root = document.getElementById('app');
  root.innerHTML = '';

  const shell = document.createElement('div');
  shell.className = 'app-shell';

  renderHeader(shell);

  if (state.isOffline) {
    const off = document.createElement('div');
    off.className = 'status-banner warning';
    off.textContent = t(state.lang, 'offlineBadge');
    shell.appendChild(off);
  }

  if (!state.unlocked) {
    const main = document.createElement('main');
    main.className = 'main-area';
    renderVaultGate(main);
    shell.appendChild(main);
  } else {
    if (state.tab === 'chat') renderChatTab(shell);
    else if (state.tab === 'research') renderResearchTab(shell);
    else if (state.tab === 'audit') renderAuditTab(shell);
    else if (state.tab === 'settings') renderSettingsTab(shell);
    else renderHistoryTab(shell);

    const nav = document.createElement('nav');
    nav.className = 'bottom-nav';
    for (const [tabKey, labelKey] of [
      ['chat', 'navChat'],
      ['research', 'navResearch'],
      ['audit', 'navAudit'],
      ['history', 'navHistory'],
      ['settings', 'navSettings'],
    ]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = state.tab === tabKey ? 'active' : '';
      b.textContent = t(state.lang, labelKey);
      b.onclick = () => {
        state.tab = tabKey;
        render();
      };
      nav.appendChild(b);
    }
    shell.appendChild(nav);
  }

  root.appendChild(shell);
}

init();
