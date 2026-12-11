import { createIcon } from './icons.js';
import { t } from '../core/i18n.js';
import { renderChatView, scrollToBottom } from './chat.js';
import { renderSettingsView } from './settings.js';
import { renderResearchView } from './research.js';
import { renderAuditView } from './audit.js';
import { renderHistoryView } from './history.js';
import { dispatchChatStream } from '../core/router.js';
import { saveSession } from '../core/history.js';

export class AppShell {
  constructor(rootEl) {
    this.root = rootEl;
    this.activeTab = 'chat';
    this.lang = localStorage.getItem('smd_lang') || 'bn';
    this.theme = localStorage.getItem('smd_theme') || 'dark';
    this.accent = localStorage.getItem('smd_accent') || 'teal';
    this.fontSize = localStorage.getItem('smd_font_size') || '15.5px';
    this.abortController = null;

    this.state = {
      sessionId: localStorage.getItem('smd_active_session_id') || String(Date.now()),
      messages: JSON.parse(localStorage.getItem('smd_chat_messages') || '[]'),
      isGenerating: false,
      selectedTone: 'toneNormal',
      selectedModel: 'auto'
    };
    this.applyPreferences();
  }

  applyPreferences() {
    document.documentElement.setAttribute('data-theme', this.theme);
    document.documentElement.setAttribute('data-accent', this.accent);
    document.documentElement.style.setProperty('--user-font-size', this.fontSize);
  }

  init() {
    this.root.innerHTML = '';
    const shell = document.createElement('div');
    shell.className = 'app-shell';

    const topBar = document.createElement('header');
    topBar.className = 'top-bar';
    topBar.innerHTML = `<div class="brand-wrap"><div class="brand-dot">S</div><h1 class="top-bar-title">${t('appName', this.lang)}</h1></div>`;

    const actions = document.createElement('div');
    actions.className = 'top-bar-actions';

    const themeBtn = document.createElement('button');
    themeBtn.className = 'btn btn-sm';
    themeBtn.appendChild(createIcon('theme', 16));
    themeBtn.onclick = () => { this.theme = this.theme === 'dark' ? 'light' : 'dark'; localStorage.setItem('smd_theme', this.theme); this.applyPreferences(); };
    actions.appendChild(themeBtn);

    const newBtn = document.createElement('button');
    newBtn.className = 'btn btn-sm btn-pill';
    newBtn.textContent = `+ ${t('newChat', this.lang)}`;
    newBtn.onclick = () => this.startNewChat();
    actions.appendChild(newBtn);

    topBar.appendChild(actions);
    shell.appendChild(topBar);

    this.viewContainer = document.createElement('div');
    this.viewContainer.style.cssText = 'flex:1; display:flex; flex-direction:column; overflow:hidden;';
    shell.appendChild(this.viewContainer);

    const nav = document.createElement('nav');
    nav.className = 'bottom-nav';
    this.navButtons = {};
    [
      { id: 'chat', label: t('navChat', this.lang), icon: 'chat' },
      { id: 'research', label: t('navResearch', this.lang), icon: 'research' },
      { id: 'audit', label: t('navAudit', this.lang), icon: 'audit' },
      { id: 'history', label: t('navHistory', this.lang), icon: 'history' },
      { id: 'settings', label: t('navSettings', this.lang), icon: 'settings' }
    ].forEach(tab => {
      const btn = document.createElement('button');
      btn.appendChild(createIcon(tab.icon, 20));
      const sp = document.createElement('span');
      sp.textContent = tab.label;
      btn.appendChild(sp);
      if (tab.id === this.activeTab) btn.classList.add('active');
      btn.onclick = () => this.switchTab(tab.id);
      nav.appendChild(btn);
      this.navButtons[tab.id] = btn;
    });

    shell.appendChild(nav);
    this.root.appendChild(shell);
    this.renderCurrentView();
  }

  switchTab(tabId) {
    this.activeTab = tabId;
    Object.keys(this.navButtons).forEach(id => this.navButtons[id].classList.toggle('active', id === tabId));
    this.renderCurrentView();
  }

