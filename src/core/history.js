const SESSIONS_KEY = 'smd_chat_sessions_v1';

export function getAllSessions() {
  try {
    return JSON.parse(localStorage.getItem(SESSIONS_KEY) || '[]');
  } catch { return []; }
}

export function saveSession(session) {
  if (!session?.messages?.length) return;
  const list = getAllSessions();
  const idx = list.findIndex(s => s.id === session.id);
  const entry = {
    id: session.id,
    title: session.messages[0]?.content?.slice(0, 48) || 'নতুন আলোচনা',
    updatedAt: new Date().toLocaleString(),
    messages: session.messages
  };
  if (idx >= 0) list[idx] = entry;
  else list.unshift(entry);
  localStorage.setItem(SESSIONS_KEY, JSON.stringify(list.slice(0, 50)));
}

export function deleteSession(id) {
  const filtered = getAllSessions().filter(s => s.id !== id);
  localStorage.setItem(SESSIONS_KEY, JSON.stringify(filtered));
}
