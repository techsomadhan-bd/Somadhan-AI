import { createGeminiAdapter } from './adapters/gemini.js';
import { createObservatoryAdapter } from './adapters/observatory.js';
import { createOpenAiCompatAdapter } from './adapters/openaiCompat.js';
import { createPageSpeedAdapter } from './adapters/pagespeed.js';
import { createExaSearchAdapter, createTavilySearchAdapter } from './adapters/search.js';
import { t } from './core/i18n.js';
import { listBuiltinProviders, listSearchProviders } from './core/providerRegistry.js';
import { createSanitizer } from './core/sanitizer.js';
import { getMeta, listChats, requestPersistentStorage, saveChat, setMeta } from './storage/db.js';
import { KeyVault } from './storage/vault.js';
import { createNativePageFetcher, isCapacitorNative } from './transport/nativeTransport.js';
import { createWebTransport } from './transport/webTransport.js';
import { renderChatView } from './ui/chatView.js';
import { renderHistoryView } from './ui/historyView.js';
import { createIcon } from './ui/icons.js';
import { renderAuditView, renderResearchView } from './ui/researchAuditView.js';
import { renderSettingsView } from './ui/settingsView.js';

const vault = new KeyVault();
const transport = createWebTransport({ keyResolver: vault });
const { renderSafeMarkdown } = createSanitizer(window);

const state = {
  lang: 'bn',
  theme: 'system',
  tab: 'chat',
  settingsSection: 'providers',
  enterToSend: false,
  hasVault: false,
  unlocked: false,
  chats: [],
  activeChatId: null,
  historyQuery: '',
  selectedSlotId: 'auto',
  selectedModelId: '',
  privacyLevel: 'normal',
  cooldowns: {},
  modelsByProvider: {},
  usageMap: {},
  customPrompts: {},
  routerLogs: [],
  lastRouterDecision: null,
  lastCompacted: false,
  workerUrl: '',
  streaming: false,
  abortController: null,
  chatError: '',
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

function applyTheme() {
  const root = document.documentElement;
  if (state.theme === 'dark' || state.theme === 'light') {
    root.setAttribute('data-theme', state.theme);
  } else {
    root.removeAttribute('data-theme');
  }
}

function makeAdapter(providerId, customOrigin = null) {
  if (providerId === 'gemini') return createGeminiAdapter({ transport });
  const isCustom = String(providerId || '').startsWith('custom');
  return createOpenAiCompatAdapter({
    providerId,
    transport,
    baseUrl: isCustom && customOrigin ? `${customOrigin}/v1` : null,
  });
}

function makeSearchAdapter(id) {
  return id === 'exa' ? createExaSearchAdapter({ transport }) : createTavilySearchAdapter({ transport });
}

function createPageFetcher() {
  const nativeFn = createNativePageFetcher(window);
  if (nativeFn) return nativeFn;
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
  if (!state.activeChatId && state.chats.length > 0) state.activeChatId = state.chats[0].id;
  if (!state.activeChatId) {
    const fresh = createNewChatObject();
    await saveChat(fresh);
    state.chats = [fresh];
    state.activeChatId = fresh.id;
  }
}

function getAvailableModels(providerId) {
  const synced = state.modelsByProvider[providerId];
  if (Array.isArray(synced) && synced.length > 0) return synced;
  const spec = listBuiltinProviders().find((p) => p.id === providerId);
  return spec ? [{ id: spec.defaultModel, name: spec.defaultModel }] : [{ id: 'gpt-4o-mini', name: 'gpt-4o-mini' }];
}

function getAiSlots() {
  const aiIds = new Set(listBuiltinProviders().map((p) => p.id));
  return vault.listKeySlots().filter((s) => aiIds.has(s.providerId) || String(s.providerId).startsWith('custom'));
}

function getSearchSlots() {
  const searchIds = new Set(listSearchProviders().map((p) => p.id));
  return vault.listKeySlots().filter((s) => searchIds.has(s.providerId));
}

function renderHeader(root) {
  const header = document.createElement('header');
  header.className = 'top-bar';

  const brand = document.createElement('div');
  brand.className = 'brand-wrap';
  const dot = document.createElement('span');
  dot.className = 'brand-dot';
  dot.textContent = 'S';
  const title = document.createElement('h1');
  title.className = 'top-bar-title';
  title.textContent = t(state.lang, 'appName');
  brand.append(dot, title);

  const actions = document.createElement('div');
  actions.className = 'top-bar-actions';

  const themeBtn = document.createElement('button');
  themeBtn.type = 'button';
  themeBtn.className = 'btn btn-sm';
  themeBtn.setAttribute('aria-label', 'Theme');
  themeBtn.appendChild(createIcon('theme', 16));
  themeBtn.onclick = async () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    await setMeta('ui_theme', state.theme);
    render();
  };
  actions.appendChild(themeBtn);

  const langBtn = document.createElement('button');
  langBtn.type = 'button';
  langBtn.className = 'btn btn-sm';
  langBtn.textContent = state.lang === 'bn' ? 'EN' : 'বাংলা';
  langBtn.onclick = async () => {
    state.lang = state.lang === 'bn' ? 'en' : 'bn';
    await setMeta('ui_lang', state.lang);
    render();
  };
  actions.appendChild(langBtn);

  if (state.unlocked) {
    const lockBtn = document.createElement('button');
    lockBtn.type = 'button';
    lockBtn.className = 'btn btn-sm';
    lockBtn.appendChild(createIcon('lock', 15));
    lockBtn.appendChild(document.createTextNode(t(state.lang, 'lockVault')));
    lockBtn.onclick = () => {
      vault.lock();
      state.unlocked = false;
      render();
    };
    actions.appendChild(lockBtn);
  }

  header.append(brand, actions);
  root.appendChild(header);
}

