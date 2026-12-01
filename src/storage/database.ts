import {
  GarageStateSchema,
  createEmptyGarageState,
  type GarageState,
} from '../domain/schemas';
import {
  decryptJson,
  encryptJson,
  type EncryptedPayload,
} from './crypto';
import {
  IndexedDbKeyProvider,
  SECURE_DB_NAME,
  STATE_STORE_NAME,
  VAULT_STORE_NAME,
  deleteSecureDb,
  openSecureDb,
  type KeyProvider,
} from './keyManager';

const GARAGE_RECORD_KEY = 'garage_state_v1';

interface StoredEncryptedRecord {
  version: 1;
  updatedAt: string;
  payload: EncryptedPayload;
}

export interface EncryptedGarageStorage {
  loadGarageState(): Promise<GarageState>;
  saveGarageState(state: GarageState): Promise<void>;
  hasSavedState(): Promise<boolean>;
  purgeAllData(): Promise<void>;
}

/**
 * Local-only AES-256-GCM encrypted persistence layer over IndexedDB.
 * Structured behind EncryptedGarageStorage so a native SQLCipher adapter can
 * replace it transparently on Android/iOS without modifying domain or UI code.
 */
export class EncryptedIndexedDbStorage implements EncryptedGarageStorage {
  private readonly dbName: string;
  private readonly keyProvider: KeyProvider;

  constructor(
    dbName: string = SECURE_DB_NAME,
    keyProvider?: KeyProvider
  ) {
    this.dbName = dbName;
    this.keyProvider = keyProvider ?? new IndexedDbKeyProvider(dbName);
  }

  async hasSavedState(): Promise<boolean> {
    const db = await openSecureDb(this.dbName);
    try {
      return await new Promise<boolean>((resolve, reject) => {
        const tx = db.transaction(STATE_STORE_NAME, 'readonly');
        const req = tx.objectStore(STATE_STORE_NAME).get(GARAGE_RECORD_KEY);
        req.onsuccess = () => resolve(Boolean(req.result));
        req.onerror = () => reject(req.error);
      });
    } finally {
      db.close();
    }
  }

  async loadGarageState(): Promise<GarageState> {
    const db = await openSecureDb(this.dbName);
    let record: StoredEncryptedRecord | undefined;
    try {
      record = await new Promise<StoredEncryptedRecord | undefined>(
        (resolve, reject) => {
          const tx = db.transaction(STATE_STORE_NAME, 'readonly');
          const req = tx.objectStore(STATE_STORE_NAME).get(GARAGE_RECORD_KEY);
          req.onsuccess = () =>
            resolve(req.result as StoredEncryptedRecord | undefined);
          req.onerror = () => reject(req.error);
        }
      );
    } finally {
      db.close();
    }

    if (!record) {
      return createEmptyGarageState();
    }

    const key = await this.keyProvider.getOrCreateMasterKey();
    const raw = await decryptJson<unknown>(record.payload, key);
    return GarageStateSchema.parse(raw);
  }

  async saveGarageState(state: GarageState): Promise<void> {
    const validated = GarageStateSchema.parse(state);
    const key = await this.keyProvider.getOrCreateMasterKey();
    const payload = await encryptJson(validated, key);
    const record: StoredEncryptedRecord = {
      version: 1,
      updatedAt: new Date().toISOString(),
      payload,
    };

    const db = await openSecureDb(this.dbName);
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STATE_STORE_NAME, 'readwrite');
        tx.objectStore(STATE_STORE_NAME).put(record, GARAGE_RECORD_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  }

  /**
   * Irreversible GDPR Art. 17 / Swiss nLPD Art. 32 right-to-erasure purge:
   * clears encrypted state, vault documents, destroys master key, and removes DB.
   */
  async purgeAllData(): Promise<void> {
    const db = await openSecureDb(this.dbName);
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(
          [STATE_STORE_NAME, VAULT_STORE_NAME],
          'readwrite'
        );
        tx.objectStore(STATE_STORE_NAME).clear();
        tx.objectStore(VAULT_STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }

    await this.keyProvider.destroyMasterKey();
    await deleteSecureDb(this.dbName);
  }
}
