import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const ocrDir = resolve(rootDir, 'public', 'ocr');
const langDir = resolve(ocrDir, 'lang-data');

mkdirSync(langDir, { recursive: true });

const copies = [
  {
    src: resolve(rootDir, 'node_modules/tesseract.js/dist/worker.min.js'),
    dst: resolve(ocrDir, 'worker.min.js'),
  },
  {
    src: resolve(
      rootDir,
      'node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js'
    ),
    dst: resolve(ocrDir, 'tesseract-core-lstm.wasm.js'),
  },
  {
    src: resolve(
      rootDir,
      'node_modules/@tesseract.js-data/fra/4.0.0_best_int/fra.traineddata.gz'
    ),
    dst: resolve(langDir, 'fra.traineddata.gz'),
  },
];

for (const { src, dst } of copies) {
  if (!existsSync(src)) {
    throw new Error(`Missing offline OCR asset: ${src}`);
  }
  copyFileSync(src, dst);
}

console.log('[sync-ocr-assets] Offline OCR assets synced to public/ocr/');
