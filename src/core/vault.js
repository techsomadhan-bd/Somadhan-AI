// AES-GCM + PBKDF2 (Web Crypto API) Secure Local Vault
const STORAGE_KEY = 'smd_encrypted_vault';
const PBKDF2_ITERATIONS = 310000;

export class VaultManager {
  constructor() {
    this.decryptedKeys = null;
    this.isUnlocked = false;
  }

  hasVault() {
    return localStorage.getItem(STORAGE_KEY) !== null;
  }

  async createVault(passphrase, initialKeys = {}) {
    if (!passphrase || passphrase.length < 6) {
      throw new Error('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে');
    }
    this.decryptedKeys = {
      geminiKeys: initialKeys.geminiKeys || [''],
      groqKey: initialKeys.groqKey || '',
      openRouterKey: initialKeys.openRouterKey || '',
      searchKey: initialKeys.searchKey || ''
    };
    this.isUnlocked = true;
    await this.persistVault(passphrase);
    return true;
  }

  async unlock(passphrase) {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) throw new Error('কোনো ভল্ট পাওয়া যায়নি');

    const vaultData = JSON.parse(raw);
    const salt = Uint8Array.from(atob(vaultData.salt), c => c.charCodeAt(0));
    const iv = Uint8Array.from(atob(vaultData.iv), c => c.charCodeAt(0));
    const ciphertext = Uint8Array.from(atob(vaultData.ciphertext), c => c.charCodeAt(0));

    const key = await this.deriveKey(passphrase, salt);

    try {
      const decrypted = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv },
        key,
        ciphertext
      );
      const decStr = new TextDecoder().decode(decrypted);
      this.decryptedKeys = JSON.parse(decStr);
      this.isUnlocked = true;
      this.activePassphrase = passphrase;
      return true;
    } catch {
      throw new Error('ভুল পাসওয়ার্ড! আবার চেষ্টা করুন।');
    }
  }

  async persistVault(passphrase = this.activePassphrase) {
    if (!this.decryptedKeys || !passphrase) return false;

    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await this.deriveKey(passphrase, salt);

    const dataBytes = new TextEncoder().encode(JSON.stringify(this.decryptedKeys));
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      dataBytes
    );

    const payload = {
      salt: btoa(String.fromCharCode(...salt)),
      iv: btoa(String.fromCharCode(...iv)),
      ciphertext: btoa(String.fromCharCode(...new Uint8Array(ciphertext))),
      updatedAt: new Date().toISOString()
    };

    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    return true;
  }

  async deriveKey(passphrase, salt) {
    const enc = new TextEncoder();
    const passKey = await crypto.subtle.importKey(
      'raw',
      enc.encode(passphrase),
      'PBKDF2',
      false,
      ['deriveKey']
    );

    return crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt,
        iterations: PBKDF2_ITERATIONS,
        hash: 'SHA-256'
      },
      passKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  lock() {
    this.decryptedKeys = null;
    this.isUnlocked = false;
    this.activePassphrase = null;
  }

  getKeys() {
    return this.isUnlocked ? this.decryptedKeys : null;
  }

  async updateKeys(newKeys) {
    if (!this.isUnlocked) throw new Error('আগে ভল্ট আনলক করুন');
    this.decryptedKeys = { ...this.decryptedKeys, ...newKeys };
    await this.persistVault();
  }
}

export const vault = new VaultManager();
