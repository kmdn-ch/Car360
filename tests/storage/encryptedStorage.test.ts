import { afterEach, describe, expect, it } from 'vitest';
import { createEmptyGarageState } from '../../src/domain/schemas';
import {
  BackupDecryptionError,
  EncryptedDocumentVault,
  EncryptedIndexedDbStorage,
  STATE_STORE_NAME,
  VaultIntegrityError,
  createEncryptedBackup,
  createPlaintextPortabilityExport,
  openSecureDb,
  restoreEncryptedBackup,
} from '../../src/storage';

const FAST_TEST_KDF = { m: 1024, t: 1, p: 1 } as const;

let dbCounter = 0;
function uniqueDbName(): string {
  dbCounter += 1;
  return `car360_test_db_${Date.now()}_${dbCounter}`;
}

const activeDbs: string[] = [];

afterEach(async () => {
  while (activeDbs.length > 0) {
    const name = activeDbs.pop();
    if (!name) continue;
    const storage = new EncryptedIndexedDbStorage(name);
    await storage.purgeAllData();
  }
});

describe('Encrypted storage, vault, Argon2id backup & GDPR/nLPD purge', () => {
  it('encrypts GarageState at rest (zero plaintext PII in IndexedDB) and round-trips cleanly', async () => {
    const dbName = uniqueDbName();
    activeDbs.push(dbName);
    const storage = new EncryptedIndexedDbStorage(dbName);

    const now = '2026-12-01T12:00:00.000Z';
    const state = createEmptyGarageState({ onboardingCompleted: true });
    state.vehicles.push({
      id: 'veh-secret-1',
      make: 'AlpinDemo',
      model: 'Sedan',
      fuelType: 'hybrid',
      plateNumber: 'XX 987654',
      vin: 'TEST0000000000999',
      currentMileageKm: 12345,
      createdAt: now,
      updatedAt: now,
    });

    await storage.saveGarageState(state);

    // Inspect raw IndexedDB stored record directly: no plaintext PII must exist
    const rawDb = await openSecureDb(dbName);
    const rawRecord = await new Promise<unknown>((resolve, reject) => {
      const tx = rawDb.transaction(STATE_STORE_NAME, 'readonly');
      const req = tx.objectStore(STATE_STORE_NAME).get('garage_state_v1');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    rawDb.close();

    const serializedRaw = JSON.stringify(rawRecord);
    expect(serializedRaw).not.toContain('XX 987654');
    expect(serializedRaw).not.toContain('TEST0000000000999');
    expect(serializedRaw).not.toContain('AlpinDemo');

    // Decrypted load restores exact state
    const loaded = await storage.loadGarageState();
    expect(loaded.vehicles).toHaveLength(1);
    expect(loaded.vehicles[0]?.plateNumber).toBe('XX 987654');
    expect(loaded.vehicles[0]?.vin).toBe('TEST0000000000999');
  });

  it('encrypts vault PDF bytes, verifies SHA-256 integrity, and rejects hash mismatch', async () => {
    const dbName = uniqueDbName();
    activeDbs.push(dbName);
    const vault = new EncryptedDocumentVault(dbName);

    const syntheticPdfBytes = new TextEncoder().encode(
      '%PDF-1.4 SYNTHETIC POLICY FIXTURE ONLY'
    );
    const stored = await vault.putDocument(
      'doc-1',
      syntheticPdfBytes,
      'application/pdf'
    );

    expect(stored.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(stored.sizeBytes).toBe(syntheticPdfBytes.byteLength);

    const retrieved = await vault.getDocument('doc-1', stored.sha256);
    expect(retrieved).not.toBeNull();
    expect(new TextDecoder().decode(retrieved?.bytes)).toBe(
      '%PDF-1.4 SYNTHETIC POLICY FIXTURE ONLY'
    );

    await expect(
      vault.getDocument('doc-1', '0'.repeat(64))
    ).rejects.toBeInstanceOf(VaultIntegrityError);
  });

  it('creates and restores Argon2id + AES-256-GCM encrypted backup with attachments, rejecting bad password or tampering', async () => {
    const state = createEmptyGarageState({ countryCode: 'FR', currency: 'EUR' });
    const attachmentBytes = new TextEncoder().encode('SYNTHETIC-ATTACHMENT');
    const dbName = uniqueDbName();
    activeDbs.push(dbName);
    const vault = new EncryptedDocumentVault(dbName);
    const { sha256 } = await vault.putDocument(
      'doc-att',
      attachmentBytes,
      'text/plain'
    );

    const archive = await createEncryptedBackup(
      state,
      [
        {
          id: 'doc-att',
          mimeType: 'text/plain',
          sha256,
          bytes: attachmentBytes,
        },
      ],
      'SuperStrongPassphrase!2026',
      FAST_TEST_KDF
    );

    expect(archive).toContain('car360-encrypted-backup');
    expect(archive).toContain('argon2id');
    expect(archive).not.toContain('SYNTHETIC-ATTACHMENT');

    const restored = await restoreEncryptedBackup(
      archive,
      'SuperStrongPassphrase!2026'
    );
    expect(restored.state.settings.countryCode).toBe('FR');
    expect(restored.attachments).toHaveLength(1);
    expect(new TextDecoder().decode(restored.attachments[0]?.bytes)).toBe(
      'SYNTHETIC-ATTACHMENT'
    );

    // Wrong password must fail cleanly
    await expect(
      restoreEncryptedBackup(archive, 'WrongPassword!2026')
    ).rejects.toBeInstanceOf(BackupDecryptionError);

    // Tampered ciphertext must fail GCM authentication
    const parsedArchive = JSON.parse(archive) as { ciphertext: string };
    const tampered = JSON.stringify({
      ...parsedArchive,
      ciphertext:
        parsedArchive.ciphertext.slice(0, -4) +
        (parsedArchive.ciphertext.endsWith('AAAA') ? 'BBBB' : 'AAAA'),
    });
    await expect(
      restoreEncryptedBackup(tampered, 'SuperStrongPassphrase!2026')
    ).rejects.toBeInstanceOf(BackupDecryptionError);

    // Short password rejected
    await expect(
      createEncryptedBackup(state, [], 'short', FAST_TEST_KDF)
    ).rejects.toThrow();

    // Open portability export works explicitly
    const portable = JSON.parse(createPlaintextPortabilityExport(state)) as {
      format: string;
    };
    expect(portable.format).toBe('car360-portability-json');
  });

  it('irreversibly purges all encrypted state, vault documents, and master key (GDPR Art. 17 / nLPD Art. 32)', async () => {
    const dbName = uniqueDbName();
    const storage = new EncryptedIndexedDbStorage(dbName);
    const vault = new EncryptedDocumentVault(dbName);

    const state = createEmptyGarageState({ onboardingCompleted: true });
    await storage.saveGarageState(state);
    await vault.putDocument(
      'doc-purge',
      new TextEncoder().encode('TO-BE-ERASED'),
      'text/plain'
    );

    expect(await storage.hasSavedState()).toBe(true);
    expect(await vault.listDocumentIds()).toEqual(['doc-purge']);

    await storage.purgeAllData();

    expect(await storage.hasSavedState()).toBe(false);
    expect(await vault.listDocumentIds()).toEqual([]);
    const reloaded = await storage.loadGarageState();
    expect(reloaded.settings.onboardingCompleted).toBe(false);
  });
});
