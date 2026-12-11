import { createIcon } from './icons.js';
import { t } from '../core/i18n.js';
import { renderChatView, scrollToBottom } from './chat.js';
import { renderSettingsView } from './settings.js';
import { dispatchChatStream } from '../core/router.js';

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
      messages: JSON.parse(localStorage.getItem('smd_chat_messages') || '[]'),
      isGenerating: false,
      selectedTone: 'toneNormal'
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

    const brand = document.createElement('div');
    brand.className = 'brand-wrap';
    brand.innerHTML = `
      <div class="brand-dot">S</div>
      <div>
        <h1 class="top-bar-title">${t('appName', this.lang)}</h1>
      </div>
    `;
    topBar.appendChild(brand);

    const actions = document.createElement('div');
    actions.className = 'top-bar-actions';

    const themeBtn = document.createElement('button');
    themeBtn.className = 'btn btn-sm';
    themeBtn.title = 'Theme Toggle';
    themeBtn.appendChild(createIcon('theme', 16));
    themeBtn.onclick = () => this.toggleTheme();
    actions.appendChild(themeBtn);

    const newChatBtn = document.createElement('button');
    newChatBtn.className = 'btn btn-sm btn-pill';
    newChatBtn.textContent = `+ ${t('newChat', this.lang)}`;
    newChatBtn.onclick = () => this.startNewChat();
    actions.appendChild(newChatBtn);

    topBar.appendChild(actions);
    shell.appendChild(topBar);

    this.viewContainer = document.createElement('div');
    this.viewContainer.style.flex = '1';
    this.viewContainer.style.display = 'flex';
    this.viewContainer.style.flexDirection = 'column';
    this.viewContainer.style.overflow = 'hidden';
    shell.appendChild(this.viewContainer);

    const nav = document.createElement('nav');
    nav.className = 'bottom-nav';

    const tabs = [
      { id: 'chat', label: t('navChat', this.lang), icon: 'chat' },
      { id: 'research', label: t('navResearch', this.lang), icon: 'research' },
      { id: 'audit', label: t('navAudit', this.lang), icon: 'audit' },
      { id: 'history', label: t('navHistory', this.lang), icon: 'history' },
      { id: 'settings', label: t('navSettings', this.lang), icon: 'settings' }
    ];

    this.navButtons = {};
    tabs.forEach(tab => {
      const btn = document.createElement('button');
      btn.appendChild(createIcon(tab.icon, 20));
      const span = document.createElement('span');
      span.textContent = tab.label;
      btn.appendChild(span);

      if (tab.id === this.activeTab) btn.classList.add('active');

      btn.onclick = () => this.switchTab(tab.id);
      nav.appendChild(btn);
      this.navButtons[tab.id] = btn;
    });

    shell.appendChild(nav);
    this.root.appendChild(shell);

    this.renderCurrentView();
  }

  toggleTheme() {
    this.theme = this.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('smd_theme', this.theme);
    this.applyPreferences();
  }

  switchTab(tabId) {
    if (this.activeTab === tabId) return;
    this.activeTab = tabId;

    Object.keys(this.navButtons).forEach(id => {
      this.navButtons[id].classList.toggle('active', id === tabId);
    });

    this.renderCurrentView();
  }

  renderCurrentView() {
    this.viewContainer.innerHTML = '';

    switch (this.activeTab) {
      case 'chat':
        this.renderChat();
        break;
      case 'settings':
        renderSettingsView(this.viewContainer, {
          lang: this.lang,
          onPreferencesChanged: () => this.applyPreferences()
        });
        break;
      case 'research':
        this.renderPlaceholder('🔬 ' + t('navResearch', this.lang), 'ডিপ ওয়েব সার্চ ও ফ্যাক্ট-চেক মডিউল প্রস্তুত হচ্ছে...');
        break;
      case 'audit':
        this.renderPlaceholder('🛡️ ' + t('navAudit', this.lang), 'ওয়েবসাইট অডিট ও সিকিউরিটি চেকার মডিউল প্রস্তুত হচ্ছে...');
        break;
      case 'history':
        this.renderPlaceholder('🕒 ' + t('navHistory', this.lang), 'পূর্ববর্তী সংরক্ষিত চ্যাট ও রিপোর্টের ইতিহাস...');
        break;
    }
  }

  renderChat() {
    renderChatView(this.viewContainer, {
      messages: this.state.messages,
      isGenerating: this.state.isGenerating,
      selectedTone: this.state.selectedTone,
      lang: this.lang,
      onToneChange: (tone) => {
        this.state.selectedTone = tone;
      },
      onSendMessage: (payload) => {
        this.handleUserMessage(payload);
      },
      onStopGeneration: () => {
        this.stopGeneration();
      },
      onRegenerate: (idx) => {
        this.handleRegenerate(idx);
      }
    });
  }

  renderPlaceholder(title, desc) {
    const card = document.createElement('div');
    card.className = 'vault-card';
    card.style.margin = 'var(--space-4)';
    card.innerHTML = `
      <h2 style="margin: 0; font-size: 1.25rem;">${title}</h2>
      <p class="muted-text" style="margin-top: 6px;">${desc}</p>
      <button class="btn btn-pill" id="back-to-chat" style="align-self: flex-start; margin-top: 10px;">← চ্যাটে ফিরে যান</button>
    `;
    this.viewContainer.appendChild(card);
    card.querySelector('#back-to-chat').onclick = () => this.switchTab('chat');
  }

  async handleUserMessage({ content, attachment }) {
    if (this.state.isGenerating) return;

    const userMsg = {
      role: 'user',
      content,
      attachment,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    this.state.messages.push(userMsg);
    this.saveMessages();
    this.state.isGenerating = true;
    this.abortController = new AbortController();

    this.renderChat();

    let accumulatedText = '';
    let chosenModel = 'AI';
    const msgContainer = document.getElementById('chat-messages-container');
    const streamingBubble = document.getElementById('streaming-bubble');

    try {
      await dispatchChatStream({
        messages: this.state.messages,
        tone: this.state.selectedTone,
        signal: this.abortController.signal,
        onModelSelected: (modelName) => {
          chosenModel = modelName;
          if (streamingBubble) {
            streamingBubble.querySelector('.message-meta span').textContent = `🤖 ${modelName}`;
          }
        },
        onChunk: (chunk) => {
          accumulatedText += chunk;
          if (streamingBubble) {
            const wave = streamingBubble.querySelector('.typing-wave');
            if (wave) wave.remove();

            let body = streamingBubble.querySelector('.message-body');
            if (!body) {
              body = document.createElement('div');
              body.className = 'message-body';
              streamingBubble.appendChild(body);
            }
            body.textContent = accumulatedText;
            scrollToBottom(msgContainer, false);
          }
        }
      });

      this.state.messages.push({
        role: 'assistant',
        model: chosenModel,
        content: accumulatedText || 'কোনো রেসপন্স আসেনি।',
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      });
    } catch (err) {
      if (!this.abortController.signal.aborted) {
        this.state.messages.push({
          role: 'assistant',
          model: 'System Alert',
          content: `⚠️ ত্রুটি: ${err.message}`,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        });
      }
    } finally {
      this.state.isGenerating = false;
      this.abortController = null;
      this.saveMessages();
      this.renderChat();
    }
  }

  stopGeneration() {
    if (this.abortController) {
      this.abortController.abort();
      this.state.isGenerating = false;
      this.saveMessages();
      this.renderChat();
    }
  }

  handleRegenerate(index) {
    if (index > 0 && this.state.messages[index - 1]?.role === 'user') {
      const prevMsg = this.state.messages[index - 1];
      this.state.messages.splice(index, 1);
      this.handleUserMessage({ content: prevMsg.content, attachment: prevMsg.attachment });
    }
  }

  startNewChat() {
    if (this.state.messages.length === 0) return;
    if (confirm('আপনি কি নতুন চ্যাট শুরু করতে চান?')) {
      this.state.messages = [];
      this.saveMessages();
      this.renderChat();
    }
  }

  saveMessages() {
    localStorage.setItem('smd_chat_messages', JSON.stringify(this.state.messages));
  }
}
