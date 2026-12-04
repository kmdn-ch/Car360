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
import { classifyDocumentByTemplateAssumptions } from './assumptionClassifier';
import { parseFinancingContract } from './parsers/financingParser';
import { parseInsurancePolicy } from './parsers/insuranceParser';
import {
  parseMaintenanceInvoice,
  parseWarrantyCertificate,
} from './parsers/maintenanceParser';
import { parseVehicleRegistration } from './parsers/registrationParser';
import { detectDocumentLanguage } from './primitives';
import type {
  AnyExtractionEnvelope,
  DocumentIntelligenceEngine,
  DocumentOcrResult,
} from './types';

/**
 * Always-available Stage 2A deterministic extraction engine (ADR-006).
 * Uses assumption-based multi-template scoring (running all templates and ranking
 * by extracted field density + keyword/filename evidence) so scanned/photo documents
 * without clean titles are still classified accurately with an explicit confidence %.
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
    const extractedAt = new Date().toISOString();
    const warnings = [...ocrResult.warnings];

    const hasExplicitHint = Boolean(hintKind && hintKind !== 'other');
    const assumption = hasExplicitHint
      ? null
      : classifyDocumentByTemplateAssumptions({
          ocrResult,
          countryCode,
          filename,
          knownPlateNumber,
        });

    const detectedKind: DocumentKind = hasExplicitHint
      ? (hintKind as DocumentKind)
      : (assumption?.bestKind ?? 'other');
    const classificationConfidence = hasExplicitHint
      ? 1
      : (assumption?.confidence ?? 0.25);

    switch (detectedKind) {
      case 'vehicle_registration': {
        const payload =
          assumption?.payloads.vehicle_registration ??
          parseVehicleRegistration(ocrResult);
        return createExtractionEnvelopeSchema(
          VehicleRegistrationExtractionSchema
        ).parse({
          schemaVersion: 1,
          documentId,
          detectedKind,
          detectedLanguage,
          engineUsed: this.kind,
          classificationConfidence,
          extractedAt,
          warnings,
          payload,
        });
      }

      case 'insurance_policy': {
        const payload =
          assumption?.payloads.insurance_policy ??
          parseInsurancePolicy(ocrResult, {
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
          classificationConfidence,
          extractedAt,
          warnings,
          payload,
        });
      }

      case 'financing_contract': {
        const payload =
          assumption?.payloads.financing_contract ??
          parseFinancingContract(ocrResult, {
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
          classificationConfidence,
          extractedAt,
          warnings,
          payload,
        });
      }

      case 'warranty_certificate': {
        const payload =
          assumption?.payloads.warranty_certificate ??
          parseWarrantyCertificate(ocrResult, {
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
          classificationConfidence,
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
        const payload =
          assumption?.payloads.maintenance_invoice ??
          parseMaintenanceInvoice(ocrResult);
        return createExtractionEnvelopeSchema(
          MaintenanceInvoiceExtractionSchema
        ).parse({
          schemaVersion: 1,
          documentId,
          detectedKind:
            detectedKind === 'other' ? 'maintenance_invoice' : detectedKind,
          detectedLanguage,
          engineUsed: this.kind,
          classificationConfidence,
          extractedAt,
          warnings,
          payload,
        });
      }
    }
  }
}
