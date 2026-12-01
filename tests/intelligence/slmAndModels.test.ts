import { afterEach, describe, expect, it } from 'vitest';
import type {
  FinancingContractExtraction,
  InsurancePolicyExtraction,
} from '../../src/domain/schemas';
import {
  ExtractionPipeline,
  HybridSlmIntelligenceEngine,
  LocalModelManager,
  ModelIntegrityError,
  buildOcrResultFromPages,
  extractJsonBlock,
  type LocalSlmRuntime,
} from '../../src/intelligence';
import { sha256Hex } from '../../src/storage/crypto';
import {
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
  it('extracts JSON from markdown-fenced SLM output cleanly', () => {
    expect(extractJsonBlock('```json\n{"a": 1}\n```')).toEqual({ a: 1 });
    expect(extractJsonBlock('not json at all')).toBeNull();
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
});
