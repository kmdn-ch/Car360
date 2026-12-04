import { findInsurerPresetByName } from '../domain/presets/insurers';
import { findLenderPresetByName } from '../domain/presets/lenders';
import type {
  CountryCode,
  DocumentKind,
  FinancingContractExtraction,
  InsurancePolicyExtraction,
  MaintenanceInvoiceExtraction,
  VehicleRegistrationExtraction,
  WarrantyExtraction,
} from '../domain/schemas';
import { parseFinancingContract } from './parsers/financingParser';
import { parseInsurancePolicy } from './parsers/insuranceParser';
import {
  parseMaintenanceInvoice,
  parseWarrantyCertificate,
} from './parsers/maintenanceParser';
import {
  countRecognizedRegistrationCodes,
  parseVehicleRegistration,
} from './parsers/registrationParser';
import { computeDocumentKindKeywordScores } from './primitives';
import type { DocumentOcrResult } from './types';

export type ClassifiableDocumentKind = Exclude<DocumentKind, 'other'>;

export interface TemplateAssumptionScore {
  kind: ClassifiableDocumentKind;
  score: number;
  matchedFieldsCount: number;
  probabilityPct: number;
}

export interface AssumptionClassificationResult {
  bestKind: DocumentKind;
  confidence: number; // 0..1
  scores: TemplateAssumptionScore[];
  payloads: {
    vehicle_registration: VehicleRegistrationExtraction;
    insurance_policy: InsurancePolicyExtraction;
    financing_contract: FinancingContractExtraction;
    warranty_certificate: WarrantyExtraction;
    maintenance_invoice: MaintenanceInvoiceExtraction;
  };
}

function computeFilenamePriors(
  filename?: string
): Record<ClassifiableDocumentKind, number> {
  const priors: Record<ClassifiableDocumentKind, number> = {
    vehicle_registration: 0,
    insurance_policy: 0,
    financing_contract: 0,
    warranty_certificate: 0,
    maintenance_invoice: 0,
  };
  if (!filename) return priors;
  const norm = filename
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[._-]+/g, ' ');

  if (
    /\b(?:carte\s+grise|permis\s+(?:de\s+)?circulation|fahrzeugausweis|immatriculation|libretto)\b/.test(
      norm
    )
  ) {
    priors.vehicle_registration += 20;
  }
  if (
    /\b(?:assurance|police|casco|eti|tcs|smile|axa|mobiliere|baloise|vaudoise|helvetia|zurich|allianz|generali|maif|macif)\b/.test(
      norm
    )
  ) {
    priors.insurance_policy += 16;
  }
  if (
    /\b(?:leasing|credit|financement|amortissement|echeancier|cembra|amag|multilease|bank\s*now|gowago)\b/.test(
      norm
    )
  ) {
    priors.financing_contract += 16;
  }
  if (/\b(?:garantie|warranty|extension\s+garantie)\b/.test(norm)) {
    priors.warranty_certificate += 18;
  }
  if (
    /\b(?:facture|invoice|rechnung|entretien|service|vidange|garage|pneus)\b/.test(
      norm
    )
  ) {
    priors.maintenance_invoice += 16;
  }
  return priors;
}

function scoreRegistrationAssumption(p: VehicleRegistrationExtraction): {
  score: number;
  matchedFieldsCount: number;
} {
  let score = 0;
  let count = 0;

  const add = (present: boolean, weight: number) => {
    if (present) {
      score += weight;
      count += 1;
    }
  };

  add(Boolean(p.vin.value), 32);
  add(Boolean(p.registrationSerial.value), 26);
  add(Boolean(p.plateNumber.value), 14);
  add(Boolean(p.make.value), 12);
  add(Boolean(p.model.value), 8);
  add(Boolean(p.vehicleType.value), 12);
  add(p.displacementCc.value !== null, 18);
  add(p.grossWeightKg.value !== null, 18);
  add(p.seatsCount.value !== null, 12);
  add(Boolean(p.firstRegistrationDate.value), 16);
  add(Boolean(p.lastInspectionDate.value), 14);
  add(p.powerKw.value !== null, 12);
  add(Boolean(p.color.value), 7);
  add(Boolean(p.fuelType.value), 6);

  // High-field-density assumption bonus (e.g. 5..9+ registration fields -> high certainty even without a title!)
  if (count >= 8) score += 36;
  else if (count >= 6) score += 24;
  else if (count >= 4) score += 14;

  return { score, matchedFieldsCount: count };
}

