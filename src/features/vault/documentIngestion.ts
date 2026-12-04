import type {
  CountryCode,
  DocumentKind,
  VaultDocumentMeta,
} from '../../domain/schemas';
import {
  DocumentSecurityError,
  ExtractionPipeline,
  buildOcrResultFromPages,
  validateUploadedFileSecurity,
  type AnyExtractionEnvelope,
  type DocumentOcrResult,
  type FileSecurityRejectionCode,
} from '../../intelligence';
import type { EncryptedDocumentVault } from '../../storage';
import { readFileAsBytes } from '../../shared/utils/files';
import { createId } from '../../shared/utils/format';

export const DOCUMENT_IMPORT_ACCEPT =
  '.pdf,.jpg,.jpeg,.png,.webp,.txt,application/pdf,image/jpeg,image/png,image/webp,text/plain';

export interface IngestedDocumentResult {
  meta: VaultDocumentMeta;
  envelope: AnyExtractionEnvelope | null;
  ocrResult: DocumentOcrResult | null;
  needsOcr: boolean;
  errorMessage?: string;
}

export function getSecurityRejectionI18nKey(
  reasonCode: FileSecurityRejectionCode
): string {
  switch (reasonCode) {
    case 'pdf_active_script':
    case 'embedded_script':
      return 'vault.security.rejectedScript';
    case 'executable_binary':
    case 'dangerous_extension':
    case 'dangerous_mime':
      return 'vault.security.rejectedExecutable';
    case 'magic_mismatch':
      return 'vault.security.rejectedSignature';
    case 'file_too_large':
      return 'vault.security.rejectedTooLarge';
    case 'empty_file':
      return 'vault.security.rejectedEmpty';
    default:
      return 'vault.security.rejectedFormat';
  }
}

const sharedPipeline = new ExtractionPipeline();

async function analyzeBytesInternal(params: {
  documentId: string;
  filename: string;
  mimeType: string;
  bytes: Uint8Array;
  hintKind?: DocumentKind;
  countryCode?: CountryCode;
  knownPlateNumber?: string;
  onProgress?: (stage: string) => void;
}): Promise<{
  envelope: AnyExtractionEnvelope | null;
  ocrResult: DocumentOcrResult | null;
  needsOcr: boolean;
  detectedKind: DocumentKind;
  extractionStatus: VaultDocumentMeta['extractionStatus'];
  errorMessage?: string;
}> {
  const {
    documentId,
    filename,
    mimeType,
    bytes,
    hintKind,
    countryCode,
    knownPlateNumber,
    onProgress,
  } = params;
  const lowerName = filename.toLowerCase();
  const isPdf = mimeType === 'application/pdf' || lowerName.endsWith('.pdf');
  const isText = mimeType.startsWith('text/') || lowerName.endsWith('.txt');
  const isImage =
    mimeType.startsWith('image/') ||
    /\.(jpe?g|png|webp|heic)$/i.test(lowerName);

  try {
    if (isPdf) {
      const analysis = await sharedPipeline.analyzePdfBytes({
        documentId,
        pdfBytes: bytes,
        hintKind,
        countryCode,
        filename,
        knownPlateNumber,
        onProgress,
      });
      return {
        envelope: analysis.envelope,
        ocrResult: analysis.ocrResult,
        needsOcr: analysis.needsOcr,
        detectedKind: analysis.envelope.detectedKind,
        extractionStatus: 'extracted_pending_review',
      };
    }

    if (isText) {
      const rawText = new TextDecoder().decode(bytes);
      const analysis = await sharedPipeline.analyzeOcrResult({
        documentId,
        ocrResult: buildOcrResultFromPages([rawText], 'os_ocr'),
        hintKind,
        countryCode,
        filename,
        knownPlateNumber,
        onProgress,
      });
      return {
        envelope: analysis.envelope,
        ocrResult: analysis.ocrResult,
        needsOcr: false,
        detectedKind: analysis.envelope.detectedKind,
        extractionStatus: 'extracted_pending_review',
      };
    }

    if (isImage) {
      const analysis = await sharedPipeline.analyzeImageBytes({
        documentId,
        imageBytes: bytes,
        mimeType: mimeType || 'image/jpeg',
        hintKind,
        countryCode,
        filename,
        knownPlateNumber,
        onProgress,
      });
      return {
        envelope: analysis.envelope,
        ocrResult: analysis.ocrResult,
        needsOcr: analysis.needsOcr,
        detectedKind: analysis.envelope.detectedKind,
        extractionStatus: 'extracted_pending_review',
      };
    }

    return {
      envelope: null,
      ocrResult: null,
      needsOcr: true,
      detectedKind: hintKind ?? 'other',
      extractionStatus: 'manual_only',
    };
  } catch (err) {
    return {
      envelope: null,
      ocrResult: null,
      needsOcr: true,
      detectedKind: hintKind ?? 'other',
      extractionStatus: 'failed',
      errorMessage: err instanceof Error ? err.message : 'Extraction failed',
    };
  }
}

