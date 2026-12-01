import {
  decryptBytes,
  encryptBytes,
  sha256Hex,
  type EncryptedPayload,
} from './crypto';
import {
  IndexedDbKeyProvider,
  SECURE_DB_NAME,
  VAULT_STORE_NAME,
  openSecureDb,
  type KeyProvider,
} from './keyManager';

export interface StoredVaultBlob {
  id: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  encrypted: EncryptedPayload;
  storedAt: string;
}

export interface DecryptedVaultFile {
  id: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  bytes: Uint8Array;
}

export class VaultIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VaultIntegrityError';
  }
}

export class EncryptedDocumentVault {
  private readonly dbName: string;
  private readonly keyProvider: KeyProvider;

  constructor(
    dbName: string = SECURE_DB_NAME,
    keyProvider?: KeyProvider
  ) {
    this.dbName = dbName;
    this.keyProvider = keyProvider ?? new IndexedDbKeyProvider(dbName);
  }

  async putDocument(
    id: string,
    bytes: Uint8Array,
    mimeType: string
  ): Promise<{ sha256: string; sizeBytes: number }> {
    const sha256 = await sha256Hex(bytes);
    const key = await this.keyProvider.getOrCreateMasterKey();
    const encrypted = await encryptBytes(bytes, key);
    const record: StoredVaultBlob = {
      id,
      mimeType,
      sizeBytes: bytes.byteLength,
      sha256,
      encrypted,
      storedAt: new Date().toISOString(),
    };

    const db = await openSecureDb(this.dbName);
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(VAULT_STORE_NAME, 'readwrite');
        tx.objectStore(VAULT_STORE_NAME).put(record, id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }

    return { sha256, sizeBytes: bytes.byteLength };
  }

  async getDocument(
    id: string,
    expectedSha256?: string
  ): Promise<DecryptedVaultFile | null> {
    const db = await openSecureDb(this.dbName);
    let record: StoredVaultBlob | undefined;
    try {
      record = await new Promise<StoredVaultBlob | undefined>(
        (resolve, reject) => {
          const tx = db.transaction(VAULT_STORE_NAME, 'readonly');
          const req = tx.objectStore(VAULT_STORE_NAME).get(id);
          req.onsuccess = () =>
            resolve(req.result as StoredVaultBlob | undefined);
          req.onerror = () => reject(req.error);
        }
      );
    } finally {
      db.close();
    }

    if (!record) return null;

    const key = await this.keyProvider.getOrCreateMasterKey();
    const bytes = await decryptBytes(record.encrypted, key);
    const actualSha256 = await sha256Hex(bytes);

    if (actualSha256 !== record.sha256) {
      throw new VaultIntegrityError(
        `SHA-256 integrity mismatch for vault document ${id}.`
      );
    }
    if (expectedSha256 && actualSha256 !== expectedSha256) {
      throw new VaultIntegrityError(
        `Expected SHA-256 mismatch for vault document ${id}.`
      );
    }

    return {
      id: record.id,
      mimeType: record.mimeType,
      sizeBytes: record.sizeBytes,
      sha256: actualSha256,
      bytes,
    };
  }

  async deleteDocument(id: string): Promise<void> {
    const db = await openSecureDb(this.dbName);
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(VAULT_STORE_NAME, 'readwrite');
        tx.objectStore(VAULT_STORE_NAME).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  }

  async listDocumentIds(): Promise<string[]> {
    const db = await openSecureDb(this.dbName);
    try {
      return await new Promise<string[]>((resolve, reject) => {
        const tx = db.transaction(VAULT_STORE_NAME, 'readonly');
        const req = tx.objectStore(VAULT_STORE_NAME).getAllKeys();
        req.onsuccess = () =>
          resolve((req.result as IDBValidKey[]).map((k) => String(k)));
        req.onerror = () => reject(req.error);
      });
    } finally {
      db.close();
    }
  }

  async clearVault(): Promise<void> {
    const db = await openSecureDb(this.dbName);
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(VAULT_STORE_NAME, 'readwrite');
        tx.objectStore(VAULT_STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  }
}
