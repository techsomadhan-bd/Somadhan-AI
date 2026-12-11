import { runPassiveSiteChecks } from '../core/auditChecks.js';
import { buildAuditReport } from '../core/auditReport.js';
import { t } from '../core/i18n.js';
import { runResearchPipeline } from '../core/researchPipeline.js';
import { validateFetchUrl } from '../core/ssrfPolicy.js';
import { recordProviderUsage } from '../core/usageTracker.js';
import { setMeta } from '../storage/db.js';

function downloadTextFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const u = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = u;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(u);
}

function renderReportExportButtons(container, state, prefix, markdown) {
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

export function renderResearchView({
  shell,
  state,
  aiSlots,
  searchSlots,
  getAvailableModels,
  makeAdapter,
  makeSearchAdapter,
  createPageFetcher,
  renderSafeMarkdown,
  render,
}) {
  const main = document.createElement('main');
  main.className = 'main-area';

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
    form.className = 'card';
    form.style.padding = '0';
    form.style.border = 'none';
    form.style.boxShadow = 'none';

    const queryInput = document.createElement('textarea');
    queryInput.className = 'textarea';
    queryInput.rows = 2;
    queryInput.placeholder = t(state.lang, 'researchPlaceholder');

    const aiSel = document.createElement('select');
    aiSel.className = 'select';
    for (const s of aiSlots) {
      const opt = document.createElement('option');
      opt.value = s.slotId;
      opt.textContent = s.label;
      aiSel.appendChild(opt);
    }

    const searchSel = document.createElement('select');
    searchSel.className = 'select';
    for (const s of searchSlots) {
      const opt = document.createElement('option');
      opt.value = s.slotId;
      opt.textContent = s.label;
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
        aiAdapter: makeAdapter(aiSlot.providerId, aiSlot.baseOrigin),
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

      state.usageMap = recordProviderUsage(state.usageMap, { providerId: sSlot.providerId, requests: 1 });
      state.usageMap = recordProviderUsage(state.usageMap, { providerId: aiSlot.providerId, requests: 2 });
      await setMeta('usage_stats_v1', state.usageMap);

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
    pBadge.className = 'badge';
    pBadge.textContent = `Step: ${state.researchProgress.step} | Status: ${state.researchProgress.status} | Sources: ${state.researchProgress.sourcesCount ?? 0}`;
    card.appendChild(pBadge);
  }

  main.appendChild(card);

  if (state.researchResult) {
    if (Array.isArray(state.researchResult.sources) && state.researchResult.sources.length > 0) {
      const det = document.createElement('details');
      det.className = 'card no-print';
      const sum = document.createElement('summary');
      sum.textContent = `Sources Inspector (${state.researchResult.sources.length})`;
      det.appendChild(sum);
      for (const s of state.researchResult.sources) {
        const row = document.createElement('div');
        row.className = 'row-wrap';
        const info = document.createElement('span');
        info.className = 'muted-text';
        info.textContent = `[${s.sourceId}] ${s.domain} · ${s.fetchStatus}`;
        const openA = document.createElement('a');
        openA.href = s.url;
        openA.target = '_blank';
        openA.rel = 'noopener noreferrer';
        openA.className = 'btn btn-sm';
        openA.textContent = 'Open';
        row.append(info, openA);
        det.appendChild(row);
      }
      main.appendChild(det);
    }

    renderReportExportButtons(main, state, 'somadhan-research', state.researchResult.reportMarkdown);
    const reportCard = document.createElement('article');
    reportCard.className = 'card printable-report';
    reportCard.innerHTML = renderSafeMarkdown(state.researchResult.reportMarkdown);
    main.appendChild(reportCard);
  }

  shell.appendChild(main);
}

export function renderAuditView({
  shell,
  state,
  psiAdapter,
  obsAdapter,
  createPageFetcher,
  renderSafeMarkdown,
  render,
}) {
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
  form.className = 'card';
  form.style.padding = '0';
  form.style.border = 'none';
  form.style.boxShadow = 'none';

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
    state.auditStatus = 'Running PageSpeed Insights (Mobile + Desktop) & Passive Checks...';
    render();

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
    st.className = 'badge';
    st.textContent = state.auditStatus;
    card.appendChild(st);
  }

  main.appendChild(card);

  if (state.auditResult) {
    const scoreGrid = document.createElement('div');
    scoreGrid.className = 'score-grid no-print';
    const mAvg = state.auditResult.mobileAvg;
    const dAvg = state.auditResult.desktopAvg;
    for (const [label, val] of [['Mobile Avg', mAvg], ['Desktop Avg', dAvg]]) {
      const tile = document.createElement('div');
      tile.className = 'score-tile';
      const num = document.createElement('div');
      num.className = 'score-num';
      num.textContent = val != null ? String(val) : 'N/A';
      const lbl = document.createElement('div');
      lbl.className = 'muted-text';
      lbl.textContent = label;
      tile.append(num, lbl);
      scoreGrid.appendChild(tile);
    }
    main.appendChild(scoreGrid);

    renderReportExportButtons(main, state, 'somadhan-audit', state.auditResult.reportMarkdown);
    const reportCard = document.createElement('article');
    reportCard.className = 'card printable-report';
    reportCard.innerHTML = renderSafeMarkdown(state.auditResult.reportMarkdown);
    main.appendChild(reportCard);
  }

  shell.appendChild(main);
}
