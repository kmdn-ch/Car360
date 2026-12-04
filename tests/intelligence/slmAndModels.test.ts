import { afterEach, describe, expect, it } from 'vitest';
import type {
  FinancingContractExtraction,
  InsurancePolicyExtraction,
  VehicleRegistrationExtraction,
} from '../../src/domain/schemas';
import {
  ExtractionPipeline,
  HybridSlmIntelligenceEngine,
  LocalModelManager,
  ModelIntegrityError,
  buildCompactSlmPrompt,
  buildOcrResultFromPages,
  extractJsonBlock,
  isCompleteJsonObject,
  type LocalSlmRuntime,
} from '../../src/intelligence';
import { sha256Hex } from '../../src/storage/crypto';
import {
  SYNTHETIC_CH_REGISTRATION_TEXT,
  SYNTHETIC_INSURANCE_POLICY_TEXT,
  SYNTHETIC_LEASING_CONTRACT_TEXT,
} from '../fixtures/syntheticDocuments';

let dbIdx = 0;
function nextModelDb(): string {
  dbIdx += 1;
  return `car360_models_test_${Date.now()}_${dbIdx}`;
}

const usedDbs: LocalModelManager[] = [];

afterEach(async () => {
  while (usedDbs.length > 0) {
    const mgr = usedDbs.pop();
    if (mgr) await mgr.clearAllModels();
  }
});

describe('LocalModelManager (SHA-256 verified opt-in packs)', () => {
  it('installs verified model pack, rejects tampered SHA-256, and uninstalls cleanly', async () => {
    const mgr = new LocalModelManager(nextModelDb());
    usedDbs.push(mgr);

    const fakeWeights = new TextEncoder().encode('SYNTHETIC-QUANTIZED-WEIGHTS');
    const validHash = await sha256Hex(fakeWeights);

    // Tampered hash must throw ModelIntegrityError
    await expect(
      mgr.installModelBytes({
        modelId: 'qwen-2.5-1.5b-q4',
        name: 'Qwen Test',
        bytes: fakeWeights,
        expectedSha256: '0'.repeat(64),
        source: 'opt_in_download',
      })
    ).rejects.toBeInstanceOf(ModelIntegrityError);

    expect(await mgr.isModelInstalled('qwen-2.5-1.5b-q4')).toBe(false);

    // Valid hash succeeds
    const installed = await mgr.installModelBytes({
      modelId: 'qwen-2.5-1.5b-q4',
      name: 'Qwen Test',
      bytes: fakeWeights,
      expectedSha256: validHash,
      source: 'offline_sideload',
    });
    expect(installed.sha256).toBe(validHash);
    expect(await mgr.isModelInstalled('qwen-2.5-1.5b-q4')).toBe(true);
    expect(await mgr.listInstalledModels()).toHaveLength(1);

    const retrieved = await mgr.getModelBytes('qwen-2.5-1.5b-q4');
    expect(new TextDecoder().decode(retrieved ?? undefined)).toBe(
      'SYNTHETIC-QUANTIZED-WEIGHTS'
    );

    await mgr.uninstallModel('qwen-2.5-1.5b-q4');
    expect(await mgr.isModelInstalled('qwen-2.5-1.5b-q4')).toBe(false);
  });
});

