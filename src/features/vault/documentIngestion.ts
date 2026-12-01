import type { DocumentKind, VaultDocumentMeta } from '../../domain/schemas';
import {
  ExtractionPipeline,
  HybridSlmIntelligenceEngine,
  buildOcrResultFromPages,
  type AnyExtractionEnvelope,
} from '../../intelligence';
import {
  CapacitorLocalSlmRuntime,
  recognizeImageLocally,
} from '../../native';
import type { EncryptedDocumentVault } from '../../storage';
import { readFileAsBytes } from '../../shared/utils/files';
import { createId } from '../../shared/utils/format';

export interface IngestedDocumentResult {
  meta: VaultDocumentMeta;
  envelope: AnyExtractionEnvelope | null;
  needsOcr: boolean;
}

const nativeSlmEngine = new HybridSlmIntelligenceEngine(
  new CapacitorLocalSlmRuntime()
);
const sharedPipeline = new ExtractionPipeline([nativeSlmEngine]);

export async function ingestAndAnalyzeFile(params: {
  file: File;
  vehicleId: string;
  vault: EncryptedDocumentVault;
  hintKind?: DocumentKind;
}): Promise<IngestedDocumentResult> {
  const { file, vehicleId, vault, hintKind } = params;
  const documentId = createId('doc');
  const nowIso = new Date().toISOString();
  const bytes = await readFileAsBytes(file);
  const mimeType = file.type || 'application/octet-stream';

  const { sha256, sizeBytes } = await vault.putDocument(
    documentId,
    bytes,
    mimeType
  );

  const lowerName = file.name.toLowerCase();
  const isPdf = mimeType === 'application/pdf' || lowerName.endsWith('.pdf');
  const isText = mimeType.startsWith('text/') || lowerName.endsWith('.txt');
  const isImage =
    mimeType.startsWith('image/') ||
    /\.(jpe?g|png|webp|heic)$/i.test(lowerName);

  let envelope: AnyExtractionEnvelope | null = null;
  let needsOcr = false;
  let detectedKind: DocumentKind = hintKind ?? 'other';
  let extractionStatus: VaultDocumentMeta['extractionStatus'] = 'manual_only';

  try {
    if (isPdf) {
      const analysis = await sharedPipeline.analyzePdfBytes({
        documentId,
        pdfBytes: bytes,
        hintKind,
      });
      envelope = analysis.envelope;
      needsOcr = analysis.needsOcr;
      detectedKind = analysis.envelope.detectedKind;
      extractionStatus = 'extracted_pending_review';
    } else if (isText) {
      const rawText = new TextDecoder().decode(bytes);
      const analysis = await sharedPipeline.analyzeOcrResult({
        documentId,
        ocrResult: buildOcrResultFromPages([rawText], 'os_ocr'),
        hintKind,
      });
      envelope = analysis.envelope;
      detectedKind = analysis.envelope.detectedKind;
      extractionStatus = 'extracted_pending_review';
    } else if (isImage) {
      const nativeOcr = await recognizeImageLocally(bytes, mimeType);
      if (nativeOcr) {
        const analysis = await sharedPipeline.analyzeOcrResult({
          documentId,
          ocrResult: nativeOcr,
          hintKind,
        });
        envelope = analysis.envelope;
        detectedKind = analysis.envelope.detectedKind;
        extractionStatus = 'extracted_pending_review';
      } else {
        needsOcr = true;
        extractionStatus = 'manual_only';
      }
    } else {
      needsOcr = true;
      extractionStatus = 'manual_only';
    }
  } catch {
    extractionStatus = 'failed';
  }

  const meta: VaultDocumentMeta = {
    id: documentId,
    vehicleId,
    kind: detectedKind,
    title: file.name.replace(/\.[^.]+$/, '') || file.name,
    originalFilename: file.name,
    mimeType,
    sizeBytes,
    sha256,
    extractionStatus,
    linkedEntityIds: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return { meta, envelope, needsOcr };
}
