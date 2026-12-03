import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const ocrDir = resolve(rootDir, 'public', 'ocr');
const langDir = resolve(ocrDir, 'lang-data');
const llmDir = resolve(rootDir, 'public', 'llm');

mkdirSync(langDir, { recursive: true });
mkdirSync(llmDir, { recursive: true });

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
  {
    src: resolve(
      rootDir,
      'node_modules/@wllama/wllama/esm/wasm/wllama.wasm'
    ),
    dst: resolve(llmDir, 'wllama.wasm'),
  },
];

for (const { src, dst } of copies) {
  if (!existsSync(src)) {
    throw new Error(`Missing local AI/OCR asset: ${src}`);
  }
  copyFileSync(src, dst);
}

console.log('[sync-ocr-assets] Offline OCR & local LLM WASM assets synced to public/ocr/ and public/llm/');
