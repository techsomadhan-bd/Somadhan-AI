import { assertKeyHostBinding, validateProviderBaseUrl } from '../core/keyHostPolicy.js';
import { maskApiKey } from '../core/redact.js';
import { getMeta, setMeta } from './db.js';

export const VAULT_META_KEY = 'vault_v1';
export const PBKDF2_ITERATIONS = 310000;
export const SALT_BYTES = 16; // 128-bit random salt (S31)
export const IV_BYTES = 12;   // 96-bit random AES-GCM IV

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function getSubtleCrypto(cryptoProvider) {
  const c = cryptoProvider || globalThis.crypto;
  if (!c || !c.subtle || !c.getRandomValues) {
    throw new Error('WEBCRYPTO_UNAVAILABLE: WebCrypto API is required.');
  }
  return c;
}

function bytesToBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function zeroFill(buf) {
  if (buf && typeof buf.fill === 'function') {
    buf.fill(0);
  }
}

async function deriveAesKey(passphrase, salt, iterations, cryptoProvider) {
  if (typeof passphrase !== 'string' || passphrase.length < 6) {
    throw new Error('WEAK_PASSPHRASE: Passphrase must be at least 6 characters.');
  }
  if (!Number.isInteger(iterations) || iterations < PBKDF2_ITERATIONS) {
    throw new Error(`INSECURE_KDF: PBKDF2 iterations must be at least ${PBKDF2_ITERATIONS}.`);
  }

  const c = getSubtleCrypto(cryptoProvider);
  const passBytes = encoder.encode(passphrase);
  try {
    const baseKey = await c.subtle.importKey(
      'raw',
      passBytes,
      'PBKDF2',
      false,
      ['deriveKey'],
    );
    return await c.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt,
        iterations,
        hash: 'SHA-256',
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );
  } finally {
    zeroFill(passBytes);
  }
}

export class KeyVault {
  constructor({ idbFactory = null, cryptoProvider = null, idleTimeoutMs = 15 * 60 * 1000 } = {}) {
    this.idbFactory = idbFactory;
    this.cryptoProvider = cryptoProvider;
    this.idleTimeoutMs = idleTimeoutMs;
    this._aesKey = null;
    this._salt = null;
    this._iterations = PBKDF2_ITERATIONS;
    this._slots = new Map();
    this._idleTimer = null;
  }

  _resetIdleTimer() {
    if (this._idleTimer) {
      clearTimeout(this._idleTimer);
      this._idleTimer = null;
    }
    if (this.isUnlocked() && this.idleTimeoutMs > 0) {
      this._idleTimer = setTimeout(() => {
        this.lock();
      }, this.idleTimeoutMs);
    }
  }

  isUnlocked() {
    return this._aesKey !== null;
  }

  lock() {
    if (this._idleTimer) {
      clearTimeout(this._idleTimer);
      this._idleTimer = null;
    }
    this._aesKey = null;
    this._salt = null;
    this._slots.clear();
  }

  async hasVault() {
    const record = await getMeta(VAULT_META_KEY, this.idbFactory);
    return Boolean(record && record.ciphertext && record.salt && record.iv);
  }

  async createVault(passphrase) {
    const c = getSubtleCrypto(this.cryptoProvider);
    const salt = c.getRandomValues(new Uint8Array(SALT_BYTES));
    const aesKey = await deriveAesKey(passphrase, salt, PBKDF2_ITERATIONS, c);

    this._aesKey = aesKey;
    this._salt = salt;
    this._iterations = PBKDF2_ITERATIONS;
    this._slots = new Map();
    await this._persist();
    this._resetIdleTimer();
  }

