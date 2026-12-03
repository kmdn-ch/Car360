import { sha256Hex } from '../storage/crypto';

export type LocalModelRuntimeTarget =
  | 'os_native'
  | 'mediapipe_litert'
  | 'llama_cpp';

export interface LocalModelSpec {
  id: string;
  name: string;
  quantization: 'INT4' | 'Q4_K_M' | 'OS_NATIVE';
  runtime: LocalModelRuntimeTarget;
  estimatedSizeMb: number;
  languages: ('fr' | 'de' | 'it' | 'en')[];
  license: string;
  /**
   * Optional opt-in HTTPS download URL (Hugging Face GGUF) used ONLY when the
   * user explicitly clicks "Télécharger" to install the on-device model once.
   */
  downloadUrl?: string;
  /**
   * Expected SHA-256 digest when verifying a known release binary.
   * For user-sideloaded local model files, digest is recorded at import time.
   */
  expectedSha256?: string;
}

export interface ModelDownloadProgress {
  loadedBytes: number;
  totalBytes: number;
  percent: number;
}

export interface InstalledModelRecord {
  id: string;
  name: string;
  sizeBytes: number;
  sha256: string;
  source: 'opt_in_download' | 'offline_sideload';
  installedAt: string;
}

export class ModelIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ModelIntegrityError';
  }
}

export const LOCAL_MODEL_CATALOG: readonly LocalModelSpec[] = [
  {
    id: 'os-native-foundation',
    name: 'OS Native AI (Apple Foundation / Android AICore)',
    quantization: 'OS_NATIVE',
    runtime: 'os_native',
    estimatedSizeMb: 0,
    languages: ['fr', 'de', 'it', 'en'],
    license: 'OS Built-in',
  },
  {
    id: 'qwen-2.5-0.5b-q4',
    name: 'Qwen 2.5 0.5B Instruct (Q4_K_M · Rapide)',
    quantization: 'Q4_K_M',
    runtime: 'llama_cpp',
    estimatedSizeMb: 398,
    languages: ['fr', 'de', 'it', 'en'],
    license: 'Apache-2.0',
    downloadUrl:
      'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf',
  },
  {
    id: 'qwen-2.5-1.5b-q4',
    name: 'Qwen 2.5 1.5B Instruct (Q4_K_M · Précis)',
    quantization: 'Q4_K_M',
    runtime: 'llama_cpp',
    estimatedSizeMb: 986,
    languages: ['fr', 'de', 'it', 'en'],
    license: 'Apache-2.0',
    downloadUrl:
      'https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf',
  },
  {
    id: 'gemma-3n-e2b-int4',
    name: 'Gemma 3n E2B Instruct (INT4)',
    quantization: 'INT4',
    runtime: 'mediapipe_litert',
    estimatedSizeMb: 1250,
    languages: ['fr', 'de', 'it', 'en'],
    license: 'Gemma Terms of Use',
  },
];

const MODEL_DB_NAME = 'car360_local_models_db';
const MODEL_DB_VERSION = 1;
const MODEL_META_STORE = 'model_meta';
const MODEL_BLOB_STORE = 'model_blobs';

