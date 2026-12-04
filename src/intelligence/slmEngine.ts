import { z } from 'zod';
import {
  findInsurerPresetByName,
  isValidInsurerName,
} from '../domain/presets/insurers';
import {
  CoverageCategorySchema,
  DocumentKindSchema,
  FinancingContractExtractionSchema,
  FuelTypeSchema,
  InsurancePolicyExtractionSchema,
  MaintenanceCategorySchema,
  MaintenanceInvoiceExtractionSchema,
  VIN_REGEX,
  VehicleRegistrationExtractionSchema,
  WarrantyCategorySchema,
  WarrantyExtractionSchema,
  createExtractionEnvelopeSchema,
  type CountryCode,
  type DocumentKind,
  type FinancingContractExtraction,
  type InsurancePolicyExtraction,
  type MaintenanceInvoiceExtraction,
  type VehicleRegistrationExtraction,
  type WarrantyExtraction,
} from '../domain/schemas';
import { makeField, parseAmount, parseFlexibleDate } from './primitives';
import { RulesOnlyIntelligenceEngine } from './rulesEngine';
import type {
  AnyExtractionEnvelope,
  DocumentIntelligenceEngine,
  DocumentOcrResult,
} from './types';

/**
 * Low-level on-device inference runtime contract.
 * Implemented via WllamaLocalSlmRuntime (in-app llama.cpp WASM) or native Capacitor
 * plugins (Android LiteRT / AICore, iOS Apple Foundation / llama.cpp).
 * Strictly local-only: never invokes external cloud LLM APIs.
 */
export interface LocalSlmRuntime {
  readonly runtimeId: string;
  isReady(): Promise<boolean>;
  generateJson(params: {
    systemPrompt: string;
    userPrompt: string;
    maxTokens: number;
  }): Promise<string>;
}

const optStr = (max = 160) =>
  z
    .preprocess(
      (v) =>
        typeof v === 'string' && v.trim().length > 0
          ? v.trim().slice(0, max)
          : undefined,
      z.string().max(max).optional()
    )
    .catch(undefined);

const optNum = () =>
  z
    .preprocess((v) => {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return v;
      if (typeof v === 'string') {
        const parsed = parseAmount(v);
        return parsed !== null ? parsed : undefined;
      }
      return undefined;
    }, z.number().min(0).optional())
    .catch(undefined);

const optIsoDate = () =>
  z
    .preprocess((v) => {
      if (typeof v !== 'string' || !v.trim()) return undefined;
      return parseFlexibleDate(v) ?? undefined;
    }, z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional())
    .catch(undefined);

const optStringList = (maxItemLen = 160) =>
  z
    .preprocess((v) => {
      if (!Array.isArray(v)) return undefined;
      const cleaned = v
        .filter((x): x is string => typeof x === 'string')
        .map((x) => x.trim().slice(0, maxItemLen))
        .filter((x) => x.length >= 2);
      return cleaned.length > 0 ? cleaned : undefined;
    }, z.array(z.string()).optional())
    .catch(undefined);

function normalizeCoverageCategory(
  raw: unknown
): z.infer<typeof CoverageCategorySchema> | undefined {
  if (typeof raw !== 'string') return undefined;
  const direct = CoverageCategorySchema.safeParse(raw.trim().toLowerCase());
  if (direct.success) return direct.data;
  const s = raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (/responsabilit|\brc\b|liability|haftpflicht/.test(s)) return 'liability';
  if (/collision|compl|vollkasko|tous\s*risques|full/.test(s)) return 'full_casco';
  if (/partiel|teilkasko|partial|incendie|vol|grele/.test(s)) return 'partial_casco';
  if (/glace|pare.?brise|glass|windshield|vetri/.test(s)) return 'glass';
  if (/parc|parking|stationnement/.test(s)) return 'parking_damage';
  if (/negligence|faute\s*grave|gross/.test(s)) return 'gross_negligence';
  if (/assist|depann|roadside|panne/.test(s)) return 'roadside';
  if (/jurid|legal|recht/.test(s)) return 'legal_protection';
  if (/pneu|jante|tire|rim|reifen/.test(s)) return 'tire_rim';
  if (/cle|key|schlussel/.test(s)) return 'key_protection';
  if (/occupant|passager|conducteur/.test(s)) return 'occupants';
  if (/effet|personnel|personal|objet/.test(s)) return 'personal_items';
  if (/remplacement|replacement|pret/.test(s)) return 'replacement_car';
  if (/location|rental|cdw/.test(s)) return 'rental_cdw';
  return 'other';
}

const SlmClassificationSchema = z.object({
  documentKind: DocumentKindSchema.optional().catch(undefined),
});

