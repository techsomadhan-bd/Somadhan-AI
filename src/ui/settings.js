import { vault } from '../core/vault.js';
import { t } from '../core/i18n.js';
import { createIcon } from './icons.js';

export function renderSettingsView(container, options = {}) {
  const { lang = 'bn', onPreferencesChanged = () => {} } = options;
  container.innerHTML = '';

  const mainArea = document.createElement('div');
  mainArea.className = 'main-area';

  // ভল্ট নিরাপত্তা কার্ড
  const vaultCard = document.createElement('div');
  vaultCard.className = 'vault-card';

  if (!vault.hasVault()) {
    vaultCard.innerHTML = `
      <div class="card-header">
        <h3 style="margin: 0;">🔐 ${t('createVaultTitle', lang)}</h3>
        <span class="badge warn">নতুন ভল্ট</span>
      </div>
      <p class="muted-text">${t('vaultHonestNote', lang)}</p>
      <input type="password" id="vault-pass" class="input" placeholder="${t('passphrasePlaceholder', lang)}" />
      <button class="btn btn-primary" id="btn-create-vault">${t('createVaultBtn', lang)}</button>
      <div id="vault-msg" class="error-text"></div>
    `;
    mainArea.appendChild(vaultCard);

    vaultCard.querySelector('#btn-create-vault').onclick = async () => {
      const pass = vaultCard.querySelector('#vault-pass').value;
      const msg = vaultCard.querySelector('#vault-msg');
      try {
        await vault.createVault(pass);
        renderSettingsView(container, options);
      } catch (err) {
        msg.textContent = err.message;
      }
    };
  } else if (!vault.isUnlocked) {
    vaultCard.innerHTML = `
      <div class="card-header">
        <h3 style="margin: 0;">🔒 ${t('unlockVaultTitle', lang)}</h3>
        <span class="badge warn">লকড</span>
      </div>
      <p class="muted-text">${t('vaultHonestNote', lang)}</p>
      <input type="password" id="vault-pass" class="input" placeholder="${t('passphrasePlaceholder', lang)}" />
      <button class="btn btn-primary" id="btn-unlock-vault">${t('unlockBtn', lang)}</button>
      <div id="vault-msg" class="error-text"></div>
    `;
    mainArea.appendChild(vaultCard);

    vaultCard.querySelector('#btn-unlock-vault').onclick = async () => {
      const pass = vaultCard.querySelector('#vault-pass').value;
      const msg = vaultCard.querySelector('#vault-msg');
      try {
        await vault.unlock(pass);
        renderSettingsView(container, options);
      } catch (err) {
        msg.textContent = err.message;
      }
    };
  } else {
    // ভল্ট আনলকড - API Key কনফিগারেশন
    const keys = vault.getKeys() || {};
    vaultCard.innerHTML = `
      <div class="card-header">
        <h3 style="margin: 0;">🔓 এনক্রিপ্টেড কি-ভল্ট (সক্রিয়)</h3>
        <button class="btn btn-sm btn-danger" id="btn-lock-vault">ভল্ট লক করুন</button>
      </div>
      <p class="muted-text">${t('vaultHonestNote', lang)}</p>
      
      <div style="display: flex; flex-direction: column; gap: 12px; margin-top: 10px;">
        <!-- Groq Key -->
        <div>
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
            <strong>Groq Cloud API Key (আল্ট্রা ফাস্ট Llama-3)</strong>
            <a href="https://console.groq.com/keys" target="_blank" rel="noopener" style="font-size: 0.8rem; color: var(--accent-primary);">${t('getFreeKey', lang)}</a>
          </div>
          <input type="password" id="key-groq" class="input" placeholder="gsk_..." value="${keys.groqKey || ''}" />
        </div>

        <!-- Gemini Project Slot 1 -->
        <div>
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
            <strong>Google AI Studio Key (Gemini 2.5 / 1.5 Pro)</strong>
            <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener" style="font-size: 0.8rem; color: var(--accent-primary);">${t('getFreeKey', lang)}</a>
          </div>
          <input type="password" id="key-gemini" class="input" placeholder="AIzaSy..." value="${keys.geminiKeys?.[0] || ''}" />
        </div>

        <!-- OpenRouter Key -->
        <div>
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
            <strong>OpenRouter API Key (ফ্রি মডেল রাউটার)</strong>
            <a href="https://openrouter.ai/keys" target="_blank" rel="noopener" style="font-size: 0.8rem; color: var(--accent-primary);">${t('getFreeKey', lang)}</a>
          </div>
          <input type="password" id="key-openrouter" class="input" placeholder="sk-or-..." value="${keys.openRouterKey || ''}" />
        </div>

        <button class="btn btn-primary" id="btn-save-keys" style="margin-top: 8px;">💾 ${t('saveKeyBtn', lang)}</button>
        <div id="keys-status"></div>
      </div>
    `;
    mainArea.appendChild(vaultCard);

    vaultCard.querySelector('#btn-lock-vault').onclick = () => {
      vault.lock();
      renderSettingsView(container, options);
    };

    vaultCard.querySelector('#btn-save-keys').onclick = async () => {
      const groqKey = vaultCard.querySelector('#key-groq').value.trim();
      const geminiKey = vaultCard.querySelector('#key-gemini').value.trim();
      const openRouterKey = vaultCard.querySelector('#key-openrouter').value.trim();
      const statusEl = vaultCard.querySelector('#keys-status');

      try {
        await vault.updateKeys({
          groqKey,
          geminiKeys: [geminiKey],
          openRouterKey
        });
        statusEl.innerHTML = `<span class="success-text">✅ ${t('keySavedMsg', lang)}</span>`;
        setTimeout(() => (statusEl.innerHTML = ''), 2500);
      } catch (err) {
        statusEl.innerHTML = `<span class="error-text">❌ ${err.message}</span>`;
      }
    };
  }

  // থিম, স্টাইল ও ফন্ট প্রিফারেন্স কার্ড
  const prefsCard = document.createElement('div');
  prefsCard.className = 'vault-card';
  prefsCard.innerHTML = `
    <h3 style="margin: 0;">🎨 ${t('secPrefs', lang)}</h3>
    <div style="display: flex; flex-direction: column; gap: 10px; margin-top: 8px;">
      <div>
        <label style="font-size: 0.85rem; font-weight: 700;">অ্যাকসেন্ট কালার:</label>
        <div class="row-wrap" style="margin-top: 6px;">
          <button class="btn btn-sm btn-pill" data-accent="teal">Teal (ডিফল্ট)</button>
          <button class="btn btn-sm btn-pill" data-accent="purple">Cosmic Purple</button>
          <button class="btn btn-sm btn-pill" data-accent="blue">Ocean Blue</button>
          <button class="btn btn-sm btn-pill" data-accent="amber">Sunset Amber</button>
        </div>
      </div>
      <div>
        <label style="font-size: 0.85rem; font-weight: 700;">ফন্ট সাইজ স্কেল:</label>
        <input type="range" id="font-slider" min="13" max="19" step="0.5" value="${parseFloat(localStorage.getItem('smd_font_size') || '15.5')}" style="width: 100%; margin-top: 6px;" />
      </div>
    </div>
  `;
  mainArea.appendChild(prefsCard);

  prefsCard.querySelectorAll('button[data-accent]').forEach(btn => {
    btn.onclick = () => {
      const accent = btn.getAttribute('data-accent');
      localStorage.setItem('smd_accent', accent);
      document.documentElement.setAttribute('data-accent', accent);
      onPreferencesChanged();
    };
  });

  prefsCard.querySelector('#font-slider').oninput = (e) => {
    const size = `${e.target.value}px`;
    localStorage.setItem('smd_font_size', size);
    document.documentElement.style.setProperty('--user-font-size', size);
  };

  container.appendChild(mainArea);
}
