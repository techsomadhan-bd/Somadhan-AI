import { createIcon } from './icons.js';
import { executeResearch } from '../core/research.js';
import { scrollToBottom } from './chat.js';

export function renderResearchView(container, options = {}) {
  const { lang = 'bn' } = options;
  container.innerHTML = '';

  const mainArea = document.createElement('div');
  mainArea.className = 'main-area';
  mainArea.id = 'research-main-area';

  // ইনপুট কার্ড
  const inputCard = document.createElement('div');
  inputCard.className = 'vault-card';

  inputCard.innerHTML = `
    <div class="card-header">
      <h3 style="margin: 0; font-size: 1.15rem;">🔬 ডিপ রিসার্চ ও ফ্যাক্ট-চেকার</h3>
      <span class="badge ok">AI রিসার্চার</span>
    </div>
    <p class="muted-text" style="margin: 0;">যেকোনো টপিক, দাবি বা প্রশ্ন লিখুন। AI স্বয়ংক্রিয়ভাবে নিরপেক্ষ স্ট্রাকচার্ড রিপোর্ট তৈরি করবে।</p>
    
    <textarea id="research-query" class="textarea" rows="3" placeholder="যেমন: কোয়ান্টাম কম্পিউটিং কীভাবে সাইবার নিরাপত্তাকে প্রভাবিত করবে? অথবা কোনো খবর যা যাচাই করতে চান..."></textarea>
    
    <div>
      <label style="font-size: 0.82rem; font-weight: 700; display: block; margin-bottom: 6px;">রিসার্চ মোড নির্বাচন করুন:</label>
      <div class="tab-pills" id="research-modes">
        <button class="btn btn-sm btn-pill active" data-mode="overview">⚡ দ্রুত সারাংশ</button>
        <button class="btn btn-sm btn-pill" data-mode="deep">📚 গভীর অনুসন্ধান</button>
        <button class="btn btn-sm btn-pill" data-mode="factcheck">⚖️ সত্যতা যাচাই</button>
      </div>
    </div>

    <div class="composer-row" style="margin-top: 6px;">
      <button class="btn btn-primary" id="btn-start-research" style="flex: 1;">
        <span>🔍 অনুসন্ধান শুরু করুন</span>
      </button>
      <button class="btn btn-danger" id="btn-stop-research" style="display: none;">
        <span>⏹ থামান</span>
      </button>
    </div>
    <div id="research-error" class="error-text"></div>
  `;
  mainArea.appendChild(inputCard);

  // লাইভ প্রোগ্রেস বার (লুকানো থাকবে)
  const progressTrack = document.createElement('div');
  progressTrack.className = 'progress-track';
  progressTrack.style.display = 'none';
  progressTrack.innerHTML = `<div class="progress-fill" style="width: 100%;"></div>`;
  mainArea.appendChild(progressTrack);

  // রিপোর্ট ভিউ কন্টেইনার
  const reportContainer = document.createElement('div');
  reportContainer.id = 'research-report-container';
  reportContainer.style.display = 'none';
  reportContainer.className = 'vault-card printable-report';
  mainArea.appendChild(reportContainer);

  container.appendChild(mainArea);

  // মোড সিলেকশন লজিক
  let selectedMode = 'overview';
  const modeButtons = inputCard.querySelectorAll('#research-modes button');
  modeButtons.forEach(btn => {
    btn.onclick = () => {
      modeButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      selectedMode = btn.getAttribute('data-mode');
    };
  });

  let abortController = null;
  const startBtn = inputCard.querySelector('#btn-start-research');
  const stopBtn = inputCard.querySelector('#btn-stop-research');
  const errorEl = inputCard.querySelector('#research-error');
  const queryInput = inputCard.querySelector('#research-query');

  startBtn.onclick = async () => {
    const query = queryInput.value.trim();
    if (!query) {
      errorEl.textContent = 'অনুগ্রহ করে অনুসন্ধানের জন্য কোনো বিষয় লিখুন।';
      return;
    }
    errorEl.textContent = '';
    abortController = new AbortController();

    startBtn.style.display = 'none';
    stopBtn.style.display = 'inline-flex';
    progressTrack.style.display = 'block';
    reportContainer.style.display = 'block';
    reportContainer.innerHTML = `
      <div class="message-meta">
        <span>🤖 এনালাইসিস চলছে...</span>
      </div>
      <div class="typing-wave"><span></span><span></span><span></span></div>
      <div id="live-report-body" class="message-body" style="margin-top: 10px;"></div>
    `;

    let accumulated = '';
    try {
      await executeResearch({
        topic: query,
        mode: selectedMode,
        signal: abortController.signal,
        onModelSelected: (m) => {
          reportContainer.querySelector('.message-meta span').textContent = `🤖 ${m} দ্বারা তৈরি হচ্ছে...`;
        },
        onChunk: (chunk) => {
          accumulated += chunk;
          const wave = reportContainer.querySelector('.typing-wave');
          if (wave) wave.remove();
          const body = reportContainer.querySelector('#live-report-body');
          if (body) {
            body.innerHTML = formatMarkdown(accumulated);
            scrollToBottom(mainArea, false);
          }
        }
      });

      renderReportActions(reportContainer, accumulated);
    } catch (err) {
      if (!abortController.signal.aborted) {
        errorEl.textContent = `ত্রুটি: ${err.message}`;
        reportContainer.style.display = 'none';
      }
    } finally {
      startBtn.style.display = 'inline-flex';
      stopBtn.style.display = 'none';
      progressTrack.style.display = 'none';
      abortController = null;
    }
  };

  stopBtn.onclick = () => {
    if (abortController) {
      abortController.abort();
      errorEl.textContent = 'অনুসন্ধান বাতিল করা হয়েছে।';
      startBtn.style.display = 'inline-flex';
      stopBtn.style.display = 'none';
      progressTrack.style.display = 'none';
    }
  };
}

function renderReportActions(container, text) {
  const actionsBar = document.createElement('div');
  actionsBar.className = 'message-actions no-print';
  actionsBar.style.marginTop = '14px';

  const copyBtn = document.createElement('button');
  copyBtn.className = 'btn btn-sm';
  copyBtn.textContent = '📋 রিপোর্ট কপি';
  copyBtn.onclick = async () => {
    await navigator.clipboard.writeText(text);
    copyBtn.textContent = '✅ কপি সম্পন্ন';
    setTimeout(() => (copyBtn.textContent = '📋 রিপোর্ট কপি'), 2000);
  };
  actionsBar.appendChild(copyBtn);

  const printBtn = document.createElement('button');
  printBtn.className = 'btn btn-sm btn-primary';
  printBtn.textContent = '🖨️ প্রিন্ট / PDF সংরক্ষণ';
  printBtn.onclick = () => window.print();
  actionsBar.appendChild(printBtn);

  container.appendChild(actionsBar);
}

function formatMarkdown(raw) {
  if (!raw) return '';
  let safe = escapeHtml(raw);

  safe = safe.replace(/^### (.*$)/gim, '<h4 style="margin: 8px 0 4px;">$1</h4>');
  safe = safe.replace(/^## (.*$)/gim, '<h3 style="margin: 12px 0 6px; color: var(--accent-primary);">$1</h3>');
  safe = safe.replace(/^# (.*$)/gim, '<h2 style="margin: 16px 0 8px; font-weight: 800;">$1</h2>');
  safe = safe.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  safe = safe.replace(/`([^`]+)`/g, '<code>$1</code>');
  safe = safe.replace(/\n/g, '<br/>');

  return safe;
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
