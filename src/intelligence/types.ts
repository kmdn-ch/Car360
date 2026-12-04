import type {
  CountryCode,
  DocumentKind,
  FinancingContractExtraction,
  InsurancePolicyExtraction,
  MaintenanceInvoiceExtraction,
  VehicleRegistrationExtraction,
  WarrantyExtraction,
} from '../domain/schemas';

export type ExtractionEngineKind = 'rules_only' | 'os_native_ai' | 'local_slm';

export interface PageTextBlock {
  pageNumber: number;
  rawText: string;
  tables?: string[][][];
}

export interface DocumentOcrResult {
  pages: PageTextBlock[];
  source: 'pdf_native_text' | 'os_ocr' | 'wasm_ocr';
  warnings: string[];
}

export interface ExtractionEnvelope<TPayload> {
  schemaVersion: 1;
  documentId: string;
  detectedKind: DocumentKind;
  detectedLanguage: 'fr' | 'de' | 'it' | 'en' | 'unknown';
  engineUsed: ExtractionEngineKind;
  classificationConfidence?: number;
  extractedAt: string;
  warnings: string[];
  payload: TPayload;
}

export type AnyExtractionEnvelope =
  | ExtractionEnvelope<VehicleRegistrationExtraction>
  | ExtractionEnvelope<InsurancePolicyExtraction>
  | ExtractionEnvelope<FinancingContractExtraction>
  | ExtractionEnvelope<WarrantyExtraction>
  | ExtractionEnvelope<MaintenanceInvoiceExtraction>;

/**
 * Pluggable local-only intelligence contract (ADR-006).
 * Implementations run strictly on-device (deterministic rules, OS-native AI,
 * or opt-in local INT4 SLM) and never perform external inference network calls.
 */
export interface DocumentIntelligenceEngine {
  readonly kind: ExtractionEngineKind;
  isAvailable(): Promise<boolean>;
  extract(params: {
    documentId: string;
    hintKind?: DocumentKind;
    ocrResult: DocumentOcrResult;
    countryCode?: CountryCode;
    filename?: string;
    knownPlateNumber?: string;
  }): Promise<AnyExtractionEnvelope>;
}
