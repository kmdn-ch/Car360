import { recognizeImageLocally } from '../native/ocrBridge';
import type { DocumentOcrResult } from './types';

interface TesseractWorkerLike {
  recognize: (
    image: Blob | HTMLCanvasElement | string
  ) => Promise<{ data: { text: string } }>;
  terminate: () => Promise<unknown>;
}

let cachedWorkerPromise: Promise<TesseractWorkerLike> | null = null;

function isBrowserRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof Worker !== 'undefined' &&
    typeof document !== 'undefined'
  );
}

async function getOfflineTesseractWorker(): Promise<TesseractWorkerLike> {
  if (!cachedWorkerPromise) {
    cachedWorkerPromise = (async () => {
      const { createWorker } = await import('tesseract.js');
      const origin =
        typeof window !== 'undefined' &&
        window.location &&
        window.location.origin &&
        window.location.origin !== 'null'
          ? window.location.origin
          : '';
      const base = `${origin}/ocr`;

      const worker = await createWorker('fra', 1, {
        workerPath: `${base}/worker.min.js`,
        corePath: `${base}/tesseract-core-lstm.wasm.js`,
        langPath: `${base}/lang-data`,
        workerBlobURL: false,
        gzip: true,
      });
      return worker as unknown as TesseractWorkerLike;
    })().catch((err) => {
      cachedWorkerPromise = null;
      throw err;
    });
  }
  return cachedWorkerPromise;
}

/**
 * Light local canvas preprocessing (grayscale + contrast boost + max dimension cap)
 * improves OCR accuracy on mobile JPEG photos without ever leaving the device.
 */
async function preprocessImageBlobForOcr(
  blob: Blob
): Promise<HTMLCanvasElement | Blob> {
  if (
    typeof document === 'undefined' ||
    typeof createImageBitmap !== 'function'
  ) {
    return blob;
  }

  try {
    const bitmap = await createImageBitmap(blob);
    const maxDim = 1800;
    const minTargetDim = 1200;
    const longest = Math.max(bitmap.width, bitmap.height);
    let scale = 1;
    if (longest > maxDim) {
      scale = maxDim / longest;
    } else if (longest < minTargetDim) {
      scale = Math.min(2, minTargetDim / longest);
    }
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return blob;
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.filter = 'grayscale(100%) contrast(145%) brightness(106%)';
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    return canvas;
  } catch {
    return blob;
  }
}

export async function recognizeSingleImageBytesOffline(
  bytes: Uint8Array,
  mimeType: string
): Promise<string> {
  // 1. Prefer native OS OCR (Apple Vision / Google ML Kit) when available
  const nativeOcr = await recognizeImageLocally(bytes, mimeType);
  if (nativeOcr) {
    return nativeOcr.pages
      .map((p) => p.rawText)
      .join('\n')
      .trim();
  }

  // 2. Local offline WASM Tesseract OCR (zero CDN, assets served from /ocr/)
  if (!isBrowserRuntime()) {
    return '';
  }

  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], {
    type: mimeType || 'image/jpeg',
  });
  const input = await preprocessImageBlobForOcr(blob);
  const worker = await getOfflineTesseractWorker();
  const result = await worker.recognize(input);
  return (result.data.text ?? '').trim();
}

export async function runOfflineImageOcr(
  bytes: Uint8Array,
  mimeType: string
): Promise<DocumentOcrResult> {
  const nativeOcr = await recognizeImageLocally(bytes, mimeType);
  if (nativeOcr) {
    return nativeOcr;
  }

  const rawText = await recognizeSingleImageBytesOffline(bytes, mimeType);
  const warnings: string[] = [];
  if (rawText.length < 15) {
    warnings.push('ocr_low_text_detected');
  }

  return {
    pages: [{ pageNumber: 1, rawText }],
    source: 'wasm_ocr',
    warnings,
  };
}
