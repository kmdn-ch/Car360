import { z } from 'zod';
import {
  CoverageCategorySchema,
  InsurancePolicyExtractionSchema,
  WarrantyExtractionSchema,
  createExtractionEnvelopeSchema,
  type DocumentKind,
  type FinancingContractExtraction,
  type InsurancePolicyExtraction,
  type WarrantyExtraction,
} from '../domain/schemas';
import { makeField } from './primitives';
import { RulesOnlyIntelligenceEngine } from './rulesEngine';
import type {
  AnyExtractionEnvelope,
  DocumentIntelligenceEngine,
  DocumentOcrResult,
} from './types';

/**
 * Low-level on-device inference runtime contract.
 * Implemented natively via Capacitor plugins (Android LiteRT / llama.cpp / AICore,
 * iOS Apple Foundation Models / llama.cpp) or local WebGPU worker.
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

const SlmInsuranceEnrichmentSchema = z.object({
  insurerName: z.string().min(2).max(120).optional(),
  policyNumber: z.string().min(2).max(80).optional(),
  emergencyPhoneLocal: z.string().min(6).max(40).optional(),
  emergencyPhoneAbroad: z.string().min(6).max(40).optional(),
  exclusions: z.array(z.string().min(2).max(160)).optional(),
  additionalCoverages: z
    .array(
      z.object({
        category: CoverageCategorySchema,
        label: z.string().min(2).max(160),
        isCovered: z.boolean(),
        deductibleAmount: z.number().min(0).nullable().optional(),
        limitPerEvent: z.number().min(0).nullable().optional(),
        bonusProtected: z.boolean().nullable().optional(),
        policeReportRequired: z.boolean().nullable().optional(),
        quote: z.string().max(200).optional(),
      })
    )
    .optional(),
});

const SlmFinancingEnrichmentSchema = z.object({
  lenderName: z.string().min(2).max(120).optional(),
  dealerName: z.string().min(2).max(120).optional(),
  includedOptions: z.array(z.string().min(2).max(160)).optional(),
  damageNotificationThreshold: z.number().min(0).optional(),
});

const SlmWarrantyEnrichmentSchema = z.object({
  title: z.string().min(2).max(160).optional(),
  provider: z.string().min(2).max(120).optional(),
  coverageSummary: z.string().min(4).max(400).optional(),
});

const SYSTEM_PROMPT =
  'You are a local offline vehicle document parser. Return ONLY a compact valid JSON object matching the requested keys. Never invent values that are absent from the document text.';

export function buildCompactSlmPrompt(
  kind: DocumentKind,
  ocrResult: DocumentOcrResult
): string {
  // Keep prompt compact for 1.5B–3B INT4 smartphone models (~6k chars cap)
  const truncatedText = ocrResult.pages
    .map((p) => `[Page ${p.pageNumber}]\n${p.rawText}`)
    .join('\n\n')
    .slice(0, 6000);

  switch (kind) {
    case 'insurance_policy':
      return `Extract semantic insurance fields as JSON with optional keys: insurerName, policyNumber, emergencyPhoneLocal, emergencyPhoneAbroad, exclusions (string[]), additionalCoverages ([{category, label, isCovered, deductibleAmount, limitPerEvent, bonusProtected, policeReportRequired, quote}]).\n\nDocument:\n${truncatedText}`;
    case 'financing_contract':
      return `Extract semantic financing fields as JSON with optional keys: lenderName, dealerName, includedOptions (string[]), damageNotificationThreshold (number). Do NOT modify numeric amortization schedules.\n\nDocument:\n${truncatedText}`;
    case 'warranty_certificate':
      return `Extract warranty fields as JSON with optional keys: title, provider, coverageSummary.\n\nDocument:\n${truncatedText}`;
    default:
      return `Return {} as JSON.\n\nDocument:\n${truncatedText}`;
  }
}

export function extractJsonBlock(rawOutput: string): unknown {
  const fenced = rawOutput.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced?.[1] ?? rawOutput).trim();
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    return null;
  }
  try {
    return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
  } catch {
    return null;
  }
}

/**
 * Stage 2B Hybrid Local SLM Intelligence Engine (ADR-006):
 * 1. Runs RulesOnlyIntelligenceEngine first for high-precision numbers, VINs, dates & tables.
 * 2. Calls the local INT4 SLM strictly to enrich missing/semantic fields via constrained JSON.
 * 3. Never overwrites high-confidence (>= 0.85) deterministic numeric/ID fields.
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
  }): Promise<AnyExtractionEnvelope> {
    const baseline = await this.rulesEngine.extract(params);

    // Registration cards & invoices are already handled cleanly by deterministic codes/totals
    if (
      baseline.detectedKind === 'vehicle_registration' ||
      baseline.detectedKind === 'maintenance_invoice' ||
      baseline.detectedKind === 'other'
    ) {
      return baseline;
    }

    const rawJson = await this.runtime.generateJson({
      systemPrompt: SYSTEM_PROMPT,
      userPrompt: buildCompactSlmPrompt(baseline.detectedKind, params.ocrResult),
      maxTokens: 768,
    });

    const parsedRaw = extractJsonBlock(rawJson);
    if (!parsedRaw) {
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
        (!base.insurerName.value || base.insurerName.confidence < 0.85)
      ) {
        base.insurerName = makeField(
          enrich.insurerName,
          0.78,
          1,
          undefined,
          'local_slm'
        );
      }
      if (
        enrich.policyNumber &&
        (!base.policyNumber.value || base.policyNumber.confidence < 0.85)
      ) {
        base.policyNumber = makeField(
          enrich.policyNumber,
          0.78,
          1,
          undefined,
          'local_slm'
        );
      }
      if (
        enrich.emergencyPhoneLocal &&
        (!base.emergencyPhoneLocal.value ||
          base.emergencyPhoneLocal.confidence < 0.85)
      ) {
        base.emergencyPhoneLocal = makeField(
          enrich.emergencyPhoneLocal,
          0.76,
          1,
          undefined,
          'local_slm'
        );
      }
      if (
        enrich.emergencyPhoneAbroad &&
        (!base.emergencyPhoneAbroad.value ||
          base.emergencyPhoneAbroad.confidence < 0.85)
      ) {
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
      if (!enrichRes.success) return baseline;
      const enrich = enrichRes.data;
      const base = structuredClone(
        baseline.payload as FinancingContractExtraction
      );

      if (
        enrich.lenderName &&
        (!base.lenderName.value || base.lenderName.confidence < 0.85)
      ) {
        base.lenderName = makeField(
          enrich.lenderName,
          0.78,
          1,
          undefined,
          'local_slm'
        );
      }
      if (
        enrich.dealerName &&
        (!base.dealerName.value || base.dealerName.confidence < 0.85)
      ) {
        base.dealerName = makeField(
          enrich.dealerName,
          0.76,
          1,
          undefined,
          'local_slm'
        );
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

      return {
        ...baseline,
        engineUsed: 'local_slm',
        payload: base,
      };
    }

    if (baseline.detectedKind === 'warranty_certificate') {
      const enrichRes = SlmWarrantyEnrichmentSchema.safeParse(parsedRaw);
      if (!enrichRes.success) return baseline;
      const enrich = enrichRes.data;
      const base = structuredClone(baseline.payload as WarrantyExtraction);

      if (enrich.coverageSummary && !base.coverageSummary.value) {
        base.coverageSummary = makeField(
          enrich.coverageSummary,
          0.76,
          1,
          undefined,
          'local_slm'
        );
      }
      if (enrich.provider && !base.provider.value) {
        base.provider = makeField(
          enrich.provider,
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

    return baseline;
  }
}