function openModelsDb(dbName: string = MODEL_DB_NAME): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(dbName, MODEL_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(MODEL_META_STORE)) {
        db.createObjectStore(MODEL_META_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(MODEL_BLOB_STORE)) {
        db.createObjectStore(MODEL_BLOB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Manages opt-in local AI model weights cleanly separated from user PII storage.
 * Enforces mandatory SHA-256 integrity verification whenever an expected digest is provided,
 * and supports 100% offline sideloading in airplane mode.
 */
export class LocalModelManager {
  private readonly dbName: string;

  constructor(dbName: string = MODEL_DB_NAME) {
    this.dbName = dbName;
  }

  async listInstalledModels(): Promise<InstalledModelRecord[]> {
    const db = await openModelsDb(this.dbName);
    try {
      return await new Promise<InstalledModelRecord[]>((resolve, reject) => {
        const tx = db.transaction(MODEL_META_STORE, 'readonly');
        const req = tx.objectStore(MODEL_META_STORE).getAll();
        req.onsuccess = () =>
          resolve((req.result as InstalledModelRecord[]) ?? []);
        req.onerror = () => reject(req.error);
      });
    } finally {
      db.close();
    }
  }

  async isModelInstalled(modelId: string): Promise<boolean> {
    const db = await openModelsDb(this.dbName);
    try {
      return await new Promise<boolean>((resolve, reject) => {
        const tx = db.transaction(MODEL_META_STORE, 'readonly');
        const req = tx.objectStore(MODEL_META_STORE).get(modelId);
        req.onsuccess = () => resolve(Boolean(req.result));
        req.onerror = () => reject(req.error);
      });
    } finally {
      db.close();
    }
  }

  /**
   * Installs a verified model pack from raw bytes (offline sideload or opt-in download stream).
   * Throws ModelIntegrityError if expectedSha256 is provided and does not match.
   */
  async installModelBytes(params: {
    modelId: string;
    name: string;
    bytes: Uint8Array;
    expectedSha256?: string;
    source: InstalledModelRecord['source'];
  }): Promise<InstalledModelRecord> {
    const { modelId, name, bytes, expectedSha256, source } = params;
    const actualSha256 = await sha256Hex(bytes);

    if (
      expectedSha256 &&
      actualSha256.toLowerCase() !== expectedSha256.trim().toLowerCase()
    ) {
      throw new ModelIntegrityError(
        `SHA-256 verification failed for model "${modelId}". Expected ${expectedSha256}, got ${actualSha256}.`
      );
    }

    const record: InstalledModelRecord = {
      id: modelId,
      name,
      sizeBytes: bytes.byteLength,
      sha256: actualSha256,
      source,
      installedAt: new Date().toISOString(),
    };

    const db = await openModelsDb(this.dbName);
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(
          [MODEL_META_STORE, MODEL_BLOB_STORE],
          'readwrite'
        );
        tx.objectStore(MODEL_META_STORE).put(record);
        tx.objectStore(MODEL_BLOB_STORE).put(bytes, modelId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }

    return record;
  }

  /**
   * Explicitly opted-in one-time download of a quantized GGUF model pack directly
   * into local IndexedDB storage for 100% offline inference thereafter.
   */
  async downloadAndInstallModel(params: {
    spec: LocalModelSpec;
    onProgress?: (progress: ModelDownloadProgress) => void;
    signal?: AbortSignal;
  }): Promise<InstalledModelRecord> {
    const { spec, onProgress, signal } = params;
    if (!spec.downloadUrl) {
      throw new Error(`No download URL configured for model "${spec.id}".`);
    }

    const response = await fetch(spec.downloadUrl, { signal });
    if (!response.ok) {
      throw new Error(`Download failed (HTTP ${response.status}).`);
    }

    const headerTotal = Number.parseInt(
      response.headers.get('content-length') ?? '0',
      10
    );
    const totalBytes =
      headerTotal > 0 ? headerTotal : spec.estimatedSizeMb * 1024 * 1024;

    let bytes: Uint8Array;
    if (response.body) {
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let loadedBytes = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          loadedBytes += value.byteLength;
          onProgress?.({
            loadedBytes,
            totalBytes: Math.max(totalBytes, loadedBytes),
            percent: Math.min(
              99,
              Math.round(
                (loadedBytes / Math.max(totalBytes, loadedBytes, 1)) * 100
              )
            ),
          });
        }
      }

      bytes = new Uint8Array(loadedBytes);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
    } else {
      bytes = new Uint8Array(await response.arrayBuffer());
    }

    onProgress?.({
      loadedBytes: bytes.byteLength,
      totalBytes: bytes.byteLength,
      percent: 100,
    });

    return this.installModelBytes({
      modelId: spec.id,
      name: spec.name,
      bytes,
      expectedSha256: spec.expectedSha256,
      source: 'opt_in_download',
    });
  }

  /**
   * Returns the highest-precision installed GGUF (llama_cpp) model record, if any.
   */
  async getPrimaryInstalledGgufModel(): Promise<InstalledModelRecord | null> {
    const installed = await this.listInstalledModels();
    if (installed.length === 0) return null;

    // Prefer 1.5B over 0.5B when both are installed, otherwise pick any installed llama_cpp model
    const preferredOrder = ['qwen-2.5-1.5b-q4', 'qwen-2.5-0.5b-q4'];
    for (const id of preferredOrder) {
      const match = installed.find((m) => m.id === id);
      if (match) return match;
    }

    const llamaIds = new Set(
      LOCAL_MODEL_CATALOG.filter((s) => s.runtime === 'llama_cpp').map(
        (s) => s.id
      )
    );
    return installed.find((m) => llamaIds.has(m.id)) ?? installed[0] ?? null;
  }

  async getModelBytes(modelId: string): Promise<Uint8Array | null> {
    const db = await openModelsDb(this.dbName);
    try {
      return await new Promise<Uint8Array | null>((resolve, reject) => {
        const tx = db.transaction(MODEL_BLOB_STORE, 'readonly');
        const req = tx.objectStore(MODEL_BLOB_STORE).get(modelId);
        req.onsuccess = () => {
          const val = req.result;
          if (ArrayBuffer.isView(val)) {
            resolve(
              new Uint8Array(val.buffer, val.byteOffset, val.byteLength)
            );
          } else if (val instanceof ArrayBuffer) {
            resolve(new Uint8Array(val));
          } else {
            resolve(null);
          }
        };
        req.onerror = () => reject(req.error);
      });
    } finally {
      db.close();
    }
  }

  async uninstallModel(modelId: string): Promise<void> {
    const db = await openModelsDb(this.dbName);
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(
          [MODEL_META_STORE, MODEL_BLOB_STORE],
          'readwrite'
        );
        tx.objectStore(MODEL_META_STORE).delete(modelId);
        tx.objectStore(MODEL_BLOB_STORE).delete(modelId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  }

  async clearAllModels(): Promise<void> {
    const db = await openModelsDb(this.dbName);
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(
          [MODEL_META_STORE, MODEL_BLOB_STORE],
          'readwrite'
        );
        tx.objectStore(MODEL_META_STORE).clear();
        tx.objectStore(MODEL_BLOB_STORE).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  }
}
