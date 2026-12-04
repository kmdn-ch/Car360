import { describe, expect, it } from 'vitest';
import {
  buildAmortizationSchedule,
  evaluateIncidentDecision,
} from '../../src/domain/engines';
import {
  createEmptyGarageState,
  type FinancingContractExtraction,
  type InsurancePolicyExtraction,
  type MaintenanceInvoiceExtraction,
  type VehicleRegistrationExtraction,
  type WarrantyExtraction,
} from '../../src/domain/schemas';
import {
  ExtractionPipeline,
  applyValidatedExtractionToGarage,
  buildOcrResultFromPages,
  detectDocumentKind,
  detectDocumentLanguage,
  extractPlateNumber,
  extractTextFromPdfBytes,
  extractVin,
  parseAmount,
  parseFlexibleDate,
  parseNoticeDays,
  type DocumentIntelligenceEngine,
} from '../../src/intelligence';
import {
  SYNTHETIC_CH_REGISTRATION_TEXT,
  SYNTHETIC_FR_CARTE_GRISE_TEXT,
  SYNTHETIC_INSURANCE_POLICY_TEXT,
  SYNTHETIC_LEASING_CONTRACT_TEXT,
  SYNTHETIC_MAINTENANCE_INVOICE_TEXT,
  SYNTHETIC_WARRANTY_TEXT,
  buildMinimalSyntheticPdfBytes,
} from '../fixtures/syntheticDocuments';

describe('Deterministic primitives', () => {
  it('parses Swiss and European amounts, dates, VINs, plates, and notice periods', () => {
    expect(parseAmount("CHF 1'920.00")).toBe(1920);
    expect(parseAmount('CHF 200.–')).toBe(200);
    expect(parseAmount('1 245,50 €')).toBe(1245.5);
    expect(parseAmount('0.35')).toBe(0.35);

    expect(parseFlexibleDate('15.03.2024')).toBe('2024-03-15');
    expect(parseFlexibleDate('22/09/2025')).toBe('2025-09-22');
    expect(parseFlexibleDate('15 mars 2026')).toBe('2026-03-15');

    expect(extractVin('Châssis: TEST0000000000101')).toBe('TEST0000000000101');
    expect(extractPlateNumber('01 Plaque : VD 900123')).toBe('VD 900123');
    expect(extractPlateNumber('A Immatriculation : AB-123-CD')).toBe('AB-123-CD');
    expect(parseNoticeDays('Délai de résiliation : 3 mois')).toBe(90);
    expect(parseNoticeDays('Préavis : 60 jours')).toBe(60);

    expect(detectDocumentLanguage(SYNTHETIC_INSURANCE_POLICY_TEXT)).toBe('fr');
    expect(detectDocumentKind(SYNTHETIC_CH_REGISTRATION_TEXT)).toBe(
      'vehicle_registration'
    );
    expect(detectDocumentKind(SYNTHETIC_INSURANCE_POLICY_TEXT)).toBe(
      'insurance_policy'
    );
    expect(detectDocumentKind(SYNTHETIC_LEASING_CONTRACT_TEXT)).toBe(
      'financing_contract'
    );
    expect(detectDocumentKind(SYNTHETIC_MAINTENANCE_INVOICE_TEXT)).toBe(
      'maintenance_invoice'
    );
    expect(detectDocumentKind(SYNTHETIC_WARRANTY_TEXT)).toBe(
      'warranty_certificate'
    );
  });
});

