import { t } from '../core/i18n.js';
import { CHAT_BACKUP_WARNING_COUNT, deleteChat, saveChat } from '../storage/db.js';

export function filterAndSortChats(chats = [], query = '') {
  const q = String(query || '').trim().toLowerCase();
  const filtered = q
    ? chats.filter((c) => {
        if (String(c.title || '').toLowerCase().includes(q)) return true;
        return Array.isArray(c.messages)
          && c.messages.some((m) => String(m.content || '').toLowerCase().includes(q));
      })
    : chats;

  return [...filtered].sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    return (b.updatedAt || 0) - (a.updatedAt || 0);
  });
}

export function renderHistoryView({
  shell,
  state,
  createNewChatObject,
  refreshChats,
  render,
}) {
  const main = document.createElement('main');
  main.className = 'main-area';

  if (state.chats.length >= CHAT_BACKUP_WARNING_COUNT) {
    const warn = document.createElement('div');
    warn.className = 'status-banner warning';
    warn.textContent = t(state.lang, 'backupReminder25');
    main.appendChild(warn);
  }

  const topRow = document.createElement('div');
  topRow.className = 'row-wrap';

  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.className = 'input';
  searchInput.style.flex = '1';
  searchInput.value = state.historyQuery || '';
  searchInput.placeholder = t(state.lang, 'searchChatsPlaceholder');
  searchInput.oninput = () => {
    state.historyQuery = searchInput.value;
    render();
  };

  const newBtn = document.createElement('button');
  newBtn.type = 'button';
  newBtn.className = 'btn btn-primary';
  newBtn.textContent = `+ ${t(state.lang, 'newChat')}`;
  newBtn.onclick = async () => {
    const fresh = createNewChatObject();
    await saveChat(fresh);
    await refreshChats();
    state.activeChatId = fresh.id;
    state.tab = 'chat';
    render();
  };

  topRow.append(searchInput, newBtn);
  main.appendChild(topRow);

  const visibleChats = filterAndSortChats(state.chats, state.historyQuery);

  for (const chat of visibleChats) {
    const card = document.createElement('div');
    card.className = 'card';

    const row = document.createElement('div');
    row.className = 'row-wrap';

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'btn';
    openBtn.style.flex = '1';
    openBtn.style.justifyContent = 'flex-start';
    openBtn.textContent = `${chat.pinned ? '★ ' : ''}${chat.title || 'Chat'} (${chat.messages?.length || 0})`;
    openBtn.onclick = () => {
      state.activeChatId = chat.id;
      state.tab = 'chat';
      render();
    };

    const pinBtn = document.createElement('button');
    pinBtn.type = 'button';
    pinBtn.className = 'btn btn-sm';
    pinBtn.textContent = chat.pinned ? 'Unpin' : 'Pin';
    pinBtn.onclick = async () => {
      chat.pinned = !chat.pinned;
      await saveChat(chat);
      await refreshChats();
      render();
    };

    const renBtn = document.createElement('button');
    renBtn.type = 'button';
    renBtn.className = 'btn btn-sm';
    renBtn.textContent = 'Rename';
    renBtn.onclick = async () => {
      const next = prompt('Chat title:', chat.title || 'Chat');
      if (next && next.trim()) {
        chat.title = next.trim();
        await saveChat(chat);
        await refreshChats();
        render();
      }
    };

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-sm btn-danger';
    delBtn.textContent = 'Del';
    delBtn.onclick = async () => {
      if (!confirm('Delete this chat?')) return;
      await deleteChat(chat.id);
      if (state.activeChatId === chat.id) state.activeChatId = null;
      await refreshChats();
      render();
    };

    row.append(openBtn, pinBtn, renBtn, delBtn);
    card.appendChild(row);
    main.appendChild(card);
  }

  shell.appendChild(main);
}
