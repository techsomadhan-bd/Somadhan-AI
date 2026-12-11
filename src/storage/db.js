export const DB_NAME = 'somadhan_ai_db';
export const DB_SCHEMA_VERSION = 1;
export const CHAT_BACKUP_WARNING_COUNT = 25;

function resolveIdb(idbFactory) {
  const idb = idbFactory || globalThis.indexedDB;
  if (!idb) {
    throw new Error('INDEXEDDB_UNAVAILABLE: IndexedDB is not supported in this environment.');
  }
  return idb;
}

function wrapDbError(err) {
  if (err && (err.name === 'QuotaExceededError' || err.code === 22)) {
    const wrapped = new Error('STORAGE_FULL: Device storage is full. Please export and clear old chats.');
    wrapped.code = 'STORAGE_FULL';
    return wrapped;
  }
  return err;
}

export function migrateDb(db, oldVersion) {
  if (oldVersion < 1) {
    if (!db.objectStoreNames.contains('meta')) {
      db.createObjectStore('meta', { keyPath: 'key' });
    }
    if (!db.objectStoreNames.contains('chats')) {
      const chatStore = db.createObjectStore('chats', { keyPath: 'id' });
      chatStore.createIndex('updatedAt', 'updatedAt', { unique: false });
    }
    if (!db.objectStoreNames.contains('attachments')) {
      const attStore = db.createObjectStore('attachments', { keyPath: 'id' });
      attStore.createIndex('chatId', 'chatId', { unique: false });
    }
  }
}

export function openDatabase(idbFactory) {
  const idb = resolveIdb(idbFactory);
  return new Promise((resolve, reject) => {
    const request = idb.open(DB_NAME, DB_SCHEMA_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      migrateDb(db, event.oldVersion);
    };

    request.onsuccess = async () => {
      const db = request.result;
      try {
        await setMeta('schemaVersion', DB_SCHEMA_VERSION, idbFactory, db);
      } catch {
        // Non-fatal if meta write races on readonly upgrade
      }
      resolve(db);
    };

    request.onerror = () => reject(wrapDbError(request.error));
  });
}

function runTx(storeName, mode, fn, idbFactory, existingDb = null) {
  const runWithDb = (db, shouldClose) =>
    new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      let result;

      tx.oncomplete = () => {
        if (shouldClose) db.close();
        resolve(result);
      };
      tx.onerror = () => {
        if (shouldClose) db.close();
        reject(wrapDbError(tx.error));
      };
      tx.onabort = () => {
        if (shouldClose) db.close();
        reject(wrapDbError(tx.error || new Error('TX_ABORTED')));
      };

      const req = fn(store);
      if (req && typeof req === 'object' && 'onsuccess' in req) {
        req.onsuccess = () => {
          result = req.result;
        };
      }
    });

  if (existingDb) {
    return runWithDb(existingDb, false);
  }
  return openDatabase(idbFactory).then((db) => runWithDb(db, true));
}

export async function setMeta(key, value, idbFactory, existingDb = null) {
  return runTx('meta', 'readwrite', (store) => store.put({ key, value, updatedAt: Date.now() }), idbFactory, existingDb);
}

export async function getMeta(key, idbFactory) {
  const row = await runTx('meta', 'readonly', (store) => store.get(key), idbFactory);
  return row ? row.value : null;
}

export async function saveChat(chat, idbFactory) {
  if (!chat || !chat.id) {
    throw new Error('INVALID_CHAT: Chat object must include an id.');
  }
  const now = Date.now();
  const normalized = {
    schemaVersion: DB_SCHEMA_VERSION,
    id: String(chat.id),
    title: String(chat.title || 'New Chat'),
    privacyLevel: chat.privacyLevel === 'private' ? 'private' : 'normal',
    createdAt: Number(chat.createdAt || now),
    updatedAt: Number(chat.updatedAt || now),
    messages: Array.isArray(chat.messages) ? chat.messages : [],
  };
  await runTx('chats', 'readwrite', (store) => store.put(normalized), idbFactory);
  return normalized;
}

export async function getChat(chatId, idbFactory) {
  return (await runTx('chats', 'readonly', (store) => store.get(String(chatId)), idbFactory)) || null;
}

export async function listChats(idbFactory) {
  const rows = await runTx('chats', 'readonly', (store) => store.getAll(), idbFactory);
  return (rows || []).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export async function deleteChat(chatId, idbFactory) {
  await runTx('chats', 'readwrite', (store) => store.delete(String(chatId)), idbFactory);
}

export async function saveAttachment(attachment, idbFactory) {
  if (!attachment || !attachment.id || !attachment.chatId || !(attachment.blob instanceof Blob)) {
    throw new Error('INVALID_ATTACHMENT: Requires id, chatId, and Blob.');
  }
  const record = {
    id: String(attachment.id),
    chatId: String(attachment.chatId),
    name: String(attachment.name || 'file'),
    mimeType: String(attachment.mimeType || attachment.blob.type || 'application/octet-stream'),
    size: Number(attachment.blob.size || 0),
    blob: attachment.blob,
    createdAt: Number(attachment.createdAt || Date.now()),
  };
  await runTx('attachments', 'readwrite', (store) => store.put(record), idbFactory);
  return record;
}

export async function getAttachment(attachmentId, idbFactory) {
  return (await runTx('attachments', 'readonly', (store) => store.get(String(attachmentId)), idbFactory)) || null;
}

export async function exportChatsSafe(idbFactory) {
  const chats = await listChats(idbFactory);
  return {
    app: 'Somadhan-AI',
    schemaVersion: DB_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    chats: chats.map((c) => ({
      schemaVersion: DB_SCHEMA_VERSION,
      id: c.id,
      title: c.title,
      privacyLevel: c.privacyLevel,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
      messages: c.messages,
    })),
  };
}

export async function importChatsSafe(payload, idbFactory) {
  if (!payload || typeof payload !== 'object' || payload.schemaVersion !== DB_SCHEMA_VERSION) {
    throw new Error('UNSUPPORTED_SCHEMA: Export schemaVersion is invalid or unsupported.');
  }
  if ('vault' in payload || 'apiKey' in payload || 'keys' in payload || 'baseUrl' in payload) {
    throw new Error('UNSAFE_IMPORT: Chat import cannot contain keys or base URLs.');
  }
  if (!Array.isArray(payload.chats)) {
    throw new Error('INVALID_IMPORT: chats must be an array.');
  }

  let imported = 0;
  for (const chat of payload.chats) {
    if (!chat || !chat.id || 'apiKey' in chat || 'baseUrl' in chat) {
      throw new Error('UNSAFE_IMPORT: Invalid or unsafe chat entry.');
    }
    await saveChat(chat, idbFactory);
    imported += 1;
  }
  return { imported };
}

export async function requestPersistentStorage() {
  try {
    if (globalThis.navigator?.storage?.persist) {
      return await globalThis.navigator.storage.persist();
    }
  } catch {
    // Ignore unsupported environments
  }
  return false;
}

export async function deleteAllData(idbFactory) {
  const idb = resolveIdb(idbFactory);
  await new Promise((resolve, reject) => {
    const req = idb.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve(false);
  });

  try {
    globalThis.localStorage?.clear?.();
  } catch {
    // Ignore if unavailable
  }

  try {
    if (globalThis.caches?.keys) {
      const keys = await globalThis.caches.keys();
      await Promise.all(keys.map((k) => globalThis.caches.delete(k)));
    }
  } catch {
    // Ignore if unavailable
  }
}
