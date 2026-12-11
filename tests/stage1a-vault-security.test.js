import { describe, it, expect, beforeEach } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { KeyVault, PBKDF2_ITERATIONS, VAULT_META_KEY } from '../src/storage/vault.js';
import { getMeta } from '../src/storage/db.js';
import { assertKeyHostBinding, validateSettingsImport } from '../src/core/keyHostPolicy.js';
import { redactSecrets } from '../src/core/redact.js';

const makeDummyKey = (...parts) => parts.join('');

describe('Stage 1A: WebCrypto Vault & Security Policies (S2, S11, S16, S31, S33)', () => {
  let idb;

  beforeEach(() => {
    idb = new IDBFactory();
  });

  it('S31: encrypts vault using PBKDF2-SHA256 >= 310k iterations and random 128-bit salt', async () => {
    const vault = new KeyVault({ idbFactory: idb });
    await vault.createVault('BanglaPass#2026');

    const stored = await getMeta(VAULT_META_KEY, idb);
    expect(stored.kdf).toBe('PBKDF2-SHA256');
    expect(stored.iterations).toBeGreaterThanOrEqual(310000);
    expect(PBKDF2_ITERATIONS).toBeGreaterThanOrEqual(310000);
    expect(Buffer.from(stored.salt, 'base64').length).toBe(16);
    expect(Buffer.from(stored.iv, 'base64').length).toBe(12);
  });

  it('S2 & S12: rejects wrong passphrase and locks cleanly', async () => {
    const vault = new KeyVault({ idbFactory: idb });
    await vault.createVault('SecretPass123');
    await vault.setKeySlot({
      slotId: 'gemini_slot_1',
      providerId: 'gemini',
      apiKey: makeDummyKey('AI', 'zaDummyTestKeyValue12345'),
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    });

    vault.lock();
    expect(vault.isUnlocked()).toBe(false);
    expect(() => vault.listKeySlots()).toThrow('VAULT_LOCKED');

    await expect(vault.unlock('WrongPass')).rejects.toThrow('INVALID_PASSPHRASE');
    await vault.unlock('SecretPass123');
    expect(vault.isUnlocked()).toBe(true);
    expect(vault.listKeySlots()).toHaveLength(1);
  });

  it('S11 & T-S11: binds key to provider host and blocks mismatched or insecure hosts', async () => {
    const vault = new KeyVault({ idbFactory: idb });
    await vault.createVault('SecretPass123');
    await vault.setKeySlot({
      slotId: 'gemini_slot_1',
      providerId: 'gemini',
      apiKey: makeDummyKey('AI', 'zaDummyTestKeyValue12345'),
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    });

    const allowed = vault.getKeyForRequest(
      'gemini_slot_1',
      'https://generativelanguage.googleapis.com/v1beta/models',
    );
    expect(allowed.allowedHost).toBe('generativelanguage.googleapis.com');

    expect(() =>
      vault.getKeyForRequest('gemini_slot_1', 'https://attacker.example.com/v1beta/models'),
    ).toThrow('KEY_HOST_MISMATCH');

    expect(() =>
      assertKeyHostBinding(
        { allowedHost: 'api.groq.com' },
        'http://api.groq.com/openai/v1/chat/completions',
      ),
    ).toThrow('KEY_HOST_MISMATCH');
  });

  it('S11: allows HTTP only for localhost/Ollama with explicit custom confirmation', async () => {
    const vault = new KeyVault({ idbFactory: idb });
    await vault.createVault('SecretPass123');

    await expect(
      vault.setKeySlot({
        slotId: 'ollama_local',
        providerId: 'ollama',
        apiKey: 'ollama-local-token',
        baseUrl: 'http://localhost:11434/v1',
        confirmedCustomHost: false,
      }),
    ).rejects.toThrow('CUSTOM_HOST_CONFIRMATION_REQUIRED');

    await vault.setKeySlot({
      slotId: 'ollama_local',
      providerId: 'ollama',
      apiKey: 'ollama-local-token',
      baseUrl: 'http://localhost:11434/v1',
      confirmedCustomHost: true,
    });

    const res = vault.getKeyForRequest('ollama_local', 'http://localhost:11434/v1/chat/completions');
    expect(res.allowedHost).toBe('localhost');
  });

  it('S33: isolates multiple Gemini project key slots independently', async () => {
    const vault = new KeyVault({ idbFactory: idb });
    await vault.createVault('SecretPass123');

    await vault.setKeySlot({
      slotId: 'gemini_slot_1',
      providerId: 'gemini',
      label: 'Project A',
      apiKey: makeDummyKey('AI', 'zaProjectAlphaDummy1111'),
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    });
    await vault.setKeySlot({
      slotId: 'gemini_slot_2',
      providerId: 'gemini',
      label: 'Project B',
      apiKey: makeDummyKey('AI', 'zaProjectBetaDummy2222'),
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    });

    const slots = vault.listKeySlots();
    expect(slots).toHaveLength(2);
    expect(slots.map((s) => s.slotId)).toEqual(['gemini_slot_1', 'gemini_slot_2']);
  });

  it('S16 & T-S16: redacts provider keys and Authorization headers from error/log text', () => {
    const dummyGemini = makeDummyKey('AI', 'zaFakeKey9876543210');
    const dummyGroq = makeDummyKey('gs', 'k_FakeGroqSecret999999');
    const raw = `Error 401 with key ${dummyGemini} and Bearer ${dummyGroq}`;
    const clean = redactSecrets(raw);
    expect(clean).not.toContain(dummyGemini);
    expect(clean).not.toContain(dummyGroq);
    expect(clean).toContain('[REDACTED]');
  });

  it('S17 & T-S11: flags changed baseUrl in imported settings for confirmation', () => {
    const result = validateSettingsImport(
      { customProviders: [{ id: 'custom1', baseUrl: 'https://new-proxy.example.com' }] },
      { baseUrl: 'https://old.example.com' },
    );
    expect(result.requiresHostConfirmation).toBe(true);
    expect(result.pendingConfirmations).toHaveLength(1);
  });
});
