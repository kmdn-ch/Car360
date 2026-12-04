import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { recognizeSingleImageBytesOffline } from './localOcrEngine';
import type { DocumentOcrResult, PageTextBlock } from './types';

interface PositionedItem {
  x: number;
  y: number;
  width: number;
  str: string;
}

interface TextRow {
  y: number;
  cells: string[];
  lineText: string;
}

const Y_ROW_TOLERANCE = 3.5;
const X_COLUMN_GAP = 10;

export function clusterItemsIntoRows(items: PositionedItem[]): TextRow[] {
  if (items.length === 0) return [];

  // PDF coordinates have origin at bottom-left, so higher Y appears higher on page.
  const sorted = [...items].sort((a, b) => {
    if (Math.abs(b.y - a.y) > Y_ROW_TOLERANCE) {
      return b.y - a.y;
    }
    return a.x - b.x;
  });

  const groups: PositionedItem[][] = [];
  for (const item of sorted) {
    const lastGroup = groups[groups.length - 1];
    const anchor = lastGroup?.[0];
    if (lastGroup && anchor && Math.abs(anchor.y - item.y) <= Y_ROW_TOLERANCE) {
      lastGroup.push(item);
    } else {
      groups.push([item]);
    }
  }

  return groups
    .map((group) => {
      group.sort((a, b) => a.x - b.x);
      const cells: string[] = [];
      let currentCell = '';
      let prevEndX: number | null = null;

      for (const item of group) {
        const text = item.str.trim();
        if (!text) continue;
        if (prevEndX !== null && item.x - prevEndX > X_COLUMN_GAP) {
          if (currentCell.trim()) {
            cells.push(currentCell.trim());
          }
          currentCell = text;
        } else {
          currentCell = currentCell ? `${currentCell} ${text}` : text;
        }
        const effectiveWidth =
          item.width > 0 ? item.width : text.length * 4.8;
        prevEndX = item.x + effectiveWidth;
      }
      if (currentCell.trim()) {
        cells.push(currentCell.trim());
      }

      return {
        y: group[0]?.y ?? 0,
        cells,
        lineText: cells.join('  '),
      };
    })
    .filter((row) => row.lineText.length > 0);
}

function extractTablesFromRows(rows: TextRow[]): string[][][] {
  const tables: string[][][] = [];
  let currentTable: string[][] = [];

  for (const row of rows) {
    if (row.cells.length >= 2) {
      currentTable.push(row.cells);
    } else {
      if (currentTable.length >= 2) {
        tables.push(currentTable);
      }
      currentTable = [];
    }
  }
  if (currentTable.length >= 2) {
    tables.push(currentTable);
  }
  return tables;
}

export interface PdfExtractionOutput {
  ocrResult: DocumentOcrResult;
  needsOcr: boolean;
  pageCount: number;
}

const MAX_OCR_SCANNED_PAGES = 5;

async function renderPdfPageToPngBytes(
  page: {
    getViewport: (opts: { scale: number }) => { width: number; height: number };
    render: (opts: {
      canvasContext: CanvasRenderingContext2D;
      viewport: { width: number; height: number };
      canvas: HTMLCanvasElement;
    }) => { promise: Promise<void> };
  },
  scale = 2.0
): Promise<Uint8Array | null> {
  if (typeof document === 'undefined') return null;
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({ canvasContext: ctx, viewport, canvas }).promise;

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((b) => resolve(b), 'image/png');
  });
  if (!blob) return null;
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Stage 1 offline native PDF text & layout table extractor using Mozilla pdfjs-dist,
 * with automatic local offline OCR fallback for scanned / image-only PDF pages.
 * Never loads external CDN resources or executes remote fetches.
 */
export async function extractTextFromPdfBytes(
  pdfBytes: Uint8Array,
  onProgress?: (stage: string) => void
): Promise<PdfExtractionOutput> {
  onProgress?.('pdf');
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');

  if (
    typeof window !== 'undefined' &&
    typeof Worker !== 'undefined' &&
    !pdfjs.GlobalWorkerOptions.workerSrc
  ) {
    pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  }

  const dataCopy = new Uint8Array(pdfBytes.byteLength);
  dataCopy.set(pdfBytes);

  const loadingTask = pdfjs.getDocument({
    data: dataCopy,
    useWorkerFetch: false,
    disableFontFace: true,
    useSystemFonts: false,
  });

  const doc = await loadingTask.promise;
  const pages: PageTextBlock[] = [];
  const warnings: string[] = [];
  let emptyTextPages = 0;
  let ocrPagesRun = 0;
  let usedOcr = false;

  try {
    for (let pageNum = 1; pageNum <= doc.numPages; pageNum += 1) {
      const page = await doc.getPage(pageNum);
      const textContent = await page.getTextContent();

      const positioned: PositionedItem[] = [];
      for (const rawItem of textContent.items) {
        if ('str' in rawItem && typeof rawItem.str === 'string') {
          const transform = rawItem.transform as number[];
          const x = transform[4] ?? 0;
          const y = transform[5] ?? 0;
          const width =
            'width' in rawItem && typeof rawItem.width === 'number'
              ? rawItem.width
              : 0;
          if (rawItem.str.trim().length > 0) {
            positioned.push({ x, y, width, str: rawItem.str });
          }
        }
      }

      const rows = clusterItemsIntoRows(positioned);
      let rawText = rows.map((r) => r.lineText).join('\n');
      const tables = extractTablesFromRows(rows);

      if (rawText.trim().length < 25) {
        if (
          typeof window !== 'undefined' &&
          typeof Worker !== 'undefined' &&
          typeof document !== 'undefined' &&
          ocrPagesRun < MAX_OCR_SCANNED_PAGES
        ) {
          ocrPagesRun += 1;
          onProgress?.(`ocr:${pageNum}/${Math.min(doc.numPages, MAX_OCR_SCANNED_PAGES)}`);
          try {
            const pngBytes = await renderPdfPageToPngBytes(
              page as unknown as Parameters<typeof renderPdfPageToPngBytes>[0],
              2.2
            );
            if (pngBytes) {
              const ocrText = await recognizeSingleImageBytesOffline(
                pngBytes,
                'image/png'
              );
              if (ocrText.trim().length >= 15) {
                rawText = ocrText;
                usedOcr = true;
              }
            }
          } catch {
            // Keep graceful fallback warning below
          }
        }

        if (rawText.trim().length < 25) {
          emptyTextPages += 1;
          warnings.push(`page_${pageNum}_low_text_ocr_recommended`);
        }
      }

      pages.push({
        pageNumber: pageNum,
        rawText,
        tables: tables.length > 0 ? tables : undefined,
      });
    }
  } finally {
    await doc.cleanup();
    await loadingTask.destroy();
  }

  const needsOcr = doc.numPages > 0 && emptyTextPages >= doc.numPages;

  return {
    ocrResult: {
      pages,
      source: usedOcr ? 'wasm_ocr' : 'pdf_native_text',
      warnings,
    },
    needsOcr,
    pageCount: doc.numPages,
  };
}

/**
 * Helper wrapping plain OCR/text pages into DocumentOcrResult cleanly.
 */
export function buildOcrResultFromPages(
  pageTexts: string[],
  source: DocumentOcrResult['source'] = 'os_ocr'
): DocumentOcrResult {
  return {
    pages: pageTexts.map((rawText, idx) => ({
      pageNumber: idx + 1,
      rawText,
    })),
    source,
    warnings: [],
  };
}
