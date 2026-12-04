import { recognizeImageLocally } from '../native/ocrBridge';
import type { DocumentOcrResult } from './types';

interface TesseractWorkerLike {
  recognize: (
    image: Blob | HTMLCanvasElement | string
  ) => Promise<{ data: { text: string; confidence?: number } }>;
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
 * Scores OCR text legibility (counts real alphanumeric words & structured digits)
 * to automatically detect sideways (90°/270°) phone photos of registration cards.
 */
function scoreOcrLegibility(text: string): number {
  const words = text.match(/[A-Za-zÀ-ÿ]{3,}|\d{3,}/g) ?? [];
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /[A-Za-zÀ-ÿ0-9]{3,}/.test(l));
  return words.length * 3 + lines.length;
}

/**
 * Renders an ImageBitmap onto an offscreen canvas with optional rotation (0/90/270 deg),
 * high-resolution scaling (up to 2400px so 7-9pt Swiss Permis fields stay sharp),
 * and non-destructive grayscale + gentle contrast enhancement.
 */
function renderBitmapToOcrCanvas(
  bitmap: ImageBitmap,
  rotationDeg: 0 | 90 | 270
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;

  const maxDim = 2400;
  const minTargetDim = 1600;
  const longest = Math.max(bitmap.width, bitmap.height);
  let scale = 1;
  if (longest > maxDim) {
    scale = maxDim / longest;
  } else if (longest < minTargetDim) {
    scale = Math.min(2.4, minTargetDim / longest);
  }
  const drawW = Math.max(1, Math.round(bitmap.width * scale));
  const drawH = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = rotationDeg === 0 ? drawW : drawH;
  canvas.height = rotationDeg === 0 ? drawH : drawW;

  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // Mild grayscale + contrast preserves faint grey labels on watermarked security paper
  ctx.filter = 'grayscale(100%) contrast(128%)';

  ctx.save();
  if (rotationDeg === 90) {
    ctx.translate(canvas.width, 0);
    ctx.rotate(Math.PI / 2);
  } else if (rotationDeg === 270) {
    ctx.translate(0, canvas.height);
    ctx.rotate(-Math.PI / 2);
  }
  ctx.drawImage(bitmap, 0, 0, drawW, drawH);
  ctx.restore();
  return canvas;
}

async function decodeBitmapWithExif(blob: Blob): Promise<ImageBitmap | null> {
  if (typeof createImageBitmap !== 'function') return null;
  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    try {
      return await createImageBitmap(blob);
    } catch {
      return null;
    }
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
  const worker = await getOfflineTesseractWorker();
  const bitmap = await decodeBitmapWithExif(blob);

  if (!bitmap) {
    const fallbackRes = await worker.recognize(blob);
    return (fallbackRes.data.text ?? '').trim();
  }

  try {
    const uprightCanvas = renderBitmapToOcrCanvas(bitmap, 0);
    const firstRes = await worker.recognize(uprightCanvas ?? blob);
    let bestText = (firstRes.data.text ?? '').trim();
    let bestScore = scoreOcrLegibility(bestText);

    // If upright OCR yielded weak/garbled output (common on sideways smartphone photos of registration cards),
    // automatically test 90° and 270° rotations and keep the most legible orientation.
    if (bestScore < 35) {
      for (const deg of [90, 270] as const) {
        const rotatedCanvas = renderBitmapToOcrCanvas(bitmap, deg);
        if (!rotatedCanvas) continue;
        const rotRes = await worker.recognize(rotatedCanvas);
        const rotText = (rotRes.data.text ?? '').trim();
        const rotScore = scoreOcrLegibility(rotText);
        if (rotScore > bestScore) {
          bestScore = rotScore;
          bestText = rotText;
        }
        if (bestScore >= 55) break;
      }
    }

    return bestText;
  } finally {
    bitmap.close();
  }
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
