import type { CountryCode, DocumentKind } from '../domain/schemas';
import { runOfflineImageOcr } from './localOcrEngine';
import { extractTextFromPdfBytes } from './pdfExtractor';
import { RulesOnlyIntelligenceEngine } from './rulesEngine';
import type {
  AnyExtractionEnvelope,
  DocumentIntelligenceEngine,
  DocumentOcrResult,
} from './types';

export interface PipelineAnalysisResult {
  envelope: AnyExtractionEnvelope;
  ocrResult: DocumentOcrResult;
  needsOcr: boolean;
  fallbackUsed: boolean;
}

/**
 * Orchestrates Stage 1 (PDF text / OS OCR) -> Stage 2 (preferred local engine
 * with automatic fallback to deterministic RulesOnlyIntelligenceEngine).
 * Stage 3 (human review) is enforced before committing to GarageState.
 */
export class ExtractionPipeline {
  private readonly engines: DocumentIntelligenceEngine[];
  private readonly fallbackEngine: RulesOnlyIntelligenceEngine;

  constructor(engines: DocumentIntelligenceEngine[] = []) {
    this.fallbackEngine = new RulesOnlyIntelligenceEngine();
    this.engines = [...engines, this.fallbackEngine];
  }

  async analyzeOcrResult(params: {
    documentId: string;
    ocrResult: DocumentOcrResult;
    hintKind?: DocumentKind;
    countryCode?: CountryCode;
    filename?: string;
    knownPlateNumber?: string;
    needsOcr?: boolean;
    onProgress?: (stage: string) => void;
  }): Promise<PipelineAnalysisResult> {
    const {
      documentId,
      ocrResult,
      hintKind,
      countryCode,
      filename,
      knownPlateNumber,
      needsOcr = false,
      onProgress,
    } = params;
    let fallbackUsed = false;
    let hadSlmCandidate = false;
    let slmWasAvailable = false;
    const extraWarnings: string[] = [];

    for (let i = 0; i < this.engines.length; i += 1) {
      const engine = this.engines[i];
      if (!engine) continue;

      if (engine.kind === 'local_slm') {
        hadSlmCandidate = true;
      }

      try {
        const available = await engine.isAvailable();
        if (!available) continue;
        if (engine.kind === 'local_slm') {
          slmWasAvailable = true;
        }

        onProgress?.(engine.kind === 'local_slm' ? 'ai' : 'rules');
        const envelope = await engine.extract({
          documentId,
          hintKind,
          ocrResult,
          countryCode,
          filename,
          knownPlateNumber,
        });
        if (engine === this.fallbackEngine) {
          if (hadSlmCandidate && !slmWasAvailable) {
            extraWarnings.push('local_slm_not_installed');
          }
          if (extraWarnings.length > 0) {
            envelope.warnings = Array.from(
              new Set([...envelope.warnings, ...extraWarnings])
            );
          }
        }
        return {
          envelope,
          ocrResult,
          needsOcr,
          fallbackUsed: fallbackUsed || (i > 0 && engine === this.fallbackEngine),
        };
      } catch (err) {
        // Gracefully degrade to next engine (eventually RulesOnlyIntelligenceEngine)
        const isTimeout =
          err instanceof Error &&
          (err.name === 'AbortError' || /abort/i.test(err.message));
        const reason = isTimeout
          ? 'timeout'
          : err instanceof Error
            ? err.message
            : String(err);
        if (engine.kind === 'local_slm') {
          extraWarnings.push(
            isTimeout ? 'local_slm_timeout' : 'local_slm_runtime_error'
          );
        }
        if (typeof console !== 'undefined' && typeof console.warn === 'function') {
          console.warn(
            `[Car360] Local engine "${engine.kind}" failed, falling back:`,
            reason
          );
        }
        fallbackUsed = true;
      }
    }

    const envelope = await this.fallbackEngine.extract({
      documentId,
      hintKind,
      ocrResult,
      countryCode,
      filename,
      knownPlateNumber,
    });
    if (extraWarnings.length > 0) {
      envelope.warnings = Array.from(
        new Set([...envelope.warnings, ...extraWarnings])
      );
    }
    return {
      envelope,
      ocrResult,
      needsOcr,
      fallbackUsed: true,
    };
  }

  async analyzePdfBytes(params: {
    documentId: string;
    pdfBytes: Uint8Array;
    hintKind?: DocumentKind;
    countryCode?: CountryCode;
    filename?: string;
    knownPlateNumber?: string;
    onProgress?: (stage: string) => void;
  }): Promise<PipelineAnalysisResult> {
    const pdfOutput = await extractTextFromPdfBytes(
      params.pdfBytes,
      params.onProgress
    );
    return this.analyzeOcrResult({
      documentId: params.documentId,
      ocrResult: pdfOutput.ocrResult,
      hintKind: params.hintKind,
      countryCode: params.countryCode,
      filename: params.filename,
      knownPlateNumber: params.knownPlateNumber,
      needsOcr: pdfOutput.needsOcr,
      onProgress: params.onProgress,
    });
  }

  async analyzeImageBytes(params: {
    documentId: string;
    imageBytes: Uint8Array;
    mimeType: string;
    hintKind?: DocumentKind;
    countryCode?: CountryCode;
    filename?: string;
    knownPlateNumber?: string;
    onProgress?: (stage: string) => void;
  }): Promise<PipelineAnalysisResult> {
    params.onProgress?.('ocr:1/1');
    const ocrResult = await runOfflineImageOcr(
      params.imageBytes,
      params.mimeType
    );
    const totalChars = ocrResult.pages
      .map((p) => p.rawText.trim())
      .join('').length;
    return this.analyzeOcrResult({
      documentId: params.documentId,
      ocrResult,
      hintKind: params.hintKind,
      countryCode: params.countryCode,
      filename: params.filename,
      knownPlateNumber: params.knownPlateNumber,
      needsOcr: totalChars < 15,
      onProgress: params.onProgress,
    });
  }
}
