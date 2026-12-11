import { vault } from '../core/vault.js';
import { t } from '../core/i18n.js';

export function renderSettingsView(container, options = {}) {
  const { lang = 'bn', onPreferencesChanged = () => {}, onLangChanged = () => {} } = options;
  container.innerHTML = '';
  const mainArea = document.createElement('div');
  mainArea.className = 'main-area';

  const vaultCard = document.createElement('div');
  vaultCard.className = 'vault-card';

  if (!vault.hasVault() || !vault.isUnlocked) {
    const isNew = !vault.hasVault();
    vaultCard.innerHTML = `
      <div class="card-header">
        <h3 style="margin:0;">${isNew ? '🔐 ' + t('createVaultTitle', lang) : '🔒 ' + t('unlockVaultTitle', lang)}</h3>
        <span class="badge warn">${isNew ? 'নতুন ভল্ট' : 'লকড'}</span>
      </div>
      <p class="muted-text">${t('vaultHonestNote', lang)}</p>
      <input type="password" id="vault-pass" class="input" placeholder="${t('passphrasePlaceholder', lang)}" />
      <button class="btn btn-primary" id="btn-vault-action">${isNew ? t('createVaultBtn', lang) : t('unlockBtn', lang)}</button>
      <div id="vault-msg" class="error-text"></div>
    `;
    mainArea.appendChild(vaultCard);
    vaultCard.querySelector('#btn-vault-action').onclick = async () => {
      const pass = vaultCard.querySelector('#vault-pass').value;
      try {
        isNew ? await vault.createVault(pass) : await vault.unlock(pass);
        renderSettingsView(container, options);
      } catch (e) {
        vaultCard.querySelector('#vault-msg').textContent = e.message;
      }
    };
  } else {
    const keys = vault.getKeys() || {};
    vaultCard.innerHTML = `
      <div class="card-header">
        <h3 style="margin:0;">🔓 এনক্রিপ্টেড কি-ভল্ট (সক্রিয়)</h3>
        <button class="btn btn-sm btn-danger" id="btn-lock-vault">${t('lockVault', lang)}</button>
      </div>
      <div style="display:flex; flex-direction:column; gap:10px;">
        <div>
          <div style="display:flex; justify-content:space-between; margin-bottom:4px;">
            <strong>Groq API Key</strong>
            <a href="https://console.groq.com/keys" target="_blank" rel="noopener" style="font-size:0.8rem; color:var(--accent-primary);">${t('getFreeKey', lang)}</a>
          </div>
          <div class="composer-row">
            <input type="password" id="key-groq" class="input" placeholder="gsk_..." value="${keys.groqKey || ''}" />
            <button class="btn btn-sm" id="test-groq">${t('testKeyBtn', lang)}</button>
          </div>
        </div>
        <div>
          <div style="display:flex; justify-content:space-between; margin-bottom:4px;">
            <strong>Google Gemini Key</strong>
            <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener" style="font-size:0.8rem; color:var(--accent-primary);">${t('getFreeKey', lang)}</a>
          </div>
          <div class="composer-row">
            <input type="password" id="key-gemini" class="input" placeholder="AIzaSy..." value="${keys.geminiKeys?.[0] || ''}" />
            <button class="btn btn-sm" id="test-gemini">${t('testKeyBtn', lang)}</button>
          </div>
        </div>
        <div>
          <div style="display:flex; justify-content:space-between; margin-bottom:4px;">
            <strong>OpenRouter Key</strong>
            <a href="https://openrouter.ai/keys" target="_blank" rel="noopener" style="font-size:0.8rem; color:var(--accent-primary);">${t('getFreeKey', lang)}</a>
          </div>
          <div class="composer-row">
            <input type="password" id="key-openrouter" class="input" placeholder="sk-or-..." value="${keys.openRouterKey || ''}" />
            <button class="btn btn-sm" id="test-or">${t('testKeyBtn', lang)}</button>
          </div>
        </div>
        <button class="btn btn-primary" id="btn-save-keys">💾 ${t('saveKeyBtn', lang)}</button>
        <div id="keys-status"></div>
      </div>
    `;
    mainArea.appendChild(vaultCard);

    const statusEl = vaultCard.querySelector('#keys-status');
    const testKey = async (url, headers) => {
      statusEl.innerHTML = `<span class="muted-text">⏳ ${t('testingKeyMsg', lang)}</span>`;
      try {
        const r = await fetch(url, { headers });
        statusEl.innerHTML = r.ok ? `<span class="success-text">✅ ${t('testKeyOkMsg', lang)}</span>` : `<span class="error-text">❌ ${t('testKeyFailMsg', lang)} (${r.status})</span>`;
      } catch (e) {
        statusEl.innerHTML = `<span class="error-text">❌ ${e.message}</span>`;
      }
    };

    vaultCard.querySelector('#test-groq').onclick = () => {
      const k = vaultCard.querySelector('#key-groq').value.trim();
      k ? testKey('https://api.groq.com/openai/v1/models', { Authorization: `Bearer ${k}` }) : alert(t('pasteKeyFirst', lang));
    };
    vaultCard.querySelector('#test-gemini').onclick = () => {
      const k = vaultCard.querySelector('#key-gemini').value.trim();
      k ? testKey(`https://generativelanguage.googleapis.com/v1beta/models?key=${k}`, {}) : alert(t('pasteKeyFirst', lang));
    };
    vaultCard.querySelector('#test-or').onclick = () => {
      const k = vaultCard.querySelector('#key-openrouter').value.trim();
      k ? testKey('https://openrouter.ai/api/v1/auth/key', { Authorization: `Bearer ${k}` }) : alert(t('pasteKeyFirst', lang));
    };

    vaultCard.querySelector('#btn-lock-vault').onclick = () => { vault.lock(); renderSettingsView(container, options); };
    vaultCard.querySelector('#btn-save-keys').onclick = async () => {
      await vault.updateKeys({
        groqKey: vaultCard.querySelector('#key-groq').value.trim(),
        geminiKeys: [vaultCard.querySelector('#key-gemini').value.trim()],
        openRouterKey: vaultCard.querySelector('#key-openrouter').value.trim()
      });
      statusEl.innerHTML = `<span class="success-text">✅ ${t('keySavedMsg', lang)}</span>`;
    };
  }

  const prefsCard = document.createElement('div');
  prefsCard.className = 'vault-card';
  prefsCard.innerHTML = `
    <h3 style="margin:0;">🎨 ${t('secPrefs', lang)}</h3>
    <div class="row-wrap">
      <button class="btn btn-sm btn-pill" data-accent="teal">Teal</button>
      <button class="btn btn-sm btn-pill" data-accent="purple">Purple</button>
      <button class="btn btn-sm btn-pill" data-accent="blue">Ocean Blue</button>
      <button class="btn btn-sm btn-pill" data-accent="amber">Amber</button>
    </div>
    <div>
      <label style="font-size:0.85rem; font-weight:700;">ভাষা / Language:</label>
      <div class="row-wrap" style="margin-top:6px;">
        <button class="btn btn-sm" id="lang-bn">বাংলা</button>
        <button class="btn btn-sm" id="lang-en">English</button>
      </div>
    </div>
    <div>
      <label style="font-size:0.85rem; font-weight:700;">ফন্ট সাইজ:</label>
      <input type="range" id="font-slider" min="13" max="19" step="0.5" value="${parseFloat(localStorage.getItem('smd_font_size') || '15.5')}" style="width:100%;" />
    </div>
    <h4 style="margin:8px 0 4px;">🛡️ ${t('secSecurity', lang)}</h4>
    <div class="row-wrap">
      <button class="btn btn-sm" id="btn-export-vault">⬇️ ${t('exportBackupBtn', lang)}</button>
      <button class="btn btn-sm" id="btn-import-vault">⬆️ ${t('importBackupBtn', lang)}</button>
      <input type="file" id="import-file" accept=".json" style="display:none;" />
      <button class="btn btn-sm btn-danger" id="btn-clear-all">🗑️ ${t('clearAllDataBtn', lang)}</button>
    </div>
  `;
  mainArea.appendChild(prefsCard);

  prefsCard.querySelectorAll('button[data-accent]').forEach(b => {
    b.onclick = () => {
      const a = b.getAttribute('data-accent');
      localStorage.setItem('smd_accent', a);
      document.documentElement.setAttribute('data-accent', a);
      onPreferencesChanged();
    };
  });
  prefsCard.querySelector('#lang-bn').onclick = () => onLangChanged('bn');
  prefsCard.querySelector('#lang-en').onclick = () => onLangChanged('en');
  prefsCard.querySelector('#font-slider').oninput = e => {
    const s = `${e.target.value}px`;
    localStorage.setItem('smd_font_size', s);
    document.documentElement.style.setProperty('--user-font-size', s);
  };

  prefsCard.querySelector('#btn-export-vault').onclick = () => {
    const data = localStorage.getItem('smd_encrypted_vault');
    if (!data) return alert('কোনো ভল্ট ডেটা নেই।');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    a.download = 'somadhan-vault-backup.json';
    a.click();
  };

  const impFile = prefsCard.querySelector('#import-file');
  prefsCard.querySelector('#btn-import-vault').onclick = () => impFile.click();
  impFile.onchange = e => {
    const f = e.target.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = ev => {
      try {
        JSON.parse(ev.target.result);
        localStorage.setItem('smd_encrypted_vault', ev.target.result);
        alert('ব্যাকআপ ইমপোর্ট হয়েছে! ভল্ট আনলক করুন।');
        renderSettingsView(container, options);
      } catch { alert('অবৈধ ব্যাকআপ ফাইল।'); }
    };
    r.readAsText(f);
  };

  prefsCard.querySelector('#btn-clear-all').onclick = () => {
    if (confirm(t('clearConfirm', lang))) {
      localStorage.clear();
      location.reload();
    }
  };

  container.appendChild(mainArea);
}