function scoreInsuranceAssumption(
  p: InsurancePolicyExtraction,
  countryCode?: CountryCode
): { score: number; matchedFieldsCount: number } {
  let score = 0;
  let count = 0;

  if (p.policyNumber.value) {
    score += 24;
    count += 1;
  }
  if (p.coverages.length > 0) {
    score += Math.min(p.coverages.length, 4) * 16;
    count += 1;
  }
  if (p.insurerName.value) {
    const matchedPreset = findInsurerPresetByName(
      p.insurerName.value,
      countryCode
    );
    score += matchedPreset ? 28 : 16;
    count += 1;
  }
  if (p.annualPremium.value !== null || p.monthlyPremium.value !== null) {
    score += 14;
    count += 1;
  }
  if (p.startDate.value) {
    score += 8;
    count += 1;
  }
  if (p.endDate.value) {
    score += 6;
    count += 1;
  }
  if (
    p.emergencyPhoneLocal.value ||
    p.emergencyPhoneAbroad.value ||
    p.claimsProcedure.value
  ) {
    score += 14;
    count += 1;
  }
  if (p.greenCardCode.value) {
    score += 18;
    count += 1;
  }
  if (p.cgaVersion.value) {
    score += 14;
    count += 1;
  }

  // Signature assumption: Policy number + claims/accident coverages -> strong insurance contract signal
  if (p.policyNumber.value && p.coverages.length >= 1) {
    score += 24;
  }
  if (p.coverages.length >= 2) {
    score += 14;
  }

  return { score, matchedFieldsCount: count };
}

function scoreWarrantyAssumption(
  p: WarrantyExtraction,
  keywordScore: number
): { score: number; matchedFieldsCount: number } {
  let score = 0;
  let count = 0;

  if (p.category.value && p.category.value !== 'other') {
    score += 24;
    count += 1;
  }
  if (p.policyNumber.value) {
    score += 18;
    count += 1;
  }
  if (p.coverageSummary.value) {
    score += 22;
    count += 1;
  }
  if (p.startDate.value) {
    score += 10;
    count += 1;
  }
  if (p.endDate.value) {
    score += 10;
    count += 1;
  }
  if (p.maxKm.value !== null) {
    score += 20;
    count += 1;
  }
  if (p.claimsPhone.value || p.claimsProcedure.value) {
    score += 14;
    count += 1;
  }
  if (p.provider.value) {
    score += 10;
    count += 1;
  }

  // Only grant warranty combo bonus when actual warranty keywords/category exist (prevents generic contracts from masquerading as warranties)
  if (
    (keywordScore >= 4 || (p.category.value && p.category.value !== 'other')) &&
    (p.policyNumber.value || p.coverageSummary.value || p.maxKm.value !== null)
  ) {
    score += 24;
  }

  return { score, matchedFieldsCount: count };
}

function scoreFinancingAssumption(
  p: FinancingContractExtraction,
  countryCode?: CountryCode
): { score: number; matchedFieldsCount: number } {
  let score = 0;
  let count = 0;

  if (p.amortizationSchedule.rows.length >= 3) {
    score += 58;
    count += 2;
  }
  if (p.residualValue.value !== null) {
    score += 28;
    count += 1;
  }
  if (p.monthlyPayment.value !== null) {
    score += 14;
    count += 1;
  }
  if (p.durationMonths.value !== null) {
    score += 14;
    count += 1;
  }
  if (p.monthlyPayment.value !== null && p.durationMonths.value !== null) {
    score += 12;
  }
  if (p.annualKmAllowance.value !== null || p.excessKmFee.value !== null) {
    score += 20;
    count += 1;
  }
  if (p.lenderName.value) {
    const matchedPreset = findLenderPresetByName(p.lenderName.value, countryCode);
    score += matchedPreset ? 26 : 14;
    count += 1;
  }
  if (p.nominalRatePct.value !== null || p.effectiveRatePct.value !== null) {
    score += 18;
    count += 1;
  }
  if (p.contractNumber.value) {
    score += 10;
    count += 1;
  }
  if (p.netVehiclePrice.value !== null) {
    score += 12;
    count += 1;
  }

  return { score, matchedFieldsCount: count };
}

