import { argon2idAsync } from '@noble/hashes/argon2.js';

export interface EncryptedPayload {
  iv: string; // Base64 96-bit IV
  ciphertext: string; // Base64 AES-GCM ciphertext + auth tag
}

export interface Argon2idParams {
  m: number; // Memory in KiB (default 65536 = 64 MiB)
  t: number; // Time cost / iterations (default 3)
  p: number; // Parallelism (default 1)
}

export const DEFAULT_ARGON2ID_PARAMS: Argon2idParams = {
  m: 65536,
  t: 3,
  p: 1,
};

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function getSubtle(): SubtleCrypto {
  if (!globalThis.crypto?.subtle) {
    throw new Error('WebCrypto SubtleCrypto API is unavailable in this runtime.');
  }
  return globalThis.crypto.subtle;
}

export function randomBytes(length: number): Uint8Array {
  const buf = new Uint8Array(length);
  globalThis.crypto.getRandomValues(buf);
  return buf;
}

export function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function sha256Hex(data: Uint8Array): Promise<string> {
  const subtle = getSubtle();
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const digest = await subtle.digest('SHA-256', copy.buffer);
  const arr = new Uint8Array(digest);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function generateNonExtractableAesKey(): Promise<CryptoKey> {
  const subtle = getSubtle();
  return subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false, // Non-extractable for stronger key hygiene at rest
    ['encrypt', 'decrypt']
  );
}

export async function deriveAesKeyFromPassword(
  password: string,
  salt: Uint8Array,
  params: Argon2idParams = DEFAULT_ARGON2ID_PARAMS
): Promise<CryptoKey> {
  if (!password) {
    throw new Error('Password must not be empty.');
  }
  const passwordBytes = encoder.encode(password);
  const derivedBytes = await argon2idAsync(passwordBytes, salt, {
    m: params.m,
    t: params.t,
    p: params.p,
    dkLen: 32,
  });

  const subtle = getSubtle();
  const keyCopy = new Uint8Array(derivedBytes.byteLength);
  keyCopy.set(derivedBytes);
  derivedBytes.fill(0);
  passwordBytes.fill(0);

  const cryptoKey = await subtle.importKey(
    'raw',
    keyCopy.buffer,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  keyCopy.fill(0);
  return cryptoKey;
}

export async function encryptBytes(
  plaintext: Uint8Array,
  key: CryptoKey
): Promise<EncryptedPayload> {
  const subtle = getSubtle();
  const iv = randomBytes(12);
  const ivCopy = new Uint8Array(iv.byteLength);
  ivCopy.set(iv);
  const plainCopy = new Uint8Array(plaintext.byteLength);
  plainCopy.set(plaintext);

  const encrypted = await subtle.encrypt(
    { name: 'AES-GCM', iv: ivCopy },
    key,
    plainCopy.buffer
  );
  return {
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
  };
}

export async function decryptBytes(
  payload: EncryptedPayload,
  key: CryptoKey
): Promise<Uint8Array> {
  const subtle = getSubtle();
  const iv = base64ToBytes(payload.iv);
  const ivCopy = new Uint8Array(iv.byteLength);
  ivCopy.set(iv);
  const cipher = base64ToBytes(payload.ciphertext);
  const cipherCopy = new Uint8Array(cipher.byteLength);
  cipherCopy.set(cipher);

  const decrypted = await subtle.decrypt(
    { name: 'AES-GCM', iv: ivCopy },
    key,
    cipherCopy.buffer
  );
  return new Uint8Array(decrypted);
}

export async function encryptJson<T>(
  value: T,
  key: CryptoKey
): Promise<EncryptedPayload> {
  const bytes = encoder.encode(JSON.stringify(value));
  return encryptBytes(bytes, key);
}

export async function decryptJson<T>(
  payload: EncryptedPayload,
  key: CryptoKey
): Promise<T> {
  const bytes = await decryptBytes(payload, key);
  return JSON.parse(decoder.decode(bytes)) as T;
}