  renderCurrentView() {
    this.viewContainer.innerHTML = '';
    if (this.activeTab === 'chat') this.renderChat();
    else if (this.activeTab === 'research') renderResearchView(this.viewContainer, { lang: this.lang });
    else if (this.activeTab === 'audit') renderAuditView(this.viewContainer);
    else if (this.activeTab === 'history') {
      renderHistoryView(this.viewContainer, {
        onOpenSession: s => {
          this.state.sessionId = s.id;
          this.state.messages = s.messages;
          this.saveMessages();
          this.switchTab('chat');
        }
      });
    } else if (this.activeTab === 'settings') {
      renderSettingsView(this.viewContainer, {
        lang: this.lang,
        onPreferencesChanged: () => this.applyPreferences(),
        onLangChanged: l => { this.lang = l; localStorage.setItem('smd_lang', l); this.init(); }
      });
    }
  }

  renderChat() {
    renderChatView(this.viewContainer, {
      messages: this.state.messages,
      isGenerating: this.state.isGenerating,
      selectedTone: this.state.selectedTone,
      selectedModel: this.state.selectedModel,
      lang: this.lang,
      onToneChange: tone => (this.state.selectedTone = tone),
      onModelChange: m => (this.state.selectedModel = m),
      onSendMessage: p => this.handleUserMessage(p),
      onStopGeneration: () => this.stopGeneration(),
      onRegenerate: i => this.handleRegenerate(i)
    });
  }

  async handleUserMessage({ content, attachment }) {
    if (this.state.isGenerating) return;
    this.state.messages.push({
      role: 'user',
      content,
      attachment,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    });
    this.saveMessages();
    this.state.isGenerating = true;
    this.abortController = new AbortController();
    this.renderChat();

    let acc = '';
    let modelName = 'AI';
    const box = document.getElementById('chat-messages-container');
    const bubble = document.getElementById('streaming-bubble');

    try {
      await dispatchChatStream({
        messages: this.state.messages,
        tone: this.state.selectedTone,
        selectedModel: this.state.selectedModel,
        signal: this.abortController.signal,
        onModelSelected: m => {
          modelName = m;
          if (bubble) bubble.querySelector('.message-meta span').textContent = `🤖 ${m}`;
        },
        onChunk: chunk => {
          acc += chunk;
          if (bubble) {
            bubble.querySelector('.typing-wave')?.remove();
            let body = bubble.querySelector('.message-body');
            if (!body) { body = document.createElement('div'); body.className = 'message-body'; bubble.appendChild(body); }
            body.textContent = acc;
            scrollToBottom(box, false);
          }
        }
      });
      this.state.messages.push({ role: 'assistant', model: modelName, content: acc || 'উত্তর পাওয়া যায়নি।', time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) });
    } catch (err) {
      if (!this.abortController.signal.aborted) {
        this.state.messages.push({ role: 'assistant', model: 'System', content: `⚠️ ত্রুটি: ${err.message}`, time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) });
      }
    } finally {
      this.state.isGenerating = false;
      this.abortController = null;
      this.saveMessages();
      this.renderChat();
    }
  }

  stopGeneration() { this.abortController?.abort(); this.state.isGenerating = false; this.saveMessages(); this.renderChat(); }

  handleRegenerate(idx) {
    if (idx > 0 && this.state.messages[idx - 1]?.role === 'user') {
      const prev = this.state.messages[idx - 1];
      this.state.messages.splice(idx, 1);
      this.handleUserMessage({ content: prev.content, attachment: prev.attachment });
    }
  }

  startNewChat() {
    if (this.state.messages.length > 0) saveSession({ id: this.state.sessionId, messages: this.state.messages });
    this.state.sessionId = String(Date.now());
    this.state.messages = [];
    this.saveMessages();
    this.switchTab('chat');
  }

  saveMessages() {
    localStorage.setItem('smd_active_session_id', this.state.sessionId);
    localStorage.setItem('smd_chat_messages', JSON.stringify(this.state.messages));
    saveSession({ id: this.state.sessionId, messages: this.state.messages });
  }
}
