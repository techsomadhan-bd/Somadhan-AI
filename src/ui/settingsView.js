import { t } from '../core/i18n.js';
import { listBuiltinProviders, listSearchProviders } from '../core/providerRegistry.js';
import { EXPERT_PROMPTS } from '../core/router.js';
import { getUsageSummary } from '../core/usageTracker.js';
import { deleteAllData, exportChatsSafe, importChatsSafe, setMeta } from '../storage/db.js';

function downloadJson(filename, obj) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const u = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = u;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(u);
}

export function renderSettingsView({
  shell,
  state,
  vault,
  makeAdapter,
  refreshChats,
  render,
}) {
  const main = document.createElement('main');
  main.className = 'main-area';

  const heading = document.createElement('h2');
  heading.textContent = t(state.lang, 'settingsTitle');
  main.appendChild(heading);

  const tabsRow = document.createElement('div');
  tabsRow.className = 'tab-pills';
  const sections = [
    ['providers', 'secProviders'],
    ['search', 'secSearch'],
    ['quota', 'secQuotaRouter'],
    ['prefs', 'secPrefs'],
    ['security', 'secSecurity'],
  ];
  for (const [secKey, labelKey] of sections) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = state.settingsSection === secKey ? 'btn btn-sm btn-primary' : 'btn btn-sm';
    b.textContent = t(state.lang, labelKey);
    b.onclick = () => {
      state.settingsSection = secKey;
      render();
    };
    tabsRow.appendChild(b);
  }
  main.appendChild(tabsRow);

  const slots = vault.listKeySlots();

  if (state.settingsSection === 'providers') {
    for (const spec of listBuiltinProviders()) {
      const card = document.createElement('section');
      card.className = 'card';

      const header = document.createElement('div');
      header.className = 'card-header';
      const title = document.createElement('strong');
      title.textContent = spec.name;

      const existing = slots.filter((s) => s.providerId === spec.id);
      const statusBadge = document.createElement('span');
      statusBadge.className = existing.length > 0 ? 'badge ok' : 'badge';
      statusBadge.textContent = existing.length > 0
        ? `Connected (${existing.map((e) => e.maskedKey).join(', ')})`
        : 'Not Configured';

      const link = document.createElement('a');
      link.href = spec.getKeyUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.className = 'btn btn-sm';
      link.textContent = t(state.lang, 'getFreeKey');
      header.append(title, statusBadge, link);

      const info = document.createElement('div');
      info.className = 'muted-text';
      info.textContent = spec.limitsNote;

      const inputRow = document.createElement('div');
      inputRow.className = 'row-wrap';
      const keyInput = document.createElement('input');
      keyInput.type = 'password';
      keyInput.className = 'input';
      keyInput.style.flex = '1';
      keyInput.placeholder = t(state.lang, 'apiKeyPlaceholder');

      const eyeBtn = document.createElement('button');
      eyeBtn.type = 'button';
      eyeBtn.className = 'btn btn-sm';
      eyeBtn.textContent = 'Show';
      eyeBtn.onclick = () => {
        keyInput.type = keyInput.type === 'password' ? 'text' : 'password';
        eyeBtn.textContent = keyInput.type === 'password' ? 'Show' : 'Hide';
      };
      inputRow.append(keyInput, eyeBtn);

      let confirmCheckbox = null;
      if (spec.isLocal) {
        const lbl = document.createElement('label');
        lbl.className = 'muted-text row-wrap';
        confirmCheckbox = document.createElement('input');
        confirmCheckbox.type = 'checkbox';
        if (existing.length > 0) confirmCheckbox.checked = true;
        lbl.append(confirmCheckbox, document.createTextNode(t(state.lang, 'confirmOllamaHost')));
        card.append(header, info, lbl, inputRow);
      } else {
        card.append(header, info, inputRow);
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
      const defaultSlotId = `${spec.id}_slot_1`;

      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'btn btn-sm btn-primary';
      saveBtn.textContent = t(state.lang, 'saveKeyBtn');
      saveBtn.onclick = async () => {
        try {
          await vault.setKeySlot({
            slotId: defaultSlotId,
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
      testBtn.className = 'btn btn-sm';
      testBtn.textContent = t(state.lang, 'testKeyBtn');
      testBtn.onclick = async () => {
        msgEl.className = 'muted-text';
        msgEl.textContent = t(state.lang, 'testingKeyMsg');
        const typedKey = keyInput.value.trim();

        try {
          const adapter = makeAdapter(spec.id);
          let res;
          if (typedKey) {
            res = await adapter.testKey({ apiKey: typedKey });
            if (res.ok) {
              await vault.setKeySlot({
                slotId: defaultSlotId,
                providerId: spec.id,
                label: spec.name,
                apiKey: typedKey,
                baseUrl: spec.baseUrl,
                confirmedCustomHost: Boolean(confirmCheckbox?.checked),
              });
              keyInput.value = '';
              msgEl.className = 'success-text';
              msgEl.textContent = `${t(state.lang, 'testKeyOkMsg')} ${res.modelsCount}`;
              render();
              return;
            }
          } else if (existing.length > 0) {
            res = await adapter.testKey({ slotId: existing[0].slotId });
          } else {
            msgEl.className = 'error-text';
            msgEl.textContent = t(state.lang, 'pasteKeyFirst');
            return;
          }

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
      syncBtn.className = 'btn btn-sm';
      syncBtn.textContent = t(state.lang, 'syncModelsBtn');
      syncBtn.onclick = async () => {
        if (existing.length === 0) {
          msgEl.className = 'error-text';
          msgEl.textContent = t(state.lang, 'pasteKeyFirst');
          return;
        }
        try {
          const models = await makeAdapter(spec.id).listModels({ slotId: existing[0].slotId });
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

      if (spec.id === 'gemini' && existing.length > 0) {
        const addSlotBtn = document.createElement('button');
        addSlotBtn.type = 'button';
        addSlotBtn.className = 'btn btn-sm';
        addSlotBtn.textContent = t(state.lang, 'addProjectSlotBtn');
        addSlotBtn.onclick = async () => {
          const typedKey = keyInput.value.trim();
          if (!typedKey) {
            msgEl.className = 'error-text';
            msgEl.textContent = t(state.lang, 'pasteKeyFirst');
            return;
          }
          const nextNum = existing.length + 1;
          await vault.setKeySlot({
            slotId: `gemini_slot_${nextNum}`,
            providerId: 'gemini',
            label: `Gemini Project ${nextNum}`,
            apiKey: typedKey,
            baseUrl: spec.baseUrl,
          });
          keyInput.value = '';
          render();
        };
        btnRow.appendChild(addSlotBtn);
      }

      card.append(btnRow, msgEl);
      main.appendChild(card);
    }

    // Custom OpenAI-Compatible Provider (S11)
    const customCard = document.createElement('section');
    customCard.className = 'card';
    const customTitle = document.createElement('strong');
    customTitle.textContent = t(state.lang, 'customProviderTitle');
    const cUrl = document.createElement('input');
    cUrl.type = 'url';
    cUrl.className = 'input';
    cUrl.placeholder = t(state.lang, 'customUrlPlaceholder');
    const cKey = document.createElement('input');
    cKey.type = 'password';
    cKey.className = 'input';
    cKey.placeholder = t(state.lang, 'apiKeyPlaceholder');
    const cModel = document.createElement('input');
    cModel.type = 'text';
    cModel.className = 'input';
    cModel.placeholder = t(state.lang, 'customModelPlaceholder');
    const cChkLbl = document.createElement('label');
    cChkLbl.className = 'muted-text row-wrap';
    const cChk = document.createElement('input');
    cChk.type = 'checkbox';
    cChkLbl.append(cChk, document.createTextNode(t(state.lang, 'confirmCustomHost')));
    const cMsg = document.createElement('div');
    const cSave = document.createElement('button');
    cSave.type = 'button';
    cSave.className = 'btn btn-sm btn-primary';
    cSave.textContent = t(state.lang, 'saveKeyBtn');
    cSave.onclick = async () => {
      try {
        await vault.setKeySlot({
          slotId: 'custom_slot_1',
          providerId: 'custom_1',
          label: 'Custom OpenAI',
          apiKey: cKey.value,
          baseUrl: cUrl.value.trim(),
          confirmedCustomHost: cChk.checked,
        });
        if (cModel.value.trim()) {
          state.modelsByProvider.custom_1 = [{ id: cModel.value.trim(), name: cModel.value.trim() }];
          await setMeta('synced_models_v1', state.modelsByProvider);
        }
        cKey.value = '';
        render();
      } catch (err) {
        cMsg.className = 'error-text';
        cMsg.textContent = err.message;
      }
    };
    customCard.append(customTitle, cUrl, cKey, cModel, cChkLbl, cSave, cMsg);
    main.appendChild(customCard);
  }

  if (state.settingsSection === 'search') {
    for (const sSpec of listSearchProviders()) {
      const card = document.createElement('section');
      card.className = 'card';
      const top = document.createElement('div');
      top.className = 'card-header';
      const title = document.createElement('strong');
      title.textContent = sSpec.name;
      const existing = slots.find((s) => s.providerId === sSpec.id);
      const badge = document.createElement('span');
      badge.className = existing ? 'badge ok' : 'badge';
      badge.textContent = existing ? `Saved (${existing.maskedKey})` : 'Not Configured';
      const link = document.createElement('a');
      link.href = sSpec.getKeyUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.className = 'btn btn-sm';
      link.textContent = t(state.lang, 'getFreeKey');
      top.append(title, badge, link);

      const keyInput = document.createElement('input');
      keyInput.type = 'password';
      keyInput.className = 'input';
      keyInput.placeholder = t(state.lang, 'apiKeyPlaceholder');
      const msgEl = document.createElement('div');
      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'btn btn-sm btn-primary';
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
      card.append(top, keyInput, saveBtn, msgEl);
      main.appendChild(card);
    }

    const workerCard = document.createElement('section');
    workerCard.className = 'card';
    const wTitle = document.createElement('strong');
    wTitle.textContent = 'BYO Cloudflare Worker (Optional on Web; APK uses Native HTTP)';
    const workerInput = document.createElement('input');
    workerInput.type = 'url';
    workerInput.className = 'input';
    workerInput.value = state.workerUrl;
    workerInput.placeholder = t(state.lang, 'workerUrlPlaceholder');
    const workerSave = document.createElement('button');
    workerSave.type = 'button';
    workerSave.className = 'btn btn-sm';
    workerSave.textContent = t(state.lang, 'saveWorkerBtn');
    workerSave.onclick = async () => {
      state.workerUrl = workerInput.value.trim();
      await setMeta('worker_url_v1', state.workerUrl);
      render();
    };
    workerCard.append(wTitle, workerInput, workerSave);
    main.appendChild(workerCard);
  }

  if (state.settingsSection === 'quota') {
    const quotaCard = document.createElement('section');
    quotaCard.className = 'card';
    const qHead = document.createElement('strong');
    qHead.textContent = 'Usage & Free-Tier Quota Estimates (Local Counter)';
    quotaCard.appendChild(qHead);

    for (const pid of ['gemini', 'groq', 'openrouter', 'ollama', 'tavily', 'exa']) {
      const sum = getUsageSummary(state.usageMap, pid);
      const row = document.createElement('div');
      row.className = 'card';
      row.style.padding = '10px';
      const top = document.createElement('div');
      top.className = 'card-header';
      const name = document.createElement('strong');
      name.textContent = pid.toUpperCase();
      const stat = document.createElement('span');
      stat.className = sum.nearLimit ? 'badge warn' : 'badge';
      stat.textContent = sum.limit
        ? `${sum.requests} / ${sum.limit} ${sum.unit} (${sum.percent}%)`
        : `${sum.requests} req`;
      top.append(name, stat);

      const tok = document.createElement('div');
      tok.className = 'muted-text';
      tok.textContent = `Tokens today: In ${sum.promptTokens} · Out ${sum.outputTokens} · ${sum.label}`;
      row.append(top, tok);

      if (sum.limit) {
        const track = document.createElement('div');
        track.className = 'progress-track';
        const fill = document.createElement('div');
        fill.className = 'progress-fill';
        fill.style.width = `${sum.percent}%`;
        track.appendChild(fill);
        row.appendChild(track);
      }
      quotaCard.appendChild(row);
    }
    main.appendChild(quotaCard);

    const promptCard = document.createElement('section');
    promptCard.className = 'card';
    const pHead = document.createElement('strong');
    pHead.textContent = 'Smart Router Expert System Prompts (Editable)';
    promptCard.appendChild(pHead);

    const editors = {};
    for (const [task, defaultText] of Object.entries(EXPERT_PROMPTS)) {
      const lbl = document.createElement('label');
      lbl.className = 'muted-text';
      lbl.textContent = `Task: ${task}`;
      const ta = document.createElement('textarea');
      ta.className = 'textarea';
      ta.rows = 2;
      ta.value = state.customPrompts?.[task] || defaultText;
      editors[task] = ta;
      promptCard.append(lbl, ta);
    }

    const pBtns = document.createElement('div');
    pBtns.className = 'row-wrap';
    const saveP = document.createElement('button');
    saveP.type = 'button';
    saveP.className = 'btn btn-sm btn-primary';
    saveP.textContent = t(state.lang, 'savePromptsBtn');
    saveP.onclick = async () => {
      const next = {};
      for (const [k, ta] of Object.entries(editors)) next[k] = ta.value;
      state.customPrompts = next;
      await setMeta('custom_prompts_v1', next);
      render();
    };
    const resetP = document.createElement('button');
    resetP.type = 'button';
    resetP.className = 'btn btn-sm';
    resetP.textContent = t(state.lang, 'resetPromptsBtn');
    resetP.onclick = async () => {
      state.customPrompts = {};
      await setMeta('custom_prompts_v1', {});
      render();
    };
    pBtns.append(saveP, resetP);
    promptCard.appendChild(pBtns);
    main.appendChild(promptCard);

    const logDet = document.createElement('details');
    logDet.className = 'card';
    const logSum = document.createElement('summary');
    logSum.textContent = `Router Decision Log (${state.routerLogs.length})`;
    logDet.appendChild(logSum);
    for (const l of state.routerLogs) {
      const row = document.createElement('div');
      row.className = 'muted-text';
      row.textContent = `${l.time.slice(11, 19)} · ${l.taskType} -> ${l.provider} (${l.model}) · ${l.reason}`;
      logDet.appendChild(row);
    }
    main.appendChild(logDet);
  }

  if (state.settingsSection === 'prefs') {
    const prefCard = document.createElement('section');
    prefCard.className = 'card';

    const tLbl = document.createElement('strong');
    tLbl.textContent = t(state.lang, 'themeLabel');
    const themeSel = document.createElement('select');
    themeSel.className = 'select';
    for (const optVal of ['system', 'dark', 'light']) {
      const o = document.createElement('option');
      o.value = optVal;
      o.textContent = optVal.toUpperCase();
      if (state.theme === optVal) o.selected = true;
      themeSel.appendChild(o);
    }
    themeSel.onchange = async () => {
      state.theme = themeSel.value;
      await setMeta('ui_theme', state.theme);
      render();
    };

    const enterLbl = document.createElement('label');
    enterLbl.className = 'row-wrap';
    const enterChk = document.createElement('input');
    enterChk.type = 'checkbox';
    enterChk.checked = state.enterToSend;
    enterChk.onchange = async () => {
      state.enterToSend = enterChk.checked;
      await setMeta('enter_to_send', state.enterToSend);
    };
    enterLbl.append(enterChk, document.createTextNode(t(state.lang, 'enterSendLabel')));

    prefCard.append(tLbl, themeSel, enterLbl);
    main.appendChild(prefCard);
  }

  if (state.settingsSection === 'security') {
    const secCard = document.createElement('section');
    secCard.className = 'card';
    const secTitle = document.createElement('strong');
    secTitle.textContent = t(state.lang, 'dataSafetyTitle');

    const checks = [
      'PBKDF2-SHA256 (310,000 iterations) + AES-GCM Vault Active',
      'S11 Key-Host Binding Active',
      'S15 Secret Guard Active on Chat Composer',
      'S18 DOMPurify XSS & Remote Image Blocker Active',
      'S8 Zero Telemetry / Analytics',
    ];
    for (const c of checks) {
      const b = document.createElement('div');
      b.className = 'badge ok';
      b.textContent = `✓ ${c}`;
      secCard.appendChild(b);
    }

    const safetyRow = document.createElement('div');
    safetyRow.className = 'row-wrap';

    const exportBtn = document.createElement('button');
    exportBtn.type = 'button';
    exportBtn.className = 'btn btn-sm';
    exportBtn.textContent = t(state.lang, 'exportChatsBtn');
    exportBtn.onclick = async () => {
      const data = await exportChatsSafe();
      downloadJson(`somadhan-ai-chats-${Date.now()}.json`, data);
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
        const count = Array.isArray(json?.chats) ? json.chats.length : 0;
        if (!confirm(`Import ${count} chat(s)? Existing chats with different IDs will be merged.`)) return;
        await importChatsSafe(json);
        await refreshChats();
        render();
      } catch (err) {
        alert(err.message);
      }
    };

    const importBtn = document.createElement('button');
    importBtn.type = 'button';
    importBtn.className = 'btn btn-sm';
    importBtn.textContent = t(state.lang, 'importChatsBtn');
    importBtn.onclick = () => importInput.click();

    const deleteAllBtn = document.createElement('button');
    deleteAllBtn.type = 'button';
    deleteAllBtn.className = 'btn btn-sm btn-danger';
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
    secCard.append(secTitle, safetyRow);
    main.appendChild(secCard);
  }

  shell.appendChild(main);
}