const SlmCoverageItemSchema = z.object({
  category: z.preprocess(
    normalizeCoverageCategory,
    CoverageCategorySchema
  ),
  label: z.preprocess(
    (v) => (typeof v === 'string' && v.trim().length >= 2 ? v.trim().slice(0, 160) : undefined),
    z.string().min(2).max(160)
  ),
  isCovered: z.preprocess(
    (v) => (typeof v === 'boolean' ? v : v === 'true' || v === 1 ? true : v === 'false' || v === 0 ? false : true),
    z.boolean()
  ),
  deductibleAmount: optNum().nullable().optional().catch(null),
  limitPerEvent: optNum().nullable().optional().catch(null),
  bonusProtected: z.boolean().nullable().optional().catch(null),
  policeReportRequired: z.boolean().nullable().optional().catch(null),
  quote: optStr(200),
});

const SlmInsuranceEnrichmentSchema = z.object({
  insurerName: optStr(120),
  policyNumber: optStr(80),
  startDate: optIsoDate(),
  endDate: optIsoDate(),
  annualPremium: optNum(),
  monthlyPremium: optNum(),
  emergencyPhoneLocal: optStr(40),
  emergencyPhoneAbroad: optStr(40),
  exclusions: optStringList(160),
  additionalCoverages: z
    .preprocess((v) => {
      if (!Array.isArray(v)) return undefined;
      const valid = v
        .map((item) => SlmCoverageItemSchema.safeParse(item))
        .filter((r) => r.success)
        .map((r) => r.data);
      return valid.length > 0 ? valid : undefined;
    }, z.array(SlmCoverageItemSchema).optional())
    .catch(undefined),
});

const SlmScheduleRowSchema = z.object({
  monthIndex: z.coerce.number().int().min(1).max(240),
  dueDate: optIsoDate(),
  monthlyPayment: optNum(),
  remainingBalance: optNum(),
  earlyBuyoutValue: optNum(),
});

const SlmFinancingEnrichmentSchema = z.object({
  financingType: z.enum(['leasing', 'loan']).nullish().catch(undefined),
  lenderName: optStr(120),
  contractNumber: optStr(80),
  dealerName: optStr(120),
  currency: optStr(8),
  startDate: optIsoDate(),
  endDate: optIsoDate(),
  durationMonths: z
    .preprocess((v) => {
      const n = typeof v === 'number' ? v : typeof v === 'string' ? Number.parseInt(v, 10) : NaN;
      return Number.isFinite(n) && n >= 1 && n <= 240 ? Math.round(n) : undefined;
    }, z.number().int().min(1).max(240).optional())
    .catch(undefined),
  netVehiclePrice: optNum(),
  downPayment: optNum(),
  monthlyPayment: optNum(),
  nominalRatePct: optNum(),
  effectiveRatePct: optNum(),
  residualValue: optNum(),
  annualKmAllowance: optNum(),
  excessKmFee: optNum(),
  damageNotificationThreshold: optNum(),
  includedOptions: optStringList(160),
  scheduleRows: z
    .preprocess((v) => {
      if (!Array.isArray(v)) return undefined;
      const valid = v
        .map((row) => SlmScheduleRowSchema.safeParse(row))
        .filter((r) => r.success)
        .map((r) => r.data);
      return valid.length > 0 ? valid : undefined;
    }, z.array(SlmScheduleRowSchema).optional())
    .catch(undefined),
});

const SlmRegistrationEnrichmentSchema = z.object({
  make: optStr(80),
  model: optStr(120),
  plateNumber: optStr(32),
  vin: optStr(32),
  fuelType: FuelTypeSchema.nullish().catch(undefined),
  firstRegistrationDate: optIsoDate(),
  color: optStr(80),
  powerKw: optNum(),
  displacementCc: optNum(),
  registrationSerial: optStr(64),
});

const SlmWarrantyEnrichmentSchema = z.object({
  title: optStr(160),
  provider: optStr(120),
  category: WarrantyCategorySchema.nullish().catch(undefined),
  startDate: optIsoDate(),
  endDate: optIsoDate(),
  maxKm: optNum(),
  coverageSummary: optStr(400),
});

const SlmMaintenanceInvoiceEnrichmentSchema = z.object({
  providerName: optStr(120),
  date: optIsoDate(),
  odometerKm: optNum(),
  totalAmount: optNum(),
  category: MaintenanceCategorySchema.nullish().catch(undefined),
  title: optStr(160),
  lineItems: optStringList(200),
});

const SYSTEM_PROMPT =
  'You are an offline vehicle document analyst. Read French, German, Italian or English documents carefully and return ONLY one valid JSON object matching the requested schema. Omit unknown keys or set them to null. Never invent values absent from the text.';

const HIGH_SIGNAL_LINE_RE =
  /(?:CHF|EUR|Fr\.?|€|\d+[.,]\d{2}|%|\b\d{1,2}[./-]\d{1,2}[./-]\d{4}\b|\b\d{4}-\d{2}-\d{2}\b|leasing|bailleur|mensualit|redevance|loyer|dur[ée]e|r[ée]siduelle|rachat|amortissement|capital|solde|kilom[ée]tr|taux|assureur|police|franchise|casco|glace|parc|sinistre|prime|cotisation|marque|mod[èe]le|ch[âa]ssis|vin|plaque|immatriculation|carburant|puissance|cylindr[ée]e|\bP\.3\b|\bD\.1\b|\bD\.3\b|garantie|facture|total)/i;

