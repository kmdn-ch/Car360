import { afterEach, describe, expect, it } from 'vitest';
import {
  AppLockManager,
  isNativeOcrAvailable,
  recognizeImageLocally,
} from '../../src/native';

const FAST_LOCK_KDF = { m: 1024, t: 1, p: 1 };

let lockIdx = 0;
function nextLockDb(): string {
  lockIdx += 1;
  return `car360_lock_test_${Date.now()}_${lockIdx}`;
}

const activeLocks: AppLockManager[] = [];

afterEach(async () => {
  while (activeLocks.length > 0) {
    const lock = activeLocks.pop();
    if (lock) await lock.clearLock();
  }
});

describe('AppLockManager (Argon2id local PIN) & Native OCR Bridge fallback', () => {
  it('hashes PIN with salted Argon2id, verifies valid/invalid PIN, and clears cleanly', async () => {
    const lock = new AppLockManager(nextLockDb(), FAST_LOCK_KDF);
    activeLocks.push(lock);

    expect(await lock.hasPinConfigured()).toBe(false);
    await expect(lock.setPin('12')).rejects.toThrow();
    await expect(lock.setPin('abcd')).rejects.toThrow();

    await lock.setPin('2468');
    expect(await lock.hasPinConfigured()).toBe(true);
    expect(await lock.verifyPin('2468')).toBe(true);
    expect(await lock.verifyPin('1111')).toBe(false);

    await lock.clearLock();
    expect(await lock.hasPinConfigured()).toBe(false);
    expect(await lock.verifyPin('2468')).toBe(false);
  });

  it('degrades gracefully when native mobile OCR plugin is absent in web/test runtime', async () => {
    expect(isNativeOcrAvailable()).toBe(false);
    const res = await recognizeImageLocally(
      new Uint8Array([1, 2, 3]),
      'image/jpeg'
    );
    expect(res).toBeNull();
  });
});
