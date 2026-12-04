import {
  FinancingContractExtractionSchema,
  InsurancePolicyExtractionSchema,
  MaintenanceInvoiceExtractionSchema,
  VehicleRegistrationExtractionSchema,
  WarrantyExtractionSchema,
  createExtractionEnvelopeSchema,
  type CountryCode,
  type DocumentKind,
} from '../domain/schemas';
import { parseFinancingContract } from './parsers/financingParser';
import { parseInsurancePolicy } from './parsers/insuranceParser';
import {
  parseMaintenanceInvoice,
  parseWarrantyCertificate,
} from './parsers/maintenanceParser';
import { parseVehicleRegistration } from './parsers/registrationParser';
import { detectDocumentKind, detectDocumentLanguage } from './primitives';
import type {
  AnyExtractionEnvelope,
  DocumentIntelligenceEngine,
  DocumentOcrResult,
} from './types';

/**
 * Always-available Stage 2A deterministic extraction engine (ADR-006).
 * Runs 100% locally with zero AI model download and zero network usage.
 */
export class RulesOnlyIntelligenceEngine implements DocumentIntelligenceEngine {
  readonly kind = 'rules_only' as const;

  async isAvailable(): Promise<boolean> {
    return true;
  }

  async extract(params: {
    documentId: string;
    hintKind?: DocumentKind;
    ocrResult: DocumentOcrResult;
    countryCode?: CountryCode;
    filename?: string;
    knownPlateNumber?: string;
  }): Promise<AnyExtractionEnvelope> {
    const {
      documentId,
      hintKind,
      ocrResult,
      countryCode,
      filename,
      knownPlateNumber,
    } = params;
    const combinedText = ocrResult.pages.map((p) => p.rawText).join('\n');
    const detectedLanguage = detectDocumentLanguage(combinedText);
    const detectedKind: DocumentKind =
      hintKind && hintKind !== 'other'
        ? hintKind
        : detectDocumentKind(combinedText);
    const extractedAt = new Date().toISOString();
    const warnings = [...ocrResult.warnings];

    switch (detectedKind) {
      case 'vehicle_registration': {
        const payload = parseVehicleRegistration(ocrResult);
        return createExtractionEnvelopeSchema(
          VehicleRegistrationExtractionSchema
        ).parse({
          schemaVersion: 1,
          documentId,
          detectedKind,
          detectedLanguage,
          engineUsed: this.kind,
          extractedAt,
          warnings,
          payload,
        });
      }

      case 'insurance_policy': {
        const payload = parseInsurancePolicy(ocrResult, {
          countryCode,
          filename,
          knownPlateNumber,
        });
        return createExtractionEnvelopeSchema(
          InsurancePolicyExtractionSchema
        ).parse({
          schemaVersion: 1,
          documentId,
          detectedKind,
          detectedLanguage,
          engineUsed: this.kind,
          extractedAt,
          warnings,
          payload,
        });
      }

      case 'financing_contract': {
        const payload = parseFinancingContract(ocrResult, {
          countryCode,
          filename,
          knownPlateNumber,
        });
        return createExtractionEnvelopeSchema(
          FinancingContractExtractionSchema
        ).parse({
          schemaVersion: 1,
          documentId,
          detectedKind,
          detectedLanguage,
          engineUsed: this.kind,
          extractedAt,
          warnings,
          payload,
        });
      }

      case 'warranty_certificate': {
        const payload = parseWarrantyCertificate(ocrResult, {
          countryCode,
          knownPlateNumber,
          filename,
        });
        return createExtractionEnvelopeSchema(WarrantyExtractionSchema).parse({
          schemaVersion: 1,
          documentId,
          detectedKind,
          detectedLanguage,
          engineUsed: this.kind,
          extractedAt,
          warnings,
          payload,
        });
      }

      case 'maintenance_invoice':
      case 'other': {
        if (detectedKind === 'other') {
          warnings.push('document_kind_uncertain_fallback_invoice_parser');
        }
        const payload = parseMaintenanceInvoice(ocrResult);
        return createExtractionEnvelopeSchema(
          MaintenanceInvoiceExtractionSchema
        ).parse({
          schemaVersion: 1,
          documentId,
          detectedKind:
            detectedKind === 'other' ? 'maintenance_invoice' : detectedKind,
          detectedLanguage,
          engineUsed: this.kind,
          extractedAt,
          warnings,
          payload,
        });
      }
    }
  }
}
