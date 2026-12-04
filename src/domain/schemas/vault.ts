import { z } from 'zod';
import {
  CurrencyCodeSchema,
  FieldProvenanceSchema,
  IdSchema,
  IsoDateSchema,
  IsoDateTimeSchema,
  createExtractedFieldSchema,
} from './common';
import {
  CoverageCategorySchema,
  PaymentIntervalSchema,
  PolicyRoleSchema,
  WarrantyCategorySchema,
} from './insurance';
import { MaintenanceCategorySchema } from './maintenance';
import { FuelTypeSchema } from './vehicle';

export const DocumentKindSchema = z.enum([
  'vehicle_registration',
  'insurance_policy',
  'financing_contract',
  'warranty_certificate',
  'maintenance_invoice',
  'other',
]);
export type DocumentKind = z.infer<typeof DocumentKindSchema>;

export const ExtractionStatusSchema = z.enum([
  'pending',
  'extracted_pending_review',
  'validated',
  'manual_only',
  'failed',
]);
export type ExtractionStatus = z.infer<typeof ExtractionStatusSchema>;

export const VaultDocumentMetaSchema = z.object({
  id: IdSchema,
  vehicleId: IdSchema,
  kind: DocumentKindSchema,
  title: z.string().min(1).max(200),
  originalFilename: z.string().min(1).max(255),
  mimeType: z.string().min(1).max(120),
  sizeBytes: z.number().int().min(0),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  extractionStatus: ExtractionStatusSchema.default('pending'),
  linkedEntityIds: z.array(IdSchema).default([]),
  notes: z.string().max(500).optional(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type VaultDocumentMeta = z.infer<typeof VaultDocumentMetaSchema>;

export const VehicleRegistrationExtractionSchema = z.object({
  make: createExtractedFieldSchema(z.string()),
  model: createExtractedFieldSchema(z.string()),
  vehicleType: createExtractedFieldSchema(z.string()),
  vin: createExtractedFieldSchema(z.string()),
  plateNumber: createExtractedFieldSchema(z.string()),
  firstRegistrationDate: createExtractedFieldSchema(IsoDateSchema),
  lastInspectionDate: createExtractedFieldSchema(IsoDateSchema),
  registrationSerial: createExtractedFieldSchema(z.string()),
  color: createExtractedFieldSchema(z.string()),
  fuelType: createExtractedFieldSchema(FuelTypeSchema),
  powerKw: createExtractedFieldSchema(z.number()),
  displacementCc: createExtractedFieldSchema(z.number().int()),
  grossWeightKg: createExtractedFieldSchema(z.number().int()),
  seatsCount: createExtractedFieldSchema(z.number().int()),
});
export type VehicleRegistrationExtraction = z.infer<
  typeof VehicleRegistrationExtractionSchema
>;

export const ExtractedCoverageRuleSchema = z.object({
  category: CoverageCategorySchema,
  label: z.string().min(1),
  isCovered: z.boolean(),
  deductibleAmount: z.number().min(0).nullable(),
  limitPerEvent: z.number().min(0).nullable(),
  limitPerYear: z.number().min(0).nullable(),
  bonusProtected: z.boolean().nullable(),
  policeReportRequired: z.boolean().nullable(),
  notes: z.string().optional(),
  confidence: z.number().min(0).max(1),
  provenance: FieldProvenanceSchema.optional(),
});

export const InsurancePolicyExtractionSchema = z.object({
  insurerName: createExtractedFieldSchema(z.string()),
  policyNumber: createExtractedFieldSchema(z.string()),
  policyRole: createExtractedFieldSchema(PolicyRoleSchema),
  greenCardCode: createExtractedFieldSchema(z.string()),
  currency: createExtractedFieldSchema(CurrencyCodeSchema),
  startDate: createExtractedFieldSchema(IsoDateSchema),
  endDate: createExtractedFieldSchema(IsoDateSchema),
  cancellationNoticeDays: createExtractedFieldSchema(z.number().int()),
  annualPremium: createExtractedFieldSchema(z.number()),
  monthlyPremium: createExtractedFieldSchema(z.number()),
  paymentInterval: createExtractedFieldSchema(PaymentIntervalSchema),
  emergencyPhoneLocal: createExtractedFieldSchema(z.string()),
  emergencyPhoneAbroad: createExtractedFieldSchema(z.string()),
  claimsEmail: createExtractedFieldSchema(z.string()),
  claimsProcedure: createExtractedFieldSchema(z.string()),
  cgaVersion: createExtractedFieldSchema(z.string()),
  coverages: z.array(ExtractedCoverageRuleSchema),
  exclusions: createExtractedFieldSchema(z.array(z.string())),
});
export type InsurancePolicyExtraction = z.infer<
  typeof InsurancePolicyExtractionSchema
>;

export const FinancingContractExtractionSchema = z.object({
  financingType: createExtractedFieldSchema(z.enum(['leasing', 'loan'])),
  lenderName: createExtractedFieldSchema(z.string()),
  contractNumber: createExtractedFieldSchema(z.string()),
  lenderPhone: createExtractedFieldSchema(z.string()),
  lenderEmail: createExtractedFieldSchema(z.string()),
  dealerName: createExtractedFieldSchema(z.string()),
  currency: createExtractedFieldSchema(CurrencyCodeSchema),
  signatureDate: createExtractedFieldSchema(IsoDateSchema),
  startDate: createExtractedFieldSchema(IsoDateSchema),
  endDate: createExtractedFieldSchema(IsoDateSchema),
  durationMonths: createExtractedFieldSchema(z.number().int()),
  netVehiclePrice: createExtractedFieldSchema(z.number()),
  downPayment: createExtractedFieldSchema(z.number()),
  securityDeposit: createExtractedFieldSchema(z.number()),
  monthlyPayment: createExtractedFieldSchema(z.number()),
  nominalRatePct: createExtractedFieldSchema(z.number()),
  effectiveRatePct: createExtractedFieldSchema(z.number()),
  residualValue: createExtractedFieldSchema(z.number()),
  annualKmAllowance: createExtractedFieldSchema(z.number().int()),
  excessKmFee: createExtractedFieldSchema(z.number()),
  earlyTerminationNoticeDays: createExtractedFieldSchema(z.number().int()),
  damageNotificationThreshold: createExtractedFieldSchema(z.number()),
  includedOptions: createExtractedFieldSchema(z.array(z.string())),
  amortizationSchedule: z.object({
    rows: z.array(
      z.object({
        monthIndex: z.number().int().min(1),
        dueDate: IsoDateSchema.optional(),
        monthlyPayment: z.number().min(0).optional(),
        principalAmount: z.number().min(0).optional(),
        interestAmount: z.number().min(0).optional(),
        remainingBalance: z.number().min(0).optional(),
        earlyBuyoutValue: z.number().min(0).optional(),
        earlyTerminationFactorPct: z.number().min(0).optional(),
      })
    ),
    confidence: z.number().min(0).max(1),
    provenance: FieldProvenanceSchema.optional(),
  }),
});
export type FinancingContractExtraction = z.infer<
  typeof FinancingContractExtractionSchema
>;

export const WarrantyExtractionSchema = z.object({
  title: createExtractedFieldSchema(z.string()),
  provider: createExtractedFieldSchema(z.string()),
  policyNumber: createExtractedFieldSchema(z.string()),
  category: createExtractedFieldSchema(WarrantyCategorySchema),
  startDate: createExtractedFieldSchema(IsoDateSchema),
  endDate: createExtractedFieldSchema(IsoDateSchema),
  maxKm: createExtractedFieldSchema(z.number().int()),
  coverageSummary: createExtractedFieldSchema(z.string()),
  claimsPhone: createExtractedFieldSchema(z.string()),
  claimsEmail: createExtractedFieldSchema(z.string()),
  claimsProcedure: createExtractedFieldSchema(z.string()),
});
export type WarrantyExtraction = z.infer<typeof WarrantyExtractionSchema>;

export const MaintenanceInvoiceExtractionSchema = z.object({
  date: createExtractedFieldSchema(IsoDateSchema),
  odometerKm: createExtractedFieldSchema(z.number().int()),
  providerName: createExtractedFieldSchema(z.string()),
  category: createExtractedFieldSchema(MaintenanceCategorySchema),
  title: createExtractedFieldSchema(z.string()),
  totalAmount: createExtractedFieldSchema(z.number()),
  currency: createExtractedFieldSchema(CurrencyCodeSchema),
  lineItems: createExtractedFieldSchema(z.array(z.string())),
});
export type MaintenanceInvoiceExtraction = z.infer<
  typeof MaintenanceInvoiceExtractionSchema
>;

export function createExtractionEnvelopeSchema<T extends z.ZodTypeAny>(
  payloadSchema: T
) {
  return z.object({
    schemaVersion: z.literal(1),
    documentId: IdSchema,
    detectedKind: DocumentKindSchema,
    detectedLanguage: z.enum(['fr', 'de', 'it', 'en', 'unknown']),
    engineUsed: z.enum(['rules_only', 'os_native_ai', 'local_slm']),
    classificationConfidence: z.number().min(0).max(1).optional(),
    extractedAt: IsoDateTimeSchema,
    warnings: z.array(z.string()),
    payload: payloadSchema,
  });
}