/**
 * Packs the highest-signal lines from ALL pages (up to ~4500 chars) so multi-page
 * bank/leasing/insurance PDFs never lose their summary or schedule pages behind
 * boilerplate cover text.
 */
export function selectHighSignalContext(
  ocrResult: DocumentOcrResult,
  maxChars = 4500
): string {
  const full = ocrResult.pages
    .map((p) => `[Page ${p.pageNumber}]\n${p.rawText}`)
    .join('\n\n');
  if (full.length <= maxChars) return full;

  const chunks: string[] = [];
  let total = 0;

  for (const page of ocrResult.pages) {
    const lines = page.rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const headerKeep = page.pageNumber === 1 ? 10 : 3;
    const picked = lines.filter(
      (line, idx) => idx < headerKeep || HIGH_SIGNAL_LINE_RE.test(line)
    );
    if (picked.length === 0) continue;
    const block = `[Page ${page.pageNumber}]\n${picked.join('\n')}`;
    if (total + block.length > maxChars) {
      const remaining = maxChars - total;
      if (remaining > 120) {
        chunks.push(block.slice(0, remaining));
      }
      break;
    }
    chunks.push(block);
    total += block.length + 2;
  }

  return chunks.length > 0 ? chunks.join('\n\n') : full.slice(0, maxChars);
}

export function buildCompactSlmPrompt(
  kind: DocumentKind,
  ocrResult: DocumentOcrResult,
  baseline?: AnyExtractionEnvelope
): { prompt: string; maxTokens: number } {
  switch (kind) {
    case 'insurance_policy': {
      const base = baseline?.payload as InsurancePolicyExtraction | undefined;
      const missingKeys: string[] = [];
      if (!base || shouldFill(base.insurerName)) missingKeys.push('insurerName');
      if (!base || shouldFill(base.policyNumber)) missingKeys.push('policyNumber');
      if (!base || shouldFill(base.startDate)) missingKeys.push('startDate (YYYY-MM-DD)');
      if (!base || shouldFill(base.endDate)) missingKeys.push('endDate (YYYY-MM-DD)');
      if (!base || shouldFill(base.annualPremium)) missingKeys.push('annualPremium (number)');
      if (!base || shouldFill(base.monthlyPremium)) missingKeys.push('monthlyPremium (number)');
      if (!base || shouldFill(base.emergencyPhoneLocal)) missingKeys.push('emergencyPhoneLocal');
      if (!base || shouldFill(base.emergencyPhoneAbroad)) missingKeys.push('emergencyPhoneAbroad');
      const needCovs = !base || base.coverages.length < 2;
      if (needCovs) {
        missingKeys.push(
          'additionalCoverages ([{category: liability|partial_casco|full_casco|glass|parking_damage|gross_negligence|roadside|legal_protection|tire_rim|key_protection|occupants|personal_items|replacement_car|rental_cdw|other, label, isCovered, deductibleAmount}])'
        );
      }
      const keysStr =
        missingKeys.length > 0
          ? missingKeys.join(', ')
          : 'insurerName, policyNumber, exclusions (string[])';
      const text = selectHighSignalContext(ocrResult, needCovs ? 1500 : 1250);
      return {
        prompt: `Extract vehicle insurance fields as compact JSON with ONLY these keys: ${keysStr}.\n\nDocument:\n${text}`,
        maxTokens: needCovs ? 200 : 110,
      };
    }
    case 'financing_contract': {
      const base = baseline?.payload as FinancingContractExtraction | undefined;
      const missingKeys: string[] = [];
      if (!base || shouldFill(base.financingType)) missingKeys.push('financingType ("leasing"|"loan")');
      if (!base || shouldFill(base.lenderName)) missingKeys.push('lenderName');
      if (!base || shouldFill(base.contractNumber)) missingKeys.push('contractNumber');
      if (!base || shouldFill(base.startDate)) missingKeys.push('startDate (YYYY-MM-DD)');
      if (!base || shouldFill(base.endDate)) missingKeys.push('endDate (YYYY-MM-DD)');
      if (!base || shouldFill(base.durationMonths)) missingKeys.push('durationMonths (int)');
      if (!base || shouldFill(base.monthlyPayment)) missingKeys.push('monthlyPayment (number)');
      if (!base || shouldFill(base.residualValue)) missingKeys.push('residualValue (number)');
      if (!base || shouldFill(base.annualKmAllowance)) missingKeys.push('annualKmAllowance (int)');
      if (!base || shouldFill(base.nominalRatePct)) missingKeys.push('nominalRatePct (number)');
      const needRows = !base || base.amortizationSchedule.rows.length < 2;
      if (needRows) {
        missingKeys.push(
          'scheduleRows ([{monthIndex, dueDate, monthlyPayment, remainingBalance, earlyBuyoutValue}] up to 8 rows)'
        );
      }
      const keysStr =
        missingKeys.length > 0
          ? missingKeys.join(', ')
          : 'lenderName, contractNumber, includedOptions (string[])';
      const text = selectHighSignalContext(ocrResult, needRows ? 1600 : 1250);
      return {
        prompt: `Extract leasing or auto loan fields as compact JSON with ONLY these keys: ${keysStr}.\n\nDocument:\n${text}`,
        maxTokens: needRows ? 220 : 110,
      };
    }
    case 'vehicle_registration': {
      const base = baseline?.payload as VehicleRegistrationExtraction | undefined;
      const missingKeys: string[] = [];
      if (!base || shouldFill(base.make)) missingKeys.push('make');
      if (!base || shouldFill(base.model)) missingKeys.push('model');
      if (!base || shouldFill(base.plateNumber)) missingKeys.push('plateNumber');
      if (!base || shouldFill(base.vin)) missingKeys.push('vin (17 chars)');
      if (!base || shouldFill(base.fuelType)) missingKeys.push('fuelType (petrol|diesel|hybrid|phev|ev|lpg|hydrogen|other)');
      if (!base || shouldFill(base.firstRegistrationDate)) missingKeys.push('firstRegistrationDate (YYYY-MM-DD)');
      if (!base || shouldFill(base.powerKw)) missingKeys.push('powerKw (number)');
      const text = selectHighSignalContext(ocrResult, 1150);
      return {
        prompt: `Extract vehicle registration fields as compact JSON with keys: ${missingKeys.join(', ') || 'make, model, plateNumber, vin'}.\n\nDocument:\n${text}`,
        maxTokens: 110,
      };
    }
    case 'warranty_certificate': {
      const text = selectHighSignalContext(ocrResult, 1150);
      return {
        prompt: `Extract warranty fields as compact JSON with keys: title, provider, category (manufacturer|extended|battery|parts|other), startDate (YYYY-MM-DD), endDate (YYYY-MM-DD), maxKm (int).\n\nDocument:\n${text}`,
        maxTokens: 110,
      };
    }
    case 'maintenance_invoice':
    default: {
      const text = selectHighSignalContext(ocrResult, 1150);
      return {
        prompt: `Extract garage invoice fields as compact JSON with keys: providerName, date (YYYY-MM-DD), odometerKm (int), totalAmount (number), category (oil|service|brakes|tires|inspection|repair|accessory|wash_care|other), title.\n\nDocument:\n${text}`,
        maxTokens: 110,
      };
    }
  }
}