function scoreMaintenanceAssumption(
  p: MaintenanceInvoiceExtraction,
  keywordScore: number
): { score: number; matchedFieldsCount: number } {
  let score = 0;
  let count = 0;

  if (p.totalAmount.value !== null) {
    score += 18;
    count += 1;
  }
  if (p.odometerKm.value !== null) {
    score += 16;
    count += 1;
  }
  if (p.lineItems.value && p.lineItems.value.length > 0) {
    score += 14;
    count += 1;
  }
  if (p.providerName.value) {
    score += 14;
    count += 1;
  }
  if (p.date.value) {
    score += 8;
    count += 1;
  }
  if (p.category.value && p.category.value !== 'other') {
    score += 16;
    count += 1;
  }

  // Prevent a generic non-invoice document with a random bullet or date from scoring high as a maintenance invoice
  if (keywordScore === 0 && p.totalAmount.value === null) {
    score = Math.round(score * 0.4);
  }

  return { score, matchedFieldsCount: count };
}

/**
 * Assumption-based multi-template document classifier:
 * Runs all 5 fast deterministic template parsers and ranks each document kind by
 * actual extracted field evidence + keyword/filename priors.
 *
 * Examples:
 * - 6..10 vehicle registration fields detected (even with zero header text!) -> high probability `vehicle_registration`
 * - Policy number + auto/claims coverages detected -> high probability `insurance_policy`
 * - Warranty terms + coverage + start/end/maxKm -> high probability `warranty_certificate`
 * - Amortization rows / residual value / monthly leasing -> high probability `financing_contract`
 */
