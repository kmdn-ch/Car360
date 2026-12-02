import type { DocumentKind } from '../domain/schemas';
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
    needsOcr?: boolean;
  }): Promise<PipelineAnalysisResult> {
    const { documentId, ocrResult, hintKind, needsOcr = false } = params;
    let fallbackUsed = false;

    for (let i = 0; i < this.engines.length; i += 1) {
      const engine = this.engines[i];
      if (!engine) continue;

      try {
        const available = await engine.isAvailable();
        if (!available) continue;

        const envelope = await engine.extract({
          documentId,
          hintKind,
          ocrResult,
        });
        return {
          envelope,
          ocrResult,
          needsOcr,
          fallbackUsed: fallbackUsed || (i > 0 && engine === this.fallbackEngine),
        };
      } catch {
        // Gracefully degrade to next engine (eventually RulesOnlyIntelligenceEngine)
        fallbackUsed = true;
      }
    }

    const envelope = await this.fallbackEngine.extract({
      documentId,
      hintKind,
      ocrResult,
    });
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
  }): Promise<PipelineAnalysisResult> {
    const pdfOutput = await extractTextFromPdfBytes(params.pdfBytes);
    return this.analyzeOcrResult({
      documentId: params.documentId,
      ocrResult: pdfOutput.ocrResult,
      hintKind: params.hintKind,
      needsOcr: pdfOutput.needsOcr,
    });
  }

  async analyzeImageBytes(params: {
    documentId: string;
    imageBytes: Uint8Array;
    mimeType: string;
    hintKind?: DocumentKind;
  }): Promise<PipelineAnalysisResult> {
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
      needsOcr: totalChars < 15,
    });
  }
}
