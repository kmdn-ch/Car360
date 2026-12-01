import { z } from 'zod';
import { GarageStateSchema, type GarageState } from '../domain/schemas';
import {
  DEFAULT_ARGON2ID_PARAMS,
  base64ToBytes,
  bytesToBase64,
  decryptJson,
  deriveAesKeyFromPassword,
  encryptJson,
  randomBytes,
  type Argon2idParams,
} from './crypto';

export const BACKUP_MAGIC = 'car360-encrypted-backup' as const;
export const BACKUP_FORMAT_VERSION = 1 as const;

export interface BackupAttachmentInput {
  id: string;
  mimeType: string;
  sha256: string;
  bytes: Uint8Array;
}

const SerializedAttachmentSchema = z.object({
  id: z.string().min(1),
  mimeType: z.string().min(1),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  dataBase64: z.string(),
});

const InnerBackupBundleSchema = z.object({
  exportedAt: z.string().min(10),
  state: GarageStateSchema,
  attachments: z.array(SerializedAttachmentSchema).default([]),
});

export const EncryptedBackupEnvelopeSchema = z.object({
  magic: z.literal(BACKUP_MAGIC),
  formatVersion: z.literal(BACKUP_FORMAT_VERSION),
  createdAt: z.string().min(10),
  kdf: z.object({
    algorithm: z.literal('argon2id'),
    m: z.number().int().min(1024).max(1_048_576),
    t: z.number().int().min(1).max(32),
    p: z.number().int().min(1).max(16),
    salt: z.string().min(16),
  }),
  cipher: z.object({
    algorithm: z.literal('AES-256-GCM'),
    iv: z.string().min(12),
  }),
  ciphertext: z.string().min(16),
});
export type EncryptedBackupEnvelope = z.infer<
  typeof EncryptedBackupEnvelopeSchema
>;

export class BackupDecryptionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupDecryptionError';
  }
}

export interface RestoredBackup {
  exportedAt: string;
  state: GarageState;
  attachments: BackupAttachmentInput[];
}

export async function createEncryptedBackup(
  state: GarageState,
  attachments: BackupAttachmentInput[],
  password: string,
  kdfParams: Argon2idParams = DEFAULT_ARGON2ID_PARAMS
): Promise<string> {
  if (password.length < 8) {
    throw new Error('Backup password must be at least 8 characters.');
  }

  const validatedState = GarageStateSchema.parse(state);
  const exportedAt = new Date().toISOString();
  const innerBundle = {
    exportedAt,
    state: validatedState,
    attachments: attachments.map((a) => ({
      id: a.id,
      mimeType: a.mimeType,
      sha256: a.sha256,
      dataBase64: bytesToBase64(a.bytes),
    })),
  };

  const salt = randomBytes(16);
  const key = await deriveAesKeyFromPassword(password, salt, kdfParams);
  const encrypted = await encryptJson(innerBundle, key);

  const envelope: EncryptedBackupEnvelope = {
    magic: BACKUP_MAGIC,
    formatVersion: BACKUP_FORMAT_VERSION,
    createdAt: exportedAt,
    kdf: {
      algorithm: 'argon2id',
      m: kdfParams.m,
      t: kdfParams.t,
      p: kdfParams.p,
      salt: bytesToBase64(salt),
    },
    cipher: {
      algorithm: 'AES-256-GCM',
      iv: encrypted.iv,
    },
    ciphertext: encrypted.ciphertext,
  };

  return JSON.stringify(envelope, null, 2);
}

export async function restoreEncryptedBackup(
  rawBackupJson: string,
  password: string
): Promise<RestoredBackup> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBackupJson);
  } catch {
    throw new BackupDecryptionError('Invalid backup JSON format.');
  }

  const envelopeResult = EncryptedBackupEnvelopeSchema.safeParse(parsed);
  if (!envelopeResult.success) {
    throw new BackupDecryptionError(
      'Unrecognized or corrupted Car360 encrypted backup file.'
    );
  }

  const envelope = envelopeResult.data;
  const salt = base64ToBytes(envelope.kdf.salt);
  const key = await deriveAesKeyFromPassword(password, salt, {
    m: envelope.kdf.m,
    t: envelope.kdf.t,
    p: envelope.kdf.p,
  });

  let decrypted: unknown;
  try {
    decrypted = await decryptJson<unknown>(
      { iv: envelope.cipher.iv, ciphertext: envelope.ciphertext },
      key
    );
  } catch {
    throw new BackupDecryptionError(
      'Decryption failed: invalid password or tampered backup archive.'
    );
  }

  const bundle = InnerBackupBundleSchema.parse(decrypted);
  return {
    exportedAt: bundle.exportedAt,
    state: bundle.state,
    attachments: bundle.attachments.map((a) => ({
      id: a.id,
      mimeType: a.mimeType,
      sha256: a.sha256,
      bytes: base64ToBytes(a.dataBase64),
    })),
  };
}

/**
 * GDPR Art. 20 / Swiss nLPD Art. 28 open portability export (explicit user opt-in).
 */
export function createPlaintextPortabilityExport(state: GarageState): string {
  const validated = GarageStateSchema.parse(state);
  return JSON.stringify(
    {
      format: 'car360-portability-json',
      schemaVersion: validated.schemaVersion,
      exportedAt: new Date().toISOString(),
      state: validated,
    },
    null,
    2
  );
}
