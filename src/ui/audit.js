import { runWebsiteAudit } from '../core/audit.js';
import { scrollToBottom } from './chat.js';

export function renderAuditView(container) {
  container.innerHTML = '';
  const mainArea = document.createElement('div');
  mainArea.className = 'main-area';

  const card = document.createElement('div');
  card.className = 'vault-card';
  card.innerHTML = `
    <div class="card-header">
      <h3 style="margin:0;">🛡️ ওয়েবসাইট অডিট ও SEO চেকার</h3>
      <span class="badge ok">Web Auditor</span>
    </div>
    <input type="url" id="audit-url" class="input" placeholder="https://example.com" />
    <select id="audit-focus" class="select">
      <option value="full">🔍 সম্পূর্ণ অডিট (SEO + Security + Speed)</option>
      <option value="security">🛡️ শুধু সিকিউরিটি ও হেডার চেক</option>
      <option value="seo">📈 শুধু SEO ও কন্টেন্ট চেক</option>
    </select>
    <div class="composer-row">
      <button class="btn btn-primary" id="btn-run-audit" style="flex:1;">🚀 অডিট শুরু করুন</button>
      <button class="btn btn-danger" id="btn-stop-audit" style="display:none;">⏹ থামান</button>
    </div>
    <div id="audit-err" class="error-text"></div>
  `;
  mainArea.appendChild(card);

  const scoreBox = document.createElement('div');
  scoreBox.className = 'score-grid';
  scoreBox.style.display = 'none';
  mainArea.appendChild(scoreBox);

  const reportCard = document.createElement('div');
  reportCard.className = 'vault-card printable-report';
  reportCard.style.display = 'none';
  mainArea.appendChild(reportCard);

  container.appendChild(mainArea);

  let ac = null;
  const startBtn = card.querySelector('#btn-run-audit');
  const stopBtn = card.querySelector('#btn-stop-audit');
  const errEl = card.querySelector('#audit-err');

  startBtn.onclick = async () => {
    const url = card.querySelector('#audit-url').value.trim();
    const focus = card.querySelector('#audit-focus').value;
    errEl.textContent = '';
    ac = new AbortController();
    startBtn.style.display = 'none';
    stopBtn.style.display = 'inline-flex';
    scoreBox.style.display = 'none';
    reportCard.style.display = 'block';
    reportCard.innerHTML = `<div class="message-meta"><span>🤖 অডিট চলছে...</span></div><div class="typing-wave"><span></span><span></span><span></span></div><div id="audit-body" class="message-body"></div>`;

    let text = '';
    try {
      await runWebsiteAudit({
        url, focus, signal: ac.signal,
        onModelSelected: m => (reportCard.querySelector('.message-meta span').textContent = `🤖 ${m}`),
        onChunk: c => {
          text += c;
          reportCard.querySelector('.typing-wave')?.remove();
          const m = text.match(/SCORES:\s*SEO=(\d+)\s*\|\s*SECURITY=(\d+)\s*\|\s*SPEED=(\d+)\s*\|\s*UX=(\d+)/i);
          if (m) {
            scoreBox.style.display = 'grid';
            scoreBox.innerHTML = `
              <div class="score-tile"><div class="score-num">${m[1]}</div><div class="muted-text">SEO</div></div>
              <div class="score-tile"><div class="score-num">${m[2]}</div><div class="muted-text">Security</div></div>
              <div class="score-tile"><div class="score-num">${m[3]}</div><div class="muted-text">Speed</div></div>
              <div class="score-tile"><div class="score-num">${m[4]}</div><div class="muted-text">UX</div></div>
            `;
          }
          reportCard.querySelector('#audit-body').innerHTML = text.replace(/\n/g, '<br/>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
          scrollToBottom(mainArea, false);
        }
      });
      const printBtn = document.createElement('button');
      printBtn.className = 'btn btn-sm btn-primary no-print';
      printBtn.textContent = '🖨️ অডিট রিপোর্ট PDF/Print';
      printBtn.onclick = () => window.print();
      reportCard.appendChild(printBtn);
    } catch (e) {
      if (!ac.signal.aborted) { errEl.textContent = e.message; reportCard.style.display = 'none'; }
    } finally {
      startBtn.style.display = 'inline-flex';
      stopBtn.style.display = 'none';
      ac = null;
    }
  };

  stopBtn.onclick = () => ac?.abort();
}