export function extractJsonBlock(rawOutput: string): unknown {
  const fenced = rawOutput.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced?.[1] ?? rawOutput).trim();
  const firstBrace = candidate.indexOf('{');
  if (firstBrace === -1) return null;

  const lastBrace = candidate.lastIndexOf('}');
  if (lastBrace > firstBrace) {
    try {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    } catch {
      // Fall through to truncation recovery below
    }
  }

  // Graceful truncation recovery if maxTokens cut off the closing brace/bracket
  const tail = candidate.slice(firstBrace);
  const lastComma = tail.lastIndexOf(',');
  if (lastComma > 0) {
    const trimmed = tail.slice(0, lastComma).replace(/,\s*$/, '');
    const stack: ('{' | '[')[] = [];
    let inString = false;
    let escaped = false;
    let valid = true;
    for (const ch of trimmed) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\' && inString) {
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inString = !inString;
        continue;
      }
      if (inString) continue;
      if (ch === '{' || ch === '[') {
        stack.push(ch);
      } else if (ch === '}') {
        if (stack.pop() !== '{') {
          valid = false;
          break;
        }
      } else if (ch === ']') {
        if (stack.pop() !== '[') {
          valid = false;
          break;
        }
      }
    }
    if (valid && !inString && stack.length > 0) {
      const closing = stack
        .reverse()
        .map((c) => (c === '{' ? '}' : ']'))
        .join('');
      try {
        return JSON.parse(trimmed + closing);
      } catch {
        return null;
      }
    }
  }

  return null;
}

function hasSparseBaseline(envelope: AnyExtractionEnvelope): boolean {
  if (envelope.warnings.includes('document_kind_uncertain_fallback_invoice_parser')) {
    return true;
  }
  if (envelope.detectedKind === 'financing_contract') {
    const p = envelope.payload as FinancingContractExtraction;
    const filled = [
      p.lenderName.value,
      p.monthlyPayment.value,
      p.durationMonths.value,
      p.residualValue.value,
      p.amortizationSchedule.rows.length >= 2 ? 'rows' : null,
    ].filter(Boolean).length;
    return filled < 2;
  }
  if (envelope.detectedKind === 'insurance_policy') {
    const p = envelope.payload as InsurancePolicyExtraction;
    const filled = [
      p.insurerName.value,
      p.policyNumber.value,
      p.annualPremium.value,
      p.coverages.length > 0 ? 'covs' : null,
    ].filter(Boolean).length;
    return filled < 2;
  }
  return false;
}

function shouldFill<T>(field: { value: T | null; confidence: number }): boolean {
  return field.value === null || field.confidence < 0.75;
}

