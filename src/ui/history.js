import { getAllSessions, deleteSession } from '../core/history.js';

export function renderHistoryView(container, { onOpenSession = () => {} } = {}) {
  container.innerHTML = '';
  const mainArea = document.createElement('div');
  mainArea.className = 'main-area';

  const headerCard = document.createElement('div');
  headerCard.className = 'vault-card';
  headerCard.innerHTML = `
    <h3 style="margin:0;">🕒 সংরক্ষিত চ্যাটের ইতিহাস</h3>
    <input type="search" id="hist-search" class="input" placeholder="ইতিহাস খুঁজুন..." />
  `;
  mainArea.appendChild(headerCard);

  const listBox = document.createElement('div');
  listBox.style.display = 'flex';
  listBox.style.flexDirection = 'column';
  listBox.style.gap = '10px';
  mainArea.appendChild(listBox);

  const renderList = (query = '') => {
    listBox.innerHTML = '';
    const sessions = getAllSessions().filter(s => s.title.toLowerCase().includes(query.toLowerCase()));
    if (!sessions.length) {
      listBox.innerHTML = `<p class="muted-text" style="text-align:center;">কোনো সংরক্ষিত চ্যাট পাওয়া যায়নি।</p>`;
      return;
    }
    sessions.forEach(s => {
      const item = document.createElement('div');
      item.className = 'card';
      item.innerHTML = `
        <div class="card-header">
          <strong>💬 ${s.title}</strong>
          <span class="badge">${s.messages.length} মেসেজ</span>
        </div>
        <span class="muted-text">${s.updatedAt}</span>
        <div class="row-wrap">
          <button class="btn btn-sm btn-primary" data-open="${s.id}">চ্যাট খুলুন</button>
          <button class="btn btn-sm btn-danger" data-del="${s.id}">মুছুন</button>
        </div>
      `;
      item.querySelector('[data-open]').onclick = () => onOpenSession(s);
      item.querySelector('[data-del]').onclick = () => { deleteSession(s.id); renderList(query); };
      listBox.appendChild(item);
    });
  };

  headerCard.querySelector('#hist-search').oninput = e => renderList(e.target.value);
  renderList();
  container.appendChild(mainArea);
}