describe('HybridSlmIntelligenceEngine (constrained JSON + deterministic guardrails)', () => {
  it('extracts JSON from markdown-fenced SLM output cleanly and detects balanced JSON objects', () => {
    expect(extractJsonBlock('```json\n{"a": 1}\n```')).toEqual({ a: 1 });
    expect(extractJsonBlock('not json at all')).toBeNull();
    expect(isCompleteJsonObject('{"a": "text with } inside"}')).toBe(true);
    expect(isCompleteJsonObject('{"a": {"b": 1}')).toBe(false);

    const compact = buildCompactSlmPrompt(
      'insurance_policy',
      buildOcrResultFromPages([SYNTHETIC_INSURANCE_POLICY_TEXT])
    );
    expect(compact.prompt).toContain('Extract vehicle insurance fields');
    expect(compact.maxTokens).toBeLessThanOrEqual(200);
  });

  it('enriches missing insurance coverages and exclusions while preserving high-confidence deterministic fields', async () => {
    const mockRuntime: LocalSlmRuntime = {
      runtimeId: 'mock-int4-slm',
      async isReady() {
        return true;
      },
      async generateJson() {
        return JSON.stringify({
          // Attempt to hallucinate a different insurer name & policy number:
          insurerName: 'Hallucinated Insurer',
          policyNumber: 'WRONG-999',
          // Legitimate semantic enrichment missing from deterministic regex:
          exclusions: ['Conduite sur circuit'],
          additionalCoverages: [
            {
              category: 'replacement_car',
              label: 'Véhicule de remplacement',
              isCovered: true,
              deductibleAmount: 0,
              limitPerEvent: 800,
              quote: 'Véhicule de prêt jusqu à CHF 800',
            },
          ],
        });
      },
    };

    const engine = new HybridSlmIntelligenceEngine(mockRuntime);
    const pipeline = new ExtractionPipeline([engine]);

    const res = await pipeline.analyzeOcrResult({
      documentId: 'doc-hybrid-ins',
      ocrResult: buildOcrResultFromPages([SYNTHETIC_INSURANCE_POLICY_TEXT]),
    });

    expect(res.fallbackUsed).toBe(false);
    expect(res.envelope.engineUsed).toBe('local_slm');
    const payload = res.envelope.payload as InsurancePolicyExtraction;

    // High-confidence deterministic fields MUST NOT be overwritten by SLM
    expect(payload.insurerName.value).toBe('Assurance AlpinDemo SA');
    expect(payload.policyNumber.value).toBe('MOT-99001122');

    // Semantic additions from SLM ARE merged with local_slm provenance
    const replacement = payload.coverages.find(
      (c) => c.category === 'replacement_car'
    );
    expect(replacement?.isCovered).toBe(true);
    expect(replacement?.provenance?.extractor).toBe('local_slm');
    expect(payload.exclusions.value).toContain('Conduite sur circuit');
  });

  it('never alters deterministic leasing amortization rows and survives malformed SLM JSON', async () => {
    const brokenJsonRuntime: LocalSlmRuntime = {
      runtimeId: 'broken-slm',
      async isReady() {
        return true;
      },
      async generateJson() {
        return 'Sure! Here is your data: { broken json';
      },
    };

    const engine = new HybridSlmIntelligenceEngine(brokenJsonRuntime);
    const res = await engine.extract({
      documentId: 'doc-hybrid-lease',
      ocrResult: buildOcrResultFromPages([SYNTHETIC_LEASING_CONTRACT_TEXT]),
    });

    const payload = res.payload as FinancingContractExtraction;
    expect(payload.amortizationSchedule.rows).toHaveLength(5);
    expect(payload.monthlyPayment.value).toBe(680);
    expect(res.warnings).toContain('local_slm_invalid_json_ignored');
  });

  it('uses local AI to classify ambiguous documents and extract full leasing + registration fields', async () => {
    let callCount = 0;
    const smartLocalAi: LocalSlmRuntime = {
      runtimeId: 'mock-wllama-qwen',
      async isReady() {
        return true;
      },
      async generateJson({ userPrompt }) {
        callCount += 1;
        if (userPrompt.includes('Classify this vehicle document')) {
          return JSON.stringify({ documentKind: 'financing_contract' });
        }
        if (userPrompt.includes('Extract leasing or auto loan fields')) {
          return JSON.stringify({
            financingType: 'leasing',
            lenderName: 'Banque Demo Auto',
            durationMonths: 36,
            monthlyPayment: 495.5,
            residualValue: 16200,
            annualKmAllowance: 15000,
            startDate: '2026-04-01',
            endDate: '2029-04-01',
            scheduleRows: [
              { monthIndex: 1, dueDate: '2026-04-01', monthlyPayment: 495.5, remainingBalance: 31000, earlyBuyoutValue: 31900 },
              { monthIndex: 36, dueDate: '2029-04-01', monthlyPayment: 495.5, remainingBalance: 16200, earlyBuyoutValue: 16200 },
            ],
          });
        }
        return JSON.stringify({
          make: 'AlpinDemo',
          model: 'Cross EV',
          plateNumber: 'VD 888999',
          vin: 'WVWZZZ3CZWE654321',
          fuelType: 'ev',
          powerKw: 180,
        });
      },
    };

    const engine = new HybridSlmIntelligenceEngine(smartLocalAi);
    const ambiguousDoc = buildOcrResultFromPages([
      'Résumé financier banque — 495.50 / mois sur 36 périodes, fin 01.04.2029.',
    ]);
    const leaseRes = await engine.extract({
      documentId: 'doc-ai-lease',
      ocrResult: ambiguousDoc,
    });

    expect(callCount).toBeGreaterThanOrEqual(2);
    expect(leaseRes.detectedKind).toBe('financing_contract');
    expect(leaseRes.engineUsed).toBe('local_slm');
    const leasePayload = leaseRes.payload as FinancingContractExtraction;
    expect(leasePayload.lenderName.value).toBe('Banque Demo Auto');
    expect(leasePayload.durationMonths.value).toBe(36);
    expect(leasePayload.monthlyPayment.value).toBe(495.5);
    expect(leasePayload.residualValue.value).toBe(16200);
    expect(leasePayload.amortizationSchedule.rows).toHaveLength(2);

    const regRes = await engine.extract({
      documentId: 'doc-ai-reg',
      hintKind: 'vehicle_registration',
      ocrResult: buildOcrResultFromPages(['Scan flou AlpinDemo Cross EV']),
    });
    const regPayload = regRes.payload as VehicleRegistrationExtraction;
    expect(regPayload.make.value).toBe('AlpinDemo');
    expect(regPayload.plateNumber.value).toBe('VD 888999');
    expect(regPayload.vin.value).toBe('WVWZZZ3CZWE654321');
    expect(regPayload.fuelType.value).toBe('ev');
  });

  it('skips slow local LLM inference via fast-path when deterministic registration extraction is already complete', async () => {
    let llmCalls = 0;
    const spyRuntime: LocalSlmRuntime = {
      runtimeId: 'spy-slm',
      async isReady() {
        return true;
      },
      async generateJson() {
        llmCalls += 1;
        return '{}';
      },
    };

    const engine = new HybridSlmIntelligenceEngine(spyRuntime);
    const res = await engine.extract({
      documentId: 'doc-fast-reg',
      ocrResult: buildOcrResultFromPages([SYNTHETIC_CH_REGISTRATION_TEXT]),
    });

    expect(llmCalls).toBe(0);
    expect(res.detectedKind).toBe('vehicle_registration');
    const payload = res.payload as VehicleRegistrationExtraction;
    expect(payload.make.value).toBe('AlpinDemo');
    expect(payload.vin.value).toBe('TEST0000000000101');
  });

  it('recovers truncated local SLM JSON and preserves valid insurance fields even when one array item has non-standard values', async () => {
    const truncatedAndNoisyRuntime: LocalSlmRuntime = {
      runtimeId: 'mock-qwen-1.5b',
      async isReady() {
        return true;
      },
      async generateJson() {
        // Simulates truncated JSON + synonym coverage category + empty string in exclusions
        return '{"insurerName":"HelvetiaDemo Direct","policyNumber":"CTR-778899","annualPremium":1420.5,"startDate":"01.03.2026","endDate":"28.02.2027","exclusions":["","Courses"],"additionalCoverages":[{"category":"collision","label":"Casco collision","isCovered":true,"deductibleAmount":1000},{"category":"windshie';
      },
    };

    const engine = new HybridSlmIntelligenceEngine(truncatedAndNoisyRuntime);
    const res = await engine.extract({
      documentId: 'doc-ins-truncated',
      hintKind: 'insurance_policy',
      ocrResult: buildOcrResultFromPages([
        'Contrat assurance auto HelvetiaDemo Direct — Casco collision',
      ]),
    });

    expect(res.engineUsed).toBe('local_slm');
    const payload = res.payload as InsurancePolicyExtraction;
    expect(payload.insurerName.value).toBe('HelvetiaDemo Direct');
    expect(payload.policyNumber.value).toBe('CTR-778899');
    expect(payload.annualPremium.value).toBe(1420.5);
    expect(payload.startDate.value).toBe('2026-03-01');
    expect(payload.endDate.value).toBe('2027-02-28');
    expect(payload.exclusions.value).toEqual(['Courses']);
    expect(
      payload.coverages.some((c) => c.category === 'full_casco')
    ).toBe(true);
  });

  it('rejects non-insurer acronyms like "CGA" from local SLM output', async () => {
    const cgaRuntime: LocalSlmRuntime = {
      runtimeId: 'mock-cga-slm',
      async isReady() {
        return true;
      },
      async generateJson() {
        return JSON.stringify({
          insurerName: 'CGA',
          policyNumber: 'POL-554433',
        });
      },
    };

    const engine = new HybridSlmIntelligenceEngine(cgaRuntime);
    const res = await engine.extract({
      documentId: 'doc-reject-cga',
      hintKind: 'insurance_policy',
      countryCode: 'CH',
      ocrResult: buildOcrResultFromPages([
        'Contrat assurance auto · CGA 2026 · Responsabilité civile · Casco partielle',
      ]),
    });
    const payload = res.payload as InsurancePolicyExtraction;
    expect(payload.insurerName.value).toBeNull();
    expect(payload.policyNumber.value).toBe('POL-554433');
  });
});