function renderVaultGate(main) {
  const card = document.createElement('section');
  card.className = 'vault-card';
  const h2 = document.createElement('h2');
  h2.textContent = state.hasVault ? t(state.lang, 'unlockVaultTitle') : t(state.lang, 'createVaultTitle');
  const note = document.createElement('p');
  note.className = 'muted-text';
  note.textContent = t(state.lang, 'vaultHonestNote');

  const form = document.createElement('form');
  form.className = 'vault-card';
  form.style.padding = '0';
  form.style.border = 'none';
  form.style.boxShadow = 'none';

  const input = document.createElement('input');
  input.type = 'password';
  input.className = 'input';
  input.placeholder = t(state.lang, 'passphrasePlaceholder');

  const errEl = document.createElement('div');
  errEl.className = 'error-text';

  const btn = document.createElement('button');
  btn.type = 'submit';
  btn.className = 'btn btn-primary';
  btn.textContent = state.hasVault ? t(state.lang, 'unlockBtn') : t(state.lang, 'createVaultBtn');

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

  form.append(input, errEl, btn);
  card.append(h2, note, form);
  main.appendChild(card);
}

function render() {
  applyTheme();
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
    if (state.tab === 'chat') {
      renderChatView({
        shell, state, slots: getAiSlots(), activeChat: getActiveChat(),
        getAvailableModels, makeAdapter, renderSafeMarkdown, render,
      });
    } else if (state.tab === 'research') {
      renderResearchView({
        shell, state, aiSlots: getAiSlots(), searchSlots: getSearchSlots(),
        getAvailableModels, makeAdapter, makeSearchAdapter, createPageFetcher, renderSafeMarkdown, render,
      });
    } else if (state.tab === 'audit') {
      renderAuditView({
        shell, state,
        psiAdapter: createPageSpeedAdapter({ transport }),
        obsAdapter: createObservatoryAdapter({ transport }),
        createPageFetcher, renderSafeMarkdown, render,
      });
    } else if (state.tab === 'history') {
      renderHistoryView({ shell, state, createNewChatObject, refreshChats, render });
    } else {
      renderSettingsView({ shell, state, vault, makeAdapter, refreshChats, render });
    }

    const nav = document.createElement('nav');
    nav.className = 'bottom-nav';
    for (const [tabKey, labelKey] of [
      ['chat', 'navChat'], ['research', 'navResearch'], ['audit', 'navAudit'],
      ['history', 'navHistory'], ['settings', 'navSettings'],
    ]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = state.tab === tabKey ? 'active' : '';
      b.appendChild(createIcon(tabKey, 18));
      b.appendChild(document.createTextNode(t(state.lang, labelKey)));
      b.onclick = () => { state.tab = tabKey; render(); };
      nav.appendChild(b);
    }
    shell.appendChild(nav);
  }

  root.appendChild(shell);
}

async function init() {
  requestPersistentStorage();
  if (!isCapacitorNative(window) && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
  const [lang, theme, models, worker, usage, prompts, enterSend] = await Promise.all([
    getMeta('ui_lang'), getMeta('ui_theme'), getMeta('synced_models_v1'),
    getMeta('worker_url_v1'), getMeta('usage_stats_v1'), getMeta('custom_prompts_v1'), getMeta('enter_to_send'),
  ]);
  if (lang === 'en' || lang === 'bn') state.lang = lang;
  if (theme) state.theme = theme;
  if (models) state.modelsByProvider = models;
  if (typeof worker === 'string') state.workerUrl = worker;
  if (usage) state.usageMap = usage;
  if (prompts) state.customPrompts = prompts;
  if (typeof enterSend === 'boolean') state.enterToSend = enterSend;

  state.hasVault = await vault.hasVault();
  state.unlocked = vault.isUnlocked();
  await refreshChats();
  window.addEventListener('online', () => { state.isOffline = false; render(); });
  window.addEventListener('offline', () => { state.isOffline = true; render(); });
  render();
}

init();
