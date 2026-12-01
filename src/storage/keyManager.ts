import { generateNonExtractableAesKey } from './crypto';

export const SECURE_DB_NAME = 'car360_secure_db';
export const SECURE_DB_VERSION = 1;
export const KEY_STORE_NAME = 'keystore';
export const STATE_STORE_NAME = 'state_records';
export const VAULT_STORE_NAME = 'vault_blobs';

const MASTER_KEY_ID = 'car360_master_aes256_v1';

export interface KeyProvider {
  getOrCreateMasterKey(): Promise<CryptoKey>;
  hasMasterKey(): Promise<boolean>;
  destroyMasterKey(): Promise<void>;
}

export function openSecureDb(dbName: string = SECURE_DB_NAME): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(dbName, SECURE_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(KEY_STORE_NAME)) {
        db.createObjectStore(KEY_STORE_NAME);
      }
      if (!db.objectStoreNames.contains(STATE_STORE_NAME)) {
        db.createObjectStore(STATE_STORE_NAME);
      }
      if (!db.objectStoreNames.contains(VAULT_STORE_NAME)) {
        db.createObjectStore(VAULT_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function deleteSecureDb(dbName: string = SECURE_DB_NAME): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(dbName);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  });
}

/**
 * Web/PWA & WebView key provider storing a non-extractable AES-256-GCM CryptoKey
 * inside IndexedDB. Native Android Keystore / iOS Keychain wrapping can plug into
 * the same KeyProvider interface in Phase 5.
 */
export class IndexedDbKeyProvider implements KeyProvider {
  private readonly dbName: string;

  constructor(dbName: string = SECURE_DB_NAME) {
    this.dbName = dbName;
  }

  async hasMasterKey(): Promise<boolean> {
    const db = await openSecureDb(this.dbName);
    try {
      return await new Promise<boolean>((resolve, reject) => {
        const tx = db.transaction(KEY_STORE_NAME, 'readonly');
        const req = tx.objectStore(KEY_STORE_NAME).get(MASTER_KEY_ID);
        req.onsuccess = () => resolve(req.result instanceof CryptoKey);
        req.onerror = () => reject(req.error);
      });
    } finally {
      db.close();
    }
  }

  async getOrCreateMasterKey(): Promise<CryptoKey> {
    const db = await openSecureDb(this.dbName);
    try {
      const existing = await new Promise<CryptoKey | undefined>(
        (resolve, reject) => {
          const tx = db.transaction(KEY_STORE_NAME, 'readonly');
          const req = tx.objectStore(KEY_STORE_NAME).get(MASTER_KEY_ID);
          req.onsuccess = () =>
            resolve(
              req.result instanceof CryptoKey ? req.result : undefined
            );
          req.onerror = () => reject(req.error);
        }
      );

      if (existing) {
        return existing;
      }

      const freshKey = await generateNonExtractableAesKey();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(KEY_STORE_NAME, 'readwrite');
        tx.objectStore(KEY_STORE_NAME).put(freshKey, MASTER_KEY_ID);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return freshKey;
    } finally {
      db.close();
    }
  }

  async destroyMasterKey(): Promise<void> {
    const db = await openSecureDb(this.dbName);
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(KEY_STORE_NAME, 'readwrite');
        tx.objectStore(KEY_STORE_NAME).delete(MASTER_KEY_ID);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  }
}
