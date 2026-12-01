import { z } from 'zod';
import {
  CurrencyCodeSchema,
  IdSchema,
  IsoDateSchema,
  IsoDateTimeSchema,
} from './common';

export const FinancingTypeSchema = z.enum(['leasing', 'loan', 'cash']);
export type FinancingType = z.infer<typeof FinancingTypeSchema>;

export const AmortizationRowSchema = z.object({
  monthIndex: z.number().int().min(1).max(240),
  dueDate: IsoDateSchema.optional(),
  monthlyPayment: z.number().min(0).optional(),
  principalAmount: z.number().min(0).optional(),
  interestAmount: z.number().min(0).optional(),
  remainingBalance: z.number().min(0).optional(),
  earlyBuyoutValue: z.number().min(0).optional(),
  earlyTerminationFactorPct: z.number().min(0).max(200).optional(),
  source: z.enum(['extracted', 'calculated', 'manual']).default('manual'),
});
export type AmortizationRow = z.infer<typeof AmortizationRowSchema>;

export const FinancingContractSchema = z.object({
  id: IdSchema,
  vehicleId: IdSchema,
  type: FinancingTypeSchema,
  lenderName: z.string().max(120).optional(),
  contractNumber: z.string().max(80).optional(),
  lenderPhone: z.string().max(40).optional(),
  lenderEmail: z.string().max(160).optional(),
  lenderPortalUrl: z.string().max(240).optional(),
  dealerName: z.string().max(120).optional(),
  currency: CurrencyCodeSchema,
  signatureDate: IsoDateSchema.optional(),
  startDate: IsoDateSchema,
  endDate: IsoDateSchema.optional(),
  durationMonths: z.number().int().min(1).max(240).optional(),
  netVehiclePrice: z.number().min(0).optional(),
  downPayment: z.number().min(0).default(0),
  securityDeposit: z.number().min(0).default(0),
  monthlyPayment: z.number().min(0).default(0),
  nominalRatePct: z.number().min(0).max(100).optional(),
  effectiveRatePct: z.number().min(0).max(100).optional(),
  residualValue: z.number().min(0).optional(),
  annualKmAllowance: z.number().int().min(0).optional(),
  excessKmFee: z.number().min(0).optional(),
  earlyTerminationFeePct: z.number().min(0).max(100).optional(),
  earlyTerminationFeeMin: z.number().min(0).optional(),
  earlyTerminationNoticeDays: z.number().int().min(0).max(365).optional(),
  damageNotificationThreshold: z.number().min(0).optional(),
  includedOptions: z.array(z.string().max(160)).default([]),
  amortizationSchedule: z.array(AmortizationRowSchema).default([]),
  documentIds: z.array(IdSchema).default([]),
  notes: z.string().max(1000).optional(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type FinancingContract = z.infer<typeof FinancingContractSchema>;