  async unlock(passphrase) {
    const record = await getMeta(VAULT_META_KEY, this.idbFactory);
    if (!record) {
      throw new Error('VAULT_NOT_FOUND: No encrypted vault exists yet.');
    }

    const c = getSubtleCrypto(this.cryptoProvider);
    const salt = base64ToBytes(record.salt);
    const iv = base64ToBytes(record.iv);
    const ciphertext = base64ToBytes(record.ciphertext);
    const iterations = Number(record.iterations || 0);

    const aesKey = await deriveAesKey(passphrase, salt, iterations, c);
    let plainBytes;
    try {
      const plainBuffer = await c.subtle.decrypt(
        { name: 'AES-GCM', iv },
        aesKey,
        ciphertext,
      );
      plainBytes = new Uint8Array(plainBuffer);
      const parsed = JSON.parse(decoder.decode(plainBytes));
      this._slots = new Map(Object.entries(parsed.slots || {}));
      this._aesKey = aesKey;
      this._salt = salt;
      this._iterations = iterations;
      this._resetIdleTimer();
    } catch {
      throw new Error('INVALID_PASSPHRASE: Could not decrypt vault.');
    } finally {
      zeroFill(plainBytes);
    }
  }

  async _persist() {
    if (!this._aesKey || !this._salt) {
      throw new Error('VAULT_LOCKED: Unlock vault before saving.');
    }
    const c = getSubtleCrypto(this.cryptoProvider);
    const iv = c.getRandomValues(new Uint8Array(IV_BYTES));
    const payloadObj = {
      schemaVersion: 1,
      slots: Object.fromEntries(this._slots.entries()),
    };
    const plainBytes = encoder.encode(JSON.stringify(payloadObj));
    try {
      const cipherBuf = await c.subtle.encrypt(
        { name: 'AES-GCM', iv },
        this._aesKey,
        plainBytes,
      );
      await setMeta(
        VAULT_META_KEY,
        {
          schemaVersion: 1,
          kdf: 'PBKDF2-SHA256',
          iterations: this._iterations,
          salt: bytesToBase64(this._salt),
          iv: bytesToBase64(iv),
          ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
        },
        this.idbFactory,
      );
    } finally {
      zeroFill(plainBytes);
    }
  }

  async setKeySlot({ slotId, providerId, label = '', apiKey, baseUrl, confirmedCustomHost = false }) {
    if (!this.isUnlocked()) {
      throw new Error('VAULT_LOCKED: Unlock vault first.');
    }
    if (!slotId || typeof slotId !== 'string') {
      throw new Error('INVALID_SLOT_ID: slotId is required.');
    }
    if (!apiKey || typeof apiKey !== 'string' || apiKey.trim().length < 6) {
      throw new Error('INVALID_API_KEY: API key is too short.');
    }

    const { allowedHost, normalizedOrigin } = validateProviderBaseUrl(baseUrl, {
      providerId,
      confirmedCustomHost,
    });

    this._slots.set(slotId, {
      slotId,
      providerId: String(providerId),
      label: String(label || providerId),
      allowedHost,
      baseOrigin: normalizedOrigin,
      apiKey: apiKey.trim(),
      updatedAt: Date.now(),
    });

    await this._persist();
    this._resetIdleTimer();
  }

  async removeKeySlot(slotId) {
    if (!this.isUnlocked()) {
      throw new Error('VAULT_LOCKED: Unlock vault first.');
    }
    this._slots.delete(slotId);
    await this._persist();
    this._resetIdleTimer();
  }

  listKeySlots() {
    if (!this.isUnlocked()) {
      throw new Error('VAULT_LOCKED: Unlock vault first.');
    }
    this._resetIdleTimer();
    return Array.from(this._slots.values()).map((entry) => ({
      slotId: entry.slotId,
      providerId: entry.providerId,
      label: entry.label,
      allowedHost: entry.allowedHost,
      baseOrigin: entry.baseOrigin,
      maskedKey: maskApiKey(entry.apiKey),
      updatedAt: entry.updatedAt,
    }));
  }

  getKeyForRequest(slotId, targetUrl) {
    if (!this.isUnlocked()) {
      throw new Error('VAULT_LOCKED: Unlock vault first.');
    }
    const entry = this._slots.get(slotId);
    if (!entry) {
      throw new Error(`SLOT_NOT_FOUND: No key stored in slot "${slotId}".`);
    }

    assertKeyHostBinding(entry, targetUrl);
    this._resetIdleTimer();

    return {
      slotId: entry.slotId,
      providerId: entry.providerId,
      allowedHost: entry.allowedHost,
      apiKey: entry.apiKey,
    };
  }
}
