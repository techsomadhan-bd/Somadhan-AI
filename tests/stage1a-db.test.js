import { describe, it, expect, beforeEach } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import {
  DB_SCHEMA_VERSION,
  deleteAllData,
  exportChatsSafe,
  getAttachment,
  getChat,
  getMeta,
  importChatsSafe,
  listChats,
  saveAttachment,
  saveChat,
} from '../src/storage/db.js';

const makeDummyKey = (...parts) => parts.join('');

describe('Stage 1A: IndexedDB Chat Store & Migration (26.7, S17, S28)', () => {
  let idb;

  beforeEach(() => {
    idb = new IDBFactory();
  });

  it('initializes schemaVersion 1 and persists Bangla/English chats', async () => {
    await saveChat(
      {
        id: 'chat-1',
        title: 'বাংলা ও English চ্যাট',
        messages: [{ role: 'user', content: 'হ্যালো Somadhan-AI!' }],
      },
      idb,
    );

    const version = await getMeta('schemaVersion', idb);
    expect(version).toBe(DB_SCHEMA_VERSION);

    const loaded = await getChat('chat-1', idb);
    expect(loaded.title).toBe('বাংলা ও English চ্যাট');
    expect(loaded.schemaVersion).toBe(1);
  });

  it('stores attachments separately as Blobs', async () => {
    const blob = new Blob(['বাংলা টেক্সট কন্টেন্ট'], { type: 'text/plain' });
    await saveAttachment(
      { id: 'att-1', chatId: 'chat-1', name: 'note.txt', blob },
      idb,
    );

    const fetched = await getAttachment('att-1', idb);
    expect(fetched.chatId).toBe('chat-1');
    expect(fetched.size).toBe(blob.size);
    expect(fetched.blob).toBeInstanceOf(Blob);
  });

  it('S17: exports chats safely without keys and blocks imports containing keys', async () => {
    await saveChat({ id: 'chat-2', title: 'Export Test', messages: [] }, idb);
    const exported = await exportChatsSafe(idb);
    expect(exported.schemaVersion).toBe(1);
    expect(JSON.stringify(exported)).not.toContain('apiKey');

    await expect(
      importChatsSafe(
        { schemaVersion: 1, apiKey: makeDummyKey('AI', 'zaLeakTest1234567890'), chats: [] },
        idb,
      ),
    ).rejects.toThrow('UNSAFE_IMPORT');
  });

  it('S28 & T-S28: deleteAllData wipes all chats and metadata', async () => {
    await saveChat({ id: 'chat-3', title: 'To Delete', messages: [] }, idb);
    expect(await listChats(idb)).toHaveLength(1);

    await deleteAllData(idb);
    expect(await listChats(idb)).toHaveLength(0);
  });
});