export async function ingestAndAnalyzeFile(params: {
  file: File;
  vehicleId: string;
  vault: EncryptedDocumentVault;
  hintKind?: DocumentKind;
  countryCode?: CountryCode;
  knownPlateNumber?: string;
  onProgress?: (stage: string) => void;
}): Promise<IngestedDocumentResult> {
  const {
    file,
    vehicleId,
    vault,
    hintKind,
    countryCode,
    knownPlateNumber,
    onProgress,
  } = params;
  const documentId = createId('doc');
  const nowIso = new Date().toISOString();
  const bytes = await readFileAsBytes(file);
  const declaredMime = file.type || 'application/octet-stream';

  // Strict security gate BEFORE storing or parsing anything
  const security = validateUploadedFileSecurity({
    filename: file.name,
    mimeType: declaredMime,
    bytes,
    allowPdf: true,
    allowImages: true,
    allowText: true,
  });
  if (!security.safe) {
    throw new DocumentSecurityError(security.reasonCode, security.detail);
  }

  const mimeType = security.canonicalMimeType;

  const { sha256, sizeBytes } = await vault.putDocument(
    documentId,
    bytes,
    mimeType
  );

  const analyzed = await analyzeBytesInternal({
    documentId,
    filename: file.name,
    mimeType,
    bytes,
    hintKind,
    countryCode,
    knownPlateNumber,
    onProgress,
  });

  const meta: VaultDocumentMeta = {
    id: documentId,
    vehicleId,
    kind: analyzed.detectedKind,
    title: file.name.replace(/\.[^.]+$/, '') || file.name,
    originalFilename: file.name,
    mimeType,
    sizeBytes,
    sha256,
    extractionStatus: analyzed.extractionStatus,
    linkedEntityIds: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return {
    meta,
    envelope: analyzed.envelope,
    ocrResult: analyzed.ocrResult,
    needsOcr: analyzed.needsOcr,
    errorMessage: analyzed.errorMessage,
  };
}

export async function reanalyzeExtractedText(params: {
  documentId: string;
  ocrResult: DocumentOcrResult;
  kind: DocumentKind;
  countryCode?: CountryCode;
  filename?: string;
  knownPlateNumber?: string;
}): Promise<AnyExtractionEnvelope> {
  const res = await sharedPipeline.analyzeOcrResult({
    documentId: params.documentId,
    ocrResult: params.ocrResult,
    hintKind: params.kind,
    countryCode: params.countryCode,
    filename: params.filename,
    knownPlateNumber: params.knownPlateNumber,
  });
  return res.envelope;
}

export async function reanalyzeVaultDocument(params: {
  meta: VaultDocumentMeta;
  vault: EncryptedDocumentVault;
  hintKind?: DocumentKind;
  countryCode?: CountryCode;
  knownPlateNumber?: string;
  onProgress?: (stage: string) => void;
}): Promise<IngestedDocumentResult | null> {
  const decrypted = await params.vault.getDocument(
    params.meta.id,
    params.meta.sha256
  );
  if (!decrypted) return null;

  const security = validateUploadedFileSecurity({
    filename: params.meta.originalFilename,
    mimeType: decrypted.mimeType,
    bytes: decrypted.bytes,
    allowPdf: true,
    allowImages: true,
    allowText: true,
  });
  if (!security.safe) {
    throw new DocumentSecurityError(security.reasonCode, security.detail);
  }

  const analyzed = await analyzeBytesInternal({
    documentId: params.meta.id,
    filename: params.meta.originalFilename,
    mimeType: security.canonicalMimeType,
    bytes: decrypted.bytes,
    hintKind: params.hintKind,
    countryCode: params.countryCode,
    knownPlateNumber: params.knownPlateNumber,
    onProgress: params.onProgress,
  });

  return {
    meta: {
      ...params.meta,
      kind: analyzed.detectedKind,
      extractionStatus: analyzed.extractionStatus,
      updatedAt: new Date().toISOString(),
    },
    envelope: analyzed.envelope,
    ocrResult: analyzed.ocrResult,
    needsOcr: analyzed.needsOcr,
    errorMessage: analyzed.errorMessage,
  };
}