export function classifyDocumentByTemplateAssumptions(params: {
  ocrResult: DocumentOcrResult;
  countryCode?: CountryCode;
  filename?: string;
  knownPlateNumber?: string;
}): AssumptionClassificationResult {
  const { ocrResult, countryCode, filename, knownPlateNumber } = params;
  const combinedText = ocrResult.pages.map((p) => p.rawText).join('\n');
  const kwScores = computeDocumentKindKeywordScores(combinedText);
  const filePriors = computeFilenamePriors(filename);

  const regPayload = parseVehicleRegistration(ocrResult);
  const insPayload = parseInsurancePolicy(ocrResult, {
    countryCode,
    filename,
    knownPlateNumber,
  });
  const finPayload = parseFinancingContract(ocrResult, {
    countryCode,
    filename,
    knownPlateNumber,
  });
  const warPayload = parseWarrantyCertificate(ocrResult, {
    countryCode,
    filename,
    knownPlateNumber,
  });
  const mntPayload = parseMaintenanceInvoice(ocrResult);

  const regEval = scoreRegistrationAssumption(regPayload);
  const recognizedRegCodes = countRecognizedRegistrationCodes(ocrResult);
  const regCodeBonus =
    recognizedRegCodes >= 8
      ? 42
      : recognizedRegCodes >= 6
        ? 30
        : recognizedRegCodes >= 4
          ? 18
          : 0;
  const insEval = scoreInsuranceAssumption(insPayload, countryCode);
  const finEval = scoreFinancingAssumption(finPayload, countryCode);
  const warEval = scoreWarrantyAssumption(warPayload, kwScores.warranty_certificate);
  const mntEval = scoreMaintenanceAssumption(
    mntPayload,
    kwScores.maintenance_invoice
  );

  // Cross-template disambiguation guards
  let insAdjustment = 0;
  let finAdjustment = 0;
  let regAdjustment = 0;

  // 1. Insurance on a leased car mentions "leasing" without residual value or schedule -> insurance wins
  const hasCoreFinancingData =
    finPayload.amortizationSchedule.rows.length >= 3 ||
    finPayload.residualValue.value !== null ||
    finPayload.nominalRatePct.value !== null ||
    finPayload.effectiveRatePct.value !== null;
  if (insPayload.coverages.length >= 2 && !hasCoreFinancingData) {
    insAdjustment += 20;
  }

  // 2. Pure warranty certificate with strong warranty keywords and NO auto liability/casco/glass coverages -> warranty wins
  const hasCoreAutoInsuranceCov = insPayload.coverages.some((c) =>
    ['liability', 'full_casco', 'partial_casco', 'glass', 'parking_damage'].includes(
      c.category
    )
  );
  if (kwScores.warranty_certificate >= 6 && !hasCoreAutoInsuranceCov) {
    insAdjustment -= 24;
  }

  // 3. An insurance policy or leasing contract may mention a plate + VIN + car make,
  //    but does NOT have Swiss matricule / gross weight / seats / inspection date.
  const hasRegistrationExclusiveFields =
    Boolean(regPayload.registrationSerial.value) ||
    regPayload.grossWeightKg.value !== null ||
    regPayload.seatsCount.value !== null ||
    regPayload.displacementCc.value !== null ||
    Boolean(regPayload.lastInspectionDate.value);
  if (
    !hasRegistrationExclusiveFields &&
    (insPayload.coverages.length >= 2 || hasCoreFinancingData)
  ) {
    regAdjustment -= 20;
  }
  if (finPayload.amortizationSchedule.rows.length >= 4) {
    finAdjustment += 25;
  }

  const rawCandidates: {
    kind: ClassifiableDocumentKind;
    score: number;
    matchedFieldsCount: number;
  }[] = [
    {
      kind: 'vehicle_registration',
      score: Math.max(
        0,
        regEval.score +
          regCodeBonus +
          kwScores.vehicle_registration * 3 +
          filePriors.vehicle_registration +
          regAdjustment
      ),
      matchedFieldsCount: regEval.matchedFieldsCount,
    },
    {
      kind: 'insurance_policy',
      score: Math.max(
        0,
        insEval.score +
          kwScores.insurance_policy * 3 +
          filePriors.insurance_policy +
          insAdjustment
      ),
      matchedFieldsCount: insEval.matchedFieldsCount,
    },
    {
      kind: 'financing_contract',
      score: Math.max(
        0,
        finEval.score +
          kwScores.financing_contract * 3 +
          filePriors.financing_contract +
          finAdjustment
      ),
      matchedFieldsCount: finEval.matchedFieldsCount,
    },
    {
      kind: 'warranty_certificate',
      score: Math.max(
        0,
        warEval.score +
          kwScores.warranty_certificate * 3 +
          filePriors.warranty_certificate
      ),
      matchedFieldsCount: warEval.matchedFieldsCount,
    },
    {
      kind: 'maintenance_invoice',
      score: Math.max(
        0,
        mntEval.score +
          kwScores.maintenance_invoice * 3 +
          filePriors.maintenance_invoice
      ),
      matchedFieldsCount: mntEval.matchedFieldsCount,
    },
  ];

  rawCandidates.sort((a, b) => b.score - a.score);
  const totalPositiveScore = rawCandidates.reduce((sum, c) => sum + c.score, 0);

  const scores: TemplateAssumptionScore[] = rawCandidates.map((c) => ({
    kind: c.kind,
    score: c.score,
    matchedFieldsCount: c.matchedFieldsCount,
    probabilityPct:
      totalPositiveScore > 0
        ? Math.round((c.score / totalPositiveScore) * 100)
        : 0,
  }));

  const top = scores[0];
  const second = scores[1];

  if (!top || top.score < 16) {
    return {
      bestKind: 'other',
      confidence: 0.25,
      scores,
      payloads: {
        vehicle_registration: regPayload,
        insurance_policy: insPayload,
        financing_contract: finPayload,
        warranty_certificate: warPayload,
        maintenance_invoice: mntPayload,
      },
    };
  }

  const marginRatio =
    top.score + (second?.score ?? 0) > 0
      ? top.score / (top.score + (second?.score ?? 0))
      : 1;
  const strength = Math.min(1, top.score / 85);
  const confidence = Math.round(
    Math.min(0.99, Math.max(0.45, marginRatio * 0.65 + strength * 0.35)) * 100
  ) / 100;

  return {
    bestKind: top.kind,
    confidence,
    scores,
    payloads: {
      vehicle_registration: regPayload,
      insurance_policy: insPayload,
      financing_contract: finPayload,
      warranty_certificate: warPayload,
      maintenance_invoice: mntPayload,
    },
  };
}
