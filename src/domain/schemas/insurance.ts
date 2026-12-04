import { z } from 'zod';
import {
  CurrencyCodeSchema,
  IdSchema,
  IsoDateSchema,
  IsoDateTimeSchema,
} from './common';

export const PolicyRoleSchema = z.enum([
  'primary_auto',
  'complementary',
  'roadside',
  'legal',
  'other',
]);
export type PolicyRole = z.infer<typeof PolicyRoleSchema>;

export const PaymentIntervalSchema = z.enum([
  'monthly',
  'quarterly',
  'semiannual',
  'annual',
]);
export type PaymentInterval = z.infer<typeof PaymentIntervalSchema>;

export const CoverageCategorySchema = z.enum([
  'liability',
  'partial_casco',
  'full_casco',
  'glass',
  'parking_damage',
  'gross_negligence',
  'roadside',
  'legal_protection',
  'tire_rim',
  'key_protection',
  'occupants',
  'personal_items',
  'replacement_car',
  'rental_cdw',
  'other',
]);
export type CoverageCategory = z.infer<typeof CoverageCategorySchema>;

export const CoverageRuleSchema = z.object({
  id: IdSchema,
  category: CoverageCategorySchema,
  label: z.string().min(1).max(160),
  isCovered: z.boolean(),
  deductibleAmount: z.number().min(0).nullable().default(null),
  limitPerEvent: z.number().min(0).nullable().default(null),
  limitPerYear: z.number().min(0).nullable().default(null),
  bonusProtected: z.boolean().nullable().default(null),
  affectsBonus: z.boolean().nullable().default(null),
  policeReportRequired: z.boolean().nullable().default(null),
  preApprovalRequired: z.boolean().nullable().default(null),
  notes: z.string().max(500).optional(),
  sourceDocumentId: IdSchema.optional(),
  sourceQuote: z.string().max(240).optional(),
});
export type CoverageRule = z.infer<typeof CoverageRuleSchema>;

export const PolicyExclusionSchema = z.object({
  id: IdSchema,
  label: z.string().min(1).max(200),
  notes: z.string().max(400).optional(),
  sourceDocumentId: IdSchema.optional(),
});
export type PolicyExclusion = z.infer<typeof PolicyExclusionSchema>;

export const InsurancePolicySchema = z.object({
  id: IdSchema,
  vehicleId: IdSchema,
  insurerName: z.string().min(1).max(120),
  policyNumber: z.string().max(80).optional(),
  policyRole: PolicyRoleSchema,
  greenCardCode: z.string().max(80).optional(),
  excludedCountries: z.array(z.string().max(10)).default([]),
  currency: CurrencyCodeSchema,
  startDate: IsoDateSchema,
  endDate: IsoDateSchema.optional(),
  autoRenew: z.boolean().default(true),
  cancellationNoticeDays: z.number().int().min(0).max(365).optional(),
  annualPremium: z.number().min(0).optional(),
  monthlyPremium: z.number().min(0).optional(),
  paymentInterval: PaymentIntervalSchema.optional(),
  emergencyPhoneLocal: z.string().max(40).optional(),
  emergencyPhoneAbroad: z.string().max(40).optional(),
  claimsPhone: z.string().max(40).optional(),
  claimsEmail: z.string().max(160).optional(),
  claimsProcedure: z.string().max(600).optional(),
  portalUrl: z.string().max(240).optional(),
  cgaVersion: z.string().max(80).optional(),
  coverages: z.array(CoverageRuleSchema).default([]),
  exclusions: z.array(PolicyExclusionSchema).default([]),
  documentIds: z.array(IdSchema).default([]),
  notes: z.string().max(1000).optional(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type InsurancePolicy = z.infer<typeof InsurancePolicySchema>;

export const WarrantyCategorySchema = z.enum([
  'manufacturer',
  'extended',
  'battery',
  'parts',
  'other',
]);
export type WarrantyCategory = z.infer<typeof WarrantyCategorySchema>;

export const WarrantySchema = z.object({
  id: IdSchema,
  vehicleId: IdSchema,
  title: z.string().min(1).max(160),
  provider: z.string().min(1).max(120),
  policyNumber: z.string().max(80).optional(),
  category: WarrantyCategorySchema,
  startDate: IsoDateSchema,
  endDate: IsoDateSchema,
  maxKm: z.number().int().min(0).optional(),
  coverageSummary: z.string().max(600).optional(),
  claimsPhone: z.string().max(40).optional(),
  claimsEmail: z.string().max(160).optional(),
  claimsProcedure: z.string().max(600).optional(),
  notes: z.string().max(600).optional(),
  documentId: IdSchema.optional(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type Warranty = z.infer<typeof WarrantySchema>;
