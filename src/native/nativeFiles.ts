import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { bytesToBase64 } from '../storage/crypto';
import { isNativeMobile } from './platform';

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'car360-file';
}

/**
 * Exports a binary or text file cleanly across Android, iOS, and Web:
 * - On Android/iOS (Capacitor): writes to private cache and invokes the native Share Sheet.
 * - On Web/PWA: triggers a standard local Blob download.
 */
export async function shareOrDownloadBytes(params: {
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
  shareTitle?: string;
}): Promise<void> {
  const { bytes, filename, mimeType, shareTitle } = params;
  const safeName = sanitizeFilename(filename);

  if (isNativeMobile()) {
    const base64 = bytesToBase64(bytes);
    const cachePath = `car360_share_${Date.now()}_${safeName}`;
    const written = await Filesystem.writeFile({
      path: cachePath,
      data: base64,
      directory: Directory.Cache,
    });

    try {
      await Share.share({
        title: shareTitle ?? safeName,
        url: written.uri,
        dialogTitle: shareTitle ?? safeName,
      });
    } finally {
      // Remove temporary plaintext cache file after sharing (GDPR/nLPD hygiene)
      void Filesystem.deleteFile({
        path: cachePath,
        directory: Directory.Cache,
      }).catch(() => undefined);
    }
    return;
  }

  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = safeName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