describe('Stage 1 PDF binary extraction + Stage 2A deterministic parsers', () => {
  it('extracts native text offline from a binary PDF via pdfjs-dist', async () => {
    const pdfBytes = buildMinimalSyntheticPdfBytes([
      'POLICE ASSURANCE AUTOMOBILE',
      'Assureur : Assurance AlpinDemo SA',
      'Police No : MOT-778899',
      'Periode : du 01.01.2026 au 31.12.2027',
      'Prime annuelle : CHF 1800.00',
      'Centrale sinistre : +41 800 000 111',
      'Bris de glace : Franchise CHF 200.-',
    ]);

    const extracted = await extractTextFromPdfBytes(pdfBytes);
    expect(extracted.pageCount).toBe(1);
    expect(extracted.needsOcr).toBe(false);
    expect(extracted.ocrResult.pages[0]?.rawText).toContain('MOT-778899');

    const pipeline = new ExtractionPipeline();
    const analysis = await pipeline.analyzePdfBytes({
      documentId: 'doc-pdf-ins',
      pdfBytes,
    });
    expect(analysis.envelope.detectedKind).toBe('insurance_policy');
    const payload = analysis.envelope.payload as InsurancePolicyExtraction;
    expect(payload.policyNumber.value).toBe('MOT-778899');
    expect(payload.annualPremium.value).toBe(1800);
    expect(
      payload.coverages.find((c) => c.category === 'glass')?.deductibleAmount
    ).toBe(200);
  });

  it('parses Swiss Permis de circulation and French Carte grise', async () => {
    const pipeline = new ExtractionPipeline();

    const ch = await pipeline.analyzeOcrResult({
      documentId: 'doc-ch-reg',
      ocrResult: buildOcrResultFromPages([SYNTHETIC_CH_REGISTRATION_TEXT]),
    });
    const chPayload = ch.envelope.payload as VehicleRegistrationExtraction;
    expect(chPayload.plateNumber.value).toBe('VD 900123');
    expect(chPayload.vin.value).toBe('TEST0000000000101');
    expect(chPayload.make.value).toBe('AlpinDemo');
    expect(chPayload.firstRegistrationDate.value).toBe('2024-03-15');
    expect(chPayload.fuelType.value).toBe('hybrid');
    expect(chPayload.powerKw.value).toBe(145);
    expect(chPayload.displacementCc.value).toBe(1998);

    const fr = await pipeline.analyzeOcrResult({
      documentId: 'doc-fr-reg',
      ocrResult: buildOcrResultFromPages([SYNTHETIC_FR_CARTE_GRISE_TEXT]),
    });
    const frPayload = fr.envelope.payload as VehicleRegistrationExtraction;
    expect(frPayload.plateNumber.value).toBe('AB-123-CD');
    expect(frPayload.make.value).toBe('CityDemo');
    expect(frPayload.model.value).toBe('Compact E-Line');
    expect(frPayload.fuelType.value).toBe('ev');
  });

  it('extracts leasing terms and multi-row amortization/buyout schedule', async () => {
    const pipeline = new ExtractionPipeline();
    const res = await pipeline.analyzeOcrResult({
      documentId: 'doc-leasing',
      ocrResult: buildOcrResultFromPages([SYNTHETIC_LEASING_CONTRACT_TEXT]),
    });

    expect(res.envelope.detectedKind).toBe('financing_contract');
    const payload = res.envelope.payload as FinancingContractExtraction;
    expect(payload.financingType.value).toBe('leasing');
    expect(payload.lenderName.value).toContain('Leasing AlpinDemo Finances');
    expect(payload.durationMonths.value).toBe(48);
    expect(payload.monthlyPayment.value).toBe(680);
    expect(payload.residualValue.value).toBe(18000);
    expect(payload.annualKmAllowance.value).toBe(20000);
    expect(payload.excessKmFee.value).toBe(0.35);
    expect(payload.damageNotificationThreshold.value).toBe(1000);
    expect(payload.includedOptions.value).toContain('Pack Hiver');

    expect(payload.amortizationSchedule.rows).toHaveLength(5);
    const m24 = payload.amortizationSchedule.rows.find(
      (r) => r.monthIndex === 24
    );
    expect(m24?.dueDate).toBe('2028-02-01');
    expect(m24?.remainingBalance).toBe(30800);
    expect(m24?.earlyBuyoutValue).toBe(31416);
  });

  it('extracts maintenance invoices and warranty certificates, and gracefully falls back when SLM fails', async () => {
    const failingSlm: DocumentIntelligenceEngine = {
      kind: 'local_slm',
      async isAvailable() {
        return true;
      },
      async extract() {
        throw new Error('Simulated OOM on low-RAM device');
      },
    };

    const pipeline = new ExtractionPipeline([failingSlm]);

    const inv = await pipeline.analyzeOcrResult({
      documentId: 'doc-inv',
      ocrResult: buildOcrResultFromPages([SYNTHETIC_MAINTENANCE_INVOICE_TEXT]),
    });
    expect(inv.fallbackUsed).toBe(true);
    expect(inv.envelope.engineUsed).toBe('rules_only');
    const invPayload = inv.envelope.payload as MaintenanceInvoiceExtraction;
    expect(invPayload.date.value).toBe('2026-10-18');
    expect(invPayload.odometerKm.value).toBe(42500);
    expect(invPayload.totalAmount.value).toBe(485.5);

    const war = await pipeline.analyzeOcrResult({
      documentId: 'doc-war',
      ocrResult: buildOcrResultFromPages([SYNTHETIC_WARRANTY_TEXT]),
    });
    const warPayload = war.envelope.payload as WarrantyExtraction;
    expect(warPayload.category.value).toBe('battery');
    expect(warPayload.maxKm.value).toBe(160000);
    expect(warPayload.endDate.value).toBe('2029-03-14');
  });

  it('runs full Car360 golden flow: documents -> extraction -> human validation -> GarageState -> Incident Guide (windshield in parking)', async () => {
    const pipeline = new ExtractionPipeline();
    const nowIso = '2026-12-01T22:00:00.000Z';
    const vehicleId = 'veh-golden';
    let state = createEmptyGarageState({ countryCode: 'CH', currency: 'CHF' });

    // 1. Register vehicle from Permis de circulation
    const regAnalysis = await pipeline.analyzeOcrResult({
      documentId: 'doc-reg',
      ocrResult: buildOcrResultFromPages([SYNTHETIC_CH_REGISTRATION_TEXT]),
    });
    state = applyValidatedExtractionToGarage({
      state,
      vehicleId,
      envelope: regAnalysis.envelope,
      nowIso,
    }).nextState;

    // 2. Import Insurance Policy
    const insAnalysis = await pipeline.analyzeOcrResult({
      documentId: 'doc-ins',
      ocrResult: buildOcrResultFromPages([SYNTHETIC_INSURANCE_POLICY_TEXT]),
    });
    state = applyValidatedExtractionToGarage({
      state,
      vehicleId,
      envelope: insAnalysis.envelope,
      nowIso,
    }).nextState;

    // 3. Import Leasing Contract with amortization table
    const leaseAnalysis = await pipeline.analyzeOcrResult({
      documentId: 'doc-lease',
      ocrResult: buildOcrResultFromPages([SYNTHETIC_LEASING_CONTRACT_TEXT]),
    });
    state = applyValidatedExtractionToGarage({
      state,
      vehicleId,
      envelope: leaseAnalysis.envelope,
      nowIso,
    }).nextState;

    // Verify amortization engine uses extracted leasing buyout schedule
    const leasingContract = state.financingContracts[0];
    expect(leasingContract).toBeDefined();
    if (leasingContract) {
      const amort = buildAmortizationSchedule(leasingContract);
      expect(amort.usedExtractedTable).toBe(true);
      expect(amort.rows.find((r) => r.monthIndex === 24)?.earlyBuyoutValue).toBe(
        31416
      );
    }

    // 4. Flagship use case: Windshield damaged while parked in a parking lot!
    const decision = evaluateIncidentDecision({
      scenario: 'windshield_damage',
      context: {
        dateIso: '2026-12-01',
        isParked: true,
        thirdPartyKnown: false,
        estimatedDamageAmount: 1300,
      },
      policies: state.insurancePolicies,
      financingContracts: state.financingContracts,
      countryCode: state.settings.countryCode,
    });

    expect(decision.recommendedOption?.insurerName).toBe(
      'Assurance AlpinDemo SA'
    );
    expect(decision.recommendedOption?.coverageCategory).toBe('glass');
    expect(decision.recommendedOption?.deductibleAmount).toBe(200);
    expect(decision.recommendedOption?.contactPhone).toBe('+41 800 000 111');
    expect(decision.policeAdvice.urgency).toBe('recommended');
    expect(decision.policeAdvice.policePhone).toBe('117');
    expect(decision.financingNotification?.required).toBe(true);
    expect(decision.financingNotification?.lenderPhone).toBe(
      '+41 58 000 05 55'
    );
  });

  it('auto-classifies standalone date-first leasing amortization table with space-separated thousands, infers contract fields, and merges into existing financing', async () => {
    const standaloneTable = `
      Échéancier de remboursement — Leasing Véhicule
      Organisme de financement : AlpinLease Bank AG
      Date        Mensualité   Capital restant   Valeur de rachat
      01.03.2026  589.00       38 400.00         39 550.00
      01.04.2026  589.00       37 920.00         39 040.00
      01.05.2026  589.00       37 438.00         38 525.00
      01.06.2026  589.00       36 954.00         38 010.00
      01.07.2026  589.00       36 468.00         37 490.00
      01.08.2026  589.00       35 980.00         36 970.00
    `;

    const pipeline = new ExtractionPipeline();
    const analysis = await pipeline.analyzeOcrResult({
      documentId: 'doc-amort-only',
      ocrResult: buildOcrResultFromPages([standaloneTable]),
    });

    expect(analysis.envelope.detectedKind).toBe('financing_contract');
    const payload = analysis.envelope.payload as FinancingContractExtraction;
    expect(payload.lenderName.value).toBe('AlpinLease Bank AG');
    expect(payload.monthlyPayment.value).toBe(589);
    expect(payload.durationMonths.value).toBe(6);
    expect(payload.startDate.value).toBe('2026-03-01');
    expect(payload.endDate.value).toBe('2026-08-01');
    expect(payload.residualValue.value).toBe(35980);
    expect(payload.amortizationSchedule.rows).toHaveLength(6);
    expect(payload.amortizationSchedule.rows[0]?.remainingBalance).toBe(38400);
    expect(payload.amortizationSchedule.rows[0]?.earlyBuyoutValue).toBe(39550);

    // Verify merging into an existing FinancingContract instead of creating a hidden duplicate
    const nowIso = '2026-12-03T00:00:00.000Z';
    const baseState = createEmptyGarageState({ countryCode: 'CH', currency: 'CHF' });
    const withManualContract = {
      ...baseState,
      financingContracts: [
        {
          id: 'fin-existing',
          vehicleId: 'veh-1',
          type: 'leasing' as const,
          lenderName: 'AlpinLease Bank AG',
          currency: 'CHF',
          startDate: '2026-03-01',
          downPayment: 4000,
          securityDeposit: 0,
          monthlyPayment: 0,
          includedOptions: [],
          amortizationSchedule: [],
          documentIds: [],
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      ],
    };

    const merged = applyValidatedExtractionToGarage({
      state: withManualContract,
      vehicleId: 'veh-1',
      envelope: analysis.envelope,
      nowIso,
    }).nextState;

    expect(merged.financingContracts).toHaveLength(1);
    expect(merged.financingContracts[0]?.id).toBe('fin-existing');
    expect(merged.financingContracts[0]?.monthlyPayment).toBe(589);
    expect(merged.financingContracts[0]?.durationMonths).toBe(6);
    expect(merged.financingContracts[0]?.downPayment).toBe(4000);
    expect(merged.financingContracts[0]?.amortizationSchedule).toHaveLength(6);
  });

  it('extracts EU Carte Grise P.3 fuel code, OCR-spaced VIN and plate number', async () => {
    const frenchCarteGrise = `
      CERTIFICAT D'IMMATRICULATION
      A AB 456 CD
      B 15/04/2024
      D.1 AlpinDemo
      D.3 E-Tourer Pro
      E WVW ZZZ 3CZ WE 123456
      P.2 150 kW
      P.3 EL
    `;

    const pipeline = new ExtractionPipeline();
    const analysis = await pipeline.analyzeOcrResult({
      documentId: 'doc-cg-fr',
      ocrResult: buildOcrResultFromPages([frenchCarteGrise]),
    });

    expect(analysis.envelope.detectedKind).toBe('vehicle_registration');
    const payload = analysis.envelope.payload as VehicleRegistrationExtraction;
    expect(payload.plateNumber.value).toBe('AB-456-CD');
    expect(payload.vin.value).toBe('WVWZZZ3CZWE123456');
    expect(payload.fuelType.value).toBe('ev');
    expect(payload.make.value).toBe('AlpinDemo');
    expect(payload.model.value).toBe('E-Tourer Pro');
    expect(payload.powerKw.value).toBe(150);
  });

  it('classifies a leased-vehicle direct auto insurance contract as insurance_policy (not leasing) and extracts multi-line fields', async () => {
    const directInsurerContract = `
      AlpinDirect Assurances SA
      Contrat d'assurance auto
      N° de contrat
      AD-88442211
      Preneur d'assurance : Demo Conducteur
      Début du contrat : 01.02.2026
      Échéance : 31.01.2027
      Prime annuelle
      CHF 1'380.00
      Paiement mensuel · Résiliation anticipée possible selon CGA
      Clause véhicule en contrat de leasing : cession de créance en faveur du bailleur.
      Couvertures incluses :
      Responsabilité civile   CHF 0
      Casco partielle   CHF 0
      Casco collision   CHF 1'000
      Parking   CHF 0
      Service sinistres 24h/24 : 0800 555 222
    `;

    const pipeline = new ExtractionPipeline();
    const analysis = await pipeline.analyzeOcrResult({
      documentId: 'doc-ins-leased-car',
      ocrResult: buildOcrResultFromPages([directInsurerContract]),
    });

    expect(analysis.envelope.detectedKind).toBe('insurance_policy');
    const payload = analysis.envelope.payload as InsurancePolicyExtraction;
    expect(payload.insurerName.value).toBe('AlpinDirect Assurances SA');
    expect(payload.policyNumber.value).toBe('AD-88442211');
    expect(payload.startDate.value).toBe('2026-02-01');
    expect(payload.endDate.value).toBe('2027-01-31');
    expect(payload.annualPremium.value).toBe(1380);
    expect(payload.emergencyPhoneLocal.value).toBe('0800 555 222');
    const collision = payload.coverages.find((c) => c.category === 'full_casco');
    expect(collision?.isCovered).toBe(true);
    expect(collision?.deductibleAmount).toBe(1000);
    expect(payload.coverages.some((c) => c.category === 'parking_damage')).toBe(
      true
    );

    // Ensure "Données contractuelles Durée de l'assurance" is never picked as insurerName
    // and en-dash date ranges populate both startDate and endDate
    const headerlessContract = `
      Données contractuelles Durée de l'assurance 09.12.2026 – 31.12.2027
      N° de contrat : 123 456 789
      Prime annuelle : CHF 2'334.90
      Responsabilité civile · Casco complète · Bris de glace
    `;
    const headerlessRes = await pipeline.analyzeOcrResult({
      documentId: 'doc-ins-headerless',
      ocrResult: buildOcrResultFromPages([headerlessContract]),
    });
    expect(headerlessRes.envelope.detectedKind).toBe('insurance_policy');
    const hp = headerlessRes.envelope.payload as InsurancePolicyExtraction;
    expect(hp.insurerName.value).toBeNull();
    expect(hp.policyNumber.value).toBe('123 456 789');
    expect(hp.startDate.value).toBe('2026-12-09');
    expect(hp.endDate.value).toBe('2027-12-31');
    expect(hp.annualPremium.value).toBe(2334.9);

    // Country insurer preset detection + ignoring policyholder personal mobile + rejecting "CGA"
    const chPresetDoc = `
      Données contractuelles · CGA 2026
      Preneur : Demo Conducteur · Tél. +41 76 000 00 01
      Durée de l'assurance 09.12.2026 – 08.12.2027
      Prime annuelle : CHF 1'540.00
      Responsabilité civile · Casco complète · Bris de glace
    `;
    const chPresetRes = await pipeline.analyzeOcrResult({
      documentId: 'doc-ins-ch-preset',
      countryCode: 'CH',
      filename: 'Smile contract.pdf',
      ocrResult: buildOcrResultFromPages([chPresetDoc]),
    });
    expect(chPresetRes.envelope.detectedKind).toBe('insurance_policy');
    const sp = chPresetRes.envelope.payload as InsurancePolicyExtraction;
    expect(sp.insurerName.value).toBe('Smile');
    expect(sp.emergencyPhoneLocal.value).toBe('0800 848 488');
    expect(sp.emergencyPhoneAbroad.value).toBe('+41 800 848 488');
  });
});