/**
 * Stage 2B Hybrid Local SLM Intelligence Engine (ADR-006 & ADR-012):
 * 1. Runs RulesOnlyIntelligenceEngine first for high-precision numbers, VINs, dates & tables.
 * 2. When document category is uncertain, uses the local AI to classify the document.
 * 3. Calls the local quantized SLM (Wllama GGUF / native) with constrained JSON to extract
 *    all missing or low-confidence fields across all 5 document types.
 * 4. Never overwrites high-confidence (>= 0.85) deterministic numeric/ID fields or tables.
 */
export class HybridSlmIntelligenceEngine implements DocumentIntelligenceEngine {
  readonly kind = 'local_slm' as const;
  private readonly runtime: LocalSlmRuntime;
  private readonly rulesEngine: RulesOnlyIntelligenceEngine;

  constructor(
    runtime: LocalSlmRuntime,
    rulesEngine: RulesOnlyIntelligenceEngine = new RulesOnlyIntelligenceEngine()
  ) {
    this.runtime = runtime;
    this.rulesEngine = rulesEngine;
  }

  async isAvailable(): Promise<boolean> {
    return this.runtime.isReady();
  }

  async extract(params: {
    documentId: string;
    hintKind?: DocumentKind;
    ocrResult: DocumentOcrResult;
    countryCode?: CountryCode;
    filename?: string;
  }): Promise<AnyExtractionEnvelope> {
    let baseline = await this.rulesEngine.extract(params);

    // Step 1: If no hint was provided and deterministic classification was uncertain
    // OR yielded a near-empty baseline (e.g. insurance contract misclassified as leasing),
    // ask the local AI to classify the document before running field extraction.
    if ((!params.hintKind || params.hintKind === 'other') && hasSparseBaseline(baseline)) {
      const sampleText = selectHighSignalContext(params.ocrResult, 1600);
      if (sampleText.trim().length >= 15) {
        try {
          const classJson = await this.runtime.generateJson({
            systemPrompt: SYSTEM_PROMPT,
            userPrompt: `Classify this vehicle document into ONE documentKind: "vehicle_registration" (carte grise / permis de circulation), "insurance_policy" (contrat/police d'assurance auto, casco, responsabilité civile), "financing_contract" (leasing, crédit auto, tableau d'amortissement, valeur de rachat), "warranty_certificate" (garantie), or "maintenance_invoice" (facture garage). Return ONLY {"documentKind": "..."}.\n\nDocument:\n${sampleText}`,
            maxTokens: 48,
          });
          const parsedClass = SlmClassificationSchema.safeParse(
            extractJsonBlock(classJson)
          );
          if (
            parsedClass.success &&
            parsedClass.data.documentKind &&
            parsedClass.data.documentKind !== 'other' &&
            parsedClass.data.documentKind !== baseline.detectedKind
          ) {
            baseline = await this.rulesEngine.extract({
              ...params,
              hintKind: parsedClass.data.documentKind,
            });
          }
        } catch {
          // Keep baseline if classification step fails
        }
      }
    }

    // Fast-path: skip slow local LLM inference when deterministic extraction already
    // captured all key fields cleanly for registrations, invoices or warranties.
    if (baseline.detectedKind === 'vehicle_registration') {
      const p = baseline.payload as VehicleRegistrationExtraction;
      if (
        p.make.value &&
        p.model.value &&
        p.plateNumber.value &&
        p.vin.value &&
        p.fuelType.value
      ) {
        return baseline;
      }
    }
    if (baseline.detectedKind === 'maintenance_invoice') {
      const p = baseline.payload as MaintenanceInvoiceExtraction;
      if (p.title.value && p.date.value && p.totalAmount.value !== null) {
        return baseline;
      }
    }
    if (baseline.detectedKind === 'warranty_certificate') {
      const p = baseline.payload as WarrantyExtraction;
      if (p.title.value && p.endDate.value) {
        return baseline;
      }
    }

    // Step 2: Run targeted structured JSON extraction ONLY for missing/low-confidence fields
    const { prompt, maxTokens } = buildCompactSlmPrompt(
      baseline.detectedKind,
      params.ocrResult,
      baseline
    );
    const rawJson = await this.runtime.generateJson({
      systemPrompt: SYSTEM_PROMPT,
      userPrompt: prompt,
      maxTokens,
    });

    const parsedRaw = extractJsonBlock(rawJson);
    if (!parsedRaw) {
      if (typeof console !== 'undefined' && typeof console.warn === 'function') {
        console.warn(
          `[Car360 AI] Local SLM returned non-JSON output (${rawJson.length} chars); keeping rules baseline`
        );
      }
      return {
        ...baseline,
        warnings: [...baseline.warnings, 'local_slm_invalid_json_ignored'],
      };
    }

    if (baseline.detectedKind === 'insurance_policy') {
      const enrichRes = SlmInsuranceEnrichmentSchema.safeParse(parsedRaw);
      if (!enrichRes.success) {
        return {
          ...baseline,
          warnings: [...baseline.warnings, 'local_slm_schema_mismatch_ignored'],
        };
      }
      const enrich = enrichRes.data;
      const base = structuredClone(
        baseline.payload as InsurancePolicyExtraction
      );

      if (
        enrich.insurerName &&
        isValidInsurerName(enrich.insurerName) &&
        shouldFill(base.insurerName)
      ) {
        const preset = findInsurerPresetByName(
          enrich.insurerName,
          params.countryCode
        );
        base.insurerName = makeField(
          preset ? preset.name : enrich.insurerName,
          preset ? 0.92 : 0.78,
          1,
          undefined,
          'local_slm'
        );
        if (preset) {
          if (shouldFill(base.emergencyPhoneLocal)) {
            base.emergencyPhoneLocal = makeField(
              preset.claimsPhoneLocal,
              0.92,
              1,
              `Numéro sinistres officiel (${preset.name})`,
              'hybrid'
            );
          }
          if (preset.claimsPhoneAbroad && shouldFill(base.emergencyPhoneAbroad)) {
            base.emergencyPhoneAbroad = makeField(
              preset.claimsPhoneAbroad,
              0.92,
              1,
              `Numéro étranger officiel (${preset.name})`,
              'hybrid'
            );
          }
        }
      }
      if (enrich.policyNumber && shouldFill(base.policyNumber)) {
        base.policyNumber = makeField(enrich.policyNumber, 0.78, 1, undefined, 'local_slm');
      }
      if (enrich.startDate && shouldFill(base.startDate)) {
        base.startDate = makeField(enrich.startDate, 0.76, 1, undefined, 'local_slm');
      }
      if (enrich.endDate && shouldFill(base.endDate)) {
        base.endDate = makeField(enrich.endDate, 0.76, 1, undefined, 'local_slm');
      }
      if (enrich.annualPremium !== undefined && shouldFill(base.annualPremium)) {
        base.annualPremium = makeField(enrich.annualPremium, 0.76, 1, undefined, 'local_slm');
      }
      if (enrich.monthlyPremium !== undefined && shouldFill(base.monthlyPremium)) {
        base.monthlyPremium = makeField(enrich.monthlyPremium, 0.76, 1, undefined, 'local_slm');
      }
      if (enrich.emergencyPhoneLocal && shouldFill(base.emergencyPhoneLocal)) {
        base.emergencyPhoneLocal = makeField(
          enrich.emergencyPhoneLocal,
          0.76,
          1,
          undefined,
          'local_slm'
        );
      }
      if (enrich.emergencyPhoneAbroad && shouldFill(base.emergencyPhoneAbroad)) {
        base.emergencyPhoneAbroad = makeField(
          enrich.emergencyPhoneAbroad,
          0.76,
          1,
          undefined,
          'local_slm'
        );
      }

      if (enrich.additionalCoverages?.length) {
        const existingCats = new Set(base.coverages.map((c) => c.category));
        for (const cov of enrich.additionalCoverages) {
          if (existingCats.has(cov.category)) continue;
          existingCats.add(cov.category);
          base.coverages.push({
            category: cov.category,
            label: cov.label,
            isCovered: cov.isCovered,
            deductibleAmount: cov.deductibleAmount ?? null,
            limitPerEvent: cov.limitPerEvent ?? null,
            limitPerYear: null,
            bonusProtected: cov.bonusProtected ?? null,
            policeReportRequired: cov.policeReportRequired ?? null,
            confidence: 0.74,
            provenance: {
              pageNumber: 1,
              quote: cov.quote,
              extractor: 'local_slm',
            },
          });
        }
      }

      if (enrich.exclusions?.length) {
        const mergedExclusions = Array.from(
          new Set([...(base.exclusions.value ?? []), ...enrich.exclusions])
        );
        base.exclusions = makeField(
          mergedExclusions,
          0.76,
          1,
          undefined,
          'hybrid'
        );
      }

      return createExtractionEnvelopeSchema(
        InsurancePolicyExtractionSchema
      ).parse({
        ...baseline,
        engineUsed: 'local_slm',
        payload: base,
      });
    }

    if (baseline.detectedKind === 'financing_contract') {
      const enrichRes = SlmFinancingEnrichmentSchema.safeParse(parsedRaw);
      if (!enrichRes.success) {
        return {
          ...baseline,
          warnings: [...baseline.warnings, 'local_slm_schema_mismatch_ignored'],
        };
      }
      const enrich = enrichRes.data;
      const base = structuredClone(
        baseline.payload as FinancingContractExtraction
      );

      if (enrich.financingType && shouldFill(base.financingType)) {
        base.financingType = makeField(enrich.financingType, 0.8, 1, undefined, 'local_slm');
      }
      if (enrich.lenderName && shouldFill(base.lenderName)) {
        base.lenderName = makeField(enrich.lenderName, 0.78, 1, undefined, 'local_slm');
      }
      if (enrich.contractNumber && shouldFill(base.contractNumber)) {
        base.contractNumber = makeField(enrich.contractNumber, 0.78, 1, undefined, 'local_slm');
      }
      if (enrich.dealerName && shouldFill(base.dealerName)) {
        base.dealerName = makeField(enrich.dealerName, 0.76, 1, undefined, 'local_slm');
      }
      if (enrich.currency && shouldFill(base.currency)) {
        base.currency = makeField(enrich.currency.toUpperCase(), 0.78, 1, undefined, 'local_slm');
      }
      if (enrich.startDate && shouldFill(base.startDate)) {
        base.startDate = makeField(enrich.startDate, 0.78, 1, undefined, 'local_slm');
      }
      if (enrich.endDate && shouldFill(base.endDate)) {
        base.endDate = makeField(enrich.endDate, 0.78, 1, undefined, 'local_slm');
      }
      if (enrich.durationMonths !== undefined && shouldFill(base.durationMonths)) {
        base.durationMonths = makeField(enrich.durationMonths, 0.78, 1, undefined, 'local_slm');
      }
      if (enrich.netVehiclePrice !== undefined && shouldFill(base.netVehiclePrice)) {
        base.netVehiclePrice = makeField(enrich.netVehiclePrice, 0.76, 1, undefined, 'local_slm');
      }
      if (enrich.downPayment !== undefined && shouldFill(base.downPayment)) {
        base.downPayment = makeField(enrich.downPayment, 0.76, 1, undefined, 'local_slm');
      }
      if (enrich.monthlyPayment !== undefined && shouldFill(base.monthlyPayment)) {
        base.monthlyPayment = makeField(enrich.monthlyPayment, 0.78, 1, undefined, 'local_slm');
      }
      if (enrich.nominalRatePct !== undefined && shouldFill(base.nominalRatePct)) {
        base.nominalRatePct = makeField(enrich.nominalRatePct, 0.76, 1, undefined, 'local_slm');
      }
      if (enrich.effectiveRatePct !== undefined && shouldFill(base.effectiveRatePct)) {
        base.effectiveRatePct = makeField(enrich.effectiveRatePct, 0.76, 1, undefined, 'local_slm');
      }
      if (enrich.residualValue !== undefined && shouldFill(base.residualValue)) {
        base.residualValue = makeField(enrich.residualValue, 0.78, 1, undefined, 'local_slm');
      }
      if (enrich.annualKmAllowance !== undefined && shouldFill(base.annualKmAllowance)) {
        base.annualKmAllowance = makeField(
          Math.round(enrich.annualKmAllowance),
          0.78,
          1,
          undefined,
          'local_slm'
        );
      }
      if (enrich.excessKmFee !== undefined && shouldFill(base.excessKmFee)) {
        base.excessKmFee = makeField(enrich.excessKmFee, 0.74, 1, undefined, 'local_slm');
      }
      if (
        enrich.damageNotificationThreshold !== undefined &&
        base.damageNotificationThreshold.value === null
      ) {
        base.damageNotificationThreshold = makeField(
          enrich.damageNotificationThreshold,
          0.74,
          1,
          undefined,
          'local_slm'
        );
      }
      if (enrich.includedOptions?.length) {
        const merged = Array.from(
          new Set([
            ...(base.includedOptions.value ?? []),
            ...enrich.includedOptions,
          ])
        );
        base.includedOptions = makeField(merged, 0.76, 1, undefined, 'hybrid');
      }
      // Fallback schedule rows ONLY when deterministic table parser found < 2 rows
      if (
        base.amortizationSchedule.rows.length < 2 &&
        enrich.scheduleRows &&
        enrich.scheduleRows.length >= 2
      ) {
        base.amortizationSchedule = {
          rows: enrich.scheduleRows.sort((a, b) => a.monthIndex - b.monthIndex),
          confidence: 0.74,
          provenance: {
            pageNumber: 1,
            extractor: 'local_slm',
          },
        };
      }

      return createExtractionEnvelopeSchema(
        FinancingContractExtractionSchema
      ).parse({
        ...baseline,
        engineUsed: 'local_slm',
        payload: base,
      });
    }

    if (baseline.detectedKind === 'vehicle_registration') {
      const enrichRes = SlmRegistrationEnrichmentSchema.safeParse(parsedRaw);
      if (!enrichRes.success) return baseline;
      const enrich = enrichRes.data;
      const base = structuredClone(
        baseline.payload as VehicleRegistrationExtraction
      );

      if (enrich.make && shouldFill(base.make)) {
        base.make = makeField(enrich.make, 0.78, 1, undefined, 'local_slm');
      }
      if (enrich.model && shouldFill(base.model)) {
        base.model = makeField(enrich.model, 0.78, 1, undefined, 'local_slm');
      }
      if (enrich.plateNumber && shouldFill(base.plateNumber)) {
        base.plateNumber = makeField(
          enrich.plateNumber.toUpperCase(),
          0.78,
          1,
          undefined,
          'local_slm'
        );
      }
      if (enrich.vin && shouldFill(base.vin)) {
        const cleanVin = enrich.vin.toUpperCase().replace(/[\s-]/g, '');
        if (VIN_REGEX.test(cleanVin)) {
          base.vin = makeField(cleanVin, 0.8, 1, undefined, 'local_slm');
        }
      }
      if (enrich.fuelType && shouldFill(base.fuelType)) {
        base.fuelType = makeField(enrich.fuelType, 0.78, 1, undefined, 'local_slm');
      }
      if (
        enrich.firstRegistrationDate &&
        shouldFill(base.firstRegistrationDate)
      ) {
        base.firstRegistrationDate = makeField(
          enrich.firstRegistrationDate,
          0.78,
          1,
          undefined,
          'local_slm'
        );
      }
      if (enrich.color && shouldFill(base.color)) {
        base.color = makeField(enrich.color, 0.76, 1, undefined, 'local_slm');
      }
      if (enrich.powerKw !== undefined && shouldFill(base.powerKw)) {
        base.powerKw = makeField(enrich.powerKw, 0.76, 1, undefined, 'local_slm');
      }
      if (
        enrich.displacementCc !== undefined &&
        shouldFill(base.displacementCc)
      ) {
        base.displacementCc = makeField(
          Math.round(enrich.displacementCc),
          0.76,
          1,
          undefined,
          'local_slm'
        );
      }
      if (enrich.registrationSerial && shouldFill(base.registrationSerial)) {
        base.registrationSerial = makeField(
          enrich.registrationSerial,
          0.76,
          1,
          undefined,
          'local_slm'
        );
      }

      return createExtractionEnvelopeSchema(
        VehicleRegistrationExtractionSchema
      ).parse({
        ...baseline,
        engineUsed: 'local_slm',
        payload: base,
      });
    }

    if (baseline.detectedKind === 'warranty_certificate') {
      const enrichRes = SlmWarrantyEnrichmentSchema.safeParse(parsedRaw);
      if (!enrichRes.success) return baseline;
      const enrich = enrichRes.data;
      const base = structuredClone(baseline.payload as WarrantyExtraction);

      if (enrich.title && shouldFill(base.title)) {
        base.title = makeField(enrich.title, 0.76, 1, undefined, 'local_slm');
      }
      if (enrich.provider && shouldFill(base.provider)) {
        base.provider = makeField(enrich.provider, 0.76, 1, undefined, 'local_slm');
      }
      if (enrich.category && shouldFill(base.category)) {
        base.category = makeField(enrich.category, 0.76, 1, undefined, 'local_slm');
      }
      if (enrich.startDate && shouldFill(base.startDate)) {
        base.startDate = makeField(enrich.startDate, 0.76, 1, undefined, 'local_slm');
      }
      if (enrich.endDate && shouldFill(base.endDate)) {
        base.endDate = makeField(enrich.endDate, 0.76, 1, undefined, 'local_slm');
      }
      if (enrich.maxKm !== undefined && shouldFill(base.maxKm)) {
        base.maxKm = makeField(Math.round(enrich.maxKm), 0.76, 1, undefined, 'local_slm');
      }
      if (enrich.coverageSummary && !base.coverageSummary.value) {
        base.coverageSummary = makeField(
          enrich.coverageSummary,
          0.76,
          1,
          undefined,
          'local_slm'
        );
      }

      return createExtractionEnvelopeSchema(WarrantyExtractionSchema).parse({
        ...baseline,
        engineUsed: 'local_slm',
        payload: base,
      });
    }

    if (baseline.detectedKind === 'maintenance_invoice') {
      const enrichRes =
        SlmMaintenanceInvoiceEnrichmentSchema.safeParse(parsedRaw);
      if (!enrichRes.success) return baseline;
      const enrich = enrichRes.data;
      const base = structuredClone(
        baseline.payload as MaintenanceInvoiceExtraction
      );

      if (enrich.providerName && shouldFill(base.providerName)) {
        base.providerName = makeField(enrich.providerName, 0.76, 1, undefined, 'local_slm');
      }
      if (enrich.date && shouldFill(base.date)) {
        base.date = makeField(enrich.date, 0.76, 1, undefined, 'local_slm');
      }
      if (enrich.odometerKm !== undefined && shouldFill(base.odometerKm)) {
        base.odometerKm = makeField(Math.round(enrich.odometerKm), 0.76, 1, undefined, 'local_slm');
      }
      if (enrich.totalAmount !== undefined && shouldFill(base.totalAmount)) {
        base.totalAmount = makeField(enrich.totalAmount, 0.76, 1, undefined, 'local_slm');
      }
      if (enrich.category && shouldFill(base.category)) {
        base.category = makeField(enrich.category, 0.76, 1, undefined, 'local_slm');
      }
      if (enrich.title && shouldFill(base.title)) {
        base.title = makeField(enrich.title, 0.76, 1, undefined, 'local_slm');
      }
      if (enrich.lineItems?.length && !base.lineItems.value?.length) {
        base.lineItems = makeField(enrich.lineItems, 0.74, 1, undefined, 'local_slm');
      }

      return createExtractionEnvelopeSchema(
        MaintenanceInvoiceExtractionSchema
      ).parse({
        ...baseline,
        engineUsed: 'local_slm',
        payload: base,
      });
    }

    return baseline;
  }
}
