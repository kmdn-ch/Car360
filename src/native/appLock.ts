import { registerPlugin } from '@capacitor/core';
import { argon2idAsync } from '@noble/hashes/argon2.js';
import { base64ToBytes, bytesToBase64, randomBytes } from '../storage/crypto';
import { isNativePluginAvailable } from './platform';

export interface Car360BiometricPlugin {
  isAvailable(): Promise<{ available: boolean; biometryType?: string }>;
  authenticate(options: { reason: string }): Promise<{ verified: boolean }>;
}

const BIOMETRIC_PLUGIN_NAME = 'Car360BiometricAuth';
const BiometricPlugin = registerPlugin<Car360BiometricPlugin>(
  BIOMETRIC_PLUGIN_NAME
);

const LOCK_DB_NAME = 'car360_lock_db';
const LOCK_DB_VERSION = 1;
const LOCK_STORE = 'lock_config';
const PIN_RECORD_KEY = 'pin_hash_v1';

interface StoredPinRecord {
  salt: string;
  hash: string;
  m: number;
  t: number;
  p: number;
}

const encoder = new TextEncoder();

const DEFAULT_PIN_KDF = { m: 16384, t: 2, p: 1 };

function openLockDb(dbName: string = LOCK_DB_NAME): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(dbName, LOCK_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(LOCK_STORE)) {
        db.createObjectStore(LOCK_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

/**
 * Local privacy lock combining native FaceID/TouchID/BiometricPrompt
 * (when available via Capacitor plugin) and an Argon2id-hashed local PIN.
 */
export class AppLockManager {
  private readonly dbName: string;
  private readonly kdfParams: { m: number; t: number; p: number };

  constructor(
    dbName: string = LOCK_DB_NAME,
    kdfParams: { m: number; t: number; p: number } = DEFAULT_PIN_KDF
  ) {
    this.dbName = dbName;
    this.kdfParams = kdfParams;
  }

  async isBiometricAvailable(): Promise<boolean> {
    if (!isNativePluginAvailable(BIOMETRIC_PLUGIN_NAME)) {
      return false;
    }
    try {
      const res = await BiometricPlugin.isAvailable();
      return Boolean(res.available);
    } catch {
      return false;
    }
  }

  async tryBiometricUnlock(reason: string): Promise<boolean> {
    if (!(await this.isBiometricAvailable())) {
      return false;
    }
    try {
      const res = await BiometricPlugin.authenticate({ reason });
      return Boolean(res.verified);
    } catch {
      return false;
    }
  }

  async hasPinConfigured(): Promise<boolean> {
    const db = await openLockDb(this.dbName);
    try {
      return await new Promise<boolean>((resolve, reject) => {
        const tx = db.transaction(LOCK_STORE, 'readonly');
        const req = tx.objectStore(LOCK_STORE).get(PIN_RECORD_KEY);
        req.onsuccess = () => resolve(Boolean(req.result));
        req.onerror = () => reject(req.error);
      });
    } finally {
      db.close();
    }
  }

  async setPin(pin: string): Promise<void> {
    if (!/^\d{4,8}$/.test(pin)) {
      throw new Error('PIN must be 4 to 8 digits.');
    }
    const salt = randomBytes(16);
    const pinBytes = encoder.encode(pin);
    const hash = await argon2idAsync(pinBytes, salt, {
      ...this.kdfParams,
      dkLen: 32,
    });
    pinBytes.fill(0);

    const record: StoredPinRecord = {
      salt: bytesToBase64(salt),
      hash: bytesToBase64(hash),
      ...this.kdfParams,
    };

    const db = await openLockDb(this.dbName);
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(LOCK_STORE, 'readwrite');
        tx.objectStore(LOCK_STORE).put(record, PIN_RECORD_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  }

  async verifyPin(pin: string): Promise<boolean> {
    const db = await openLockDb(this.dbName);
    let record: StoredPinRecord | undefined;
    try {
      record = await new Promise<StoredPinRecord | undefined>(
        (resolve, reject) => {
          const tx = db.transaction(LOCK_STORE, 'readonly');
          const req = tx.objectStore(LOCK_STORE).get(PIN_RECORD_KEY);
          req.onsuccess = () =>
            resolve(req.result as StoredPinRecord | undefined);
          req.onerror = () => reject(req.error);
        }
      );
    } finally {
      db.close();
    }

    if (!record) return false;
    const salt = base64ToBytes(record.salt);
    const expected = base64ToBytes(record.hash);
    const pinBytes = encoder.encode(pin);
    const computed = await argon2idAsync(pinBytes, salt, {
      m: record.m,
      t: record.t,
      p: record.p,
      dkLen: 32,
    });
    pinBytes.fill(0);

    const matched = timingSafeEqual(computed, expected);
    computed.fill(0);
    return matched;
  }

  async clearLock(): Promise<void> {
    const db = await openLockDb(this.dbName);
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(LOCK_STORE, 'readwrite');
        tx.objectStore(LOCK_STORE).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  }
}
