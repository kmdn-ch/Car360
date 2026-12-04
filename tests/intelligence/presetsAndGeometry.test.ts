import { describe, expect, it } from 'vitest';
import {
  detectInsurerPresetInText,
  getInsurerPresetsForCountry,
  isValidInsurerName,
} from '../../src/domain/presets/insurers';
import {
  detectLenderPresetInText,
  getLenderPresetsForCountry,
} from '../../src/domain/presets/lenders';
import {
  getModelsForMake,
  splitKnownVehicleMakeAndModel,
} from '../../src/domain/presets/vehicles';
import type {
  FinancingContractExtraction,
  InsurancePolicyExtraction,
  VehicleRegistrationExtraction,
} from '../../src/domain/schemas';
import {
  ExtractionPipeline,
  buildOcrResultFromPages,
  clusterItemsIntoRows,
} from '../../src/intelligence';

describe('Preloaded offline country directories & geometric (x, y) PDF extraction', () => {
  it('preloads country-specific insurers with verified 24/7 claims phones and blocks CGA acronyms', () => {
    const chInsurers = getInsurerPresetsForCountry('CH');
    const frInsurers = getInsurerPresetsForCountry('FR');
    expect(chInsurers.length).toBeGreaterThanOrEqual(12);
    expect(frInsurers.length).toBeGreaterThanOrEqual(9);

    const smile = detectInsurerPresetInText('Contrat assurance auto', 'CH', 'Smile contract.pdf');
    expect(smile?.name).toBe('Smile');
    expect(smile?.claimsPhoneLocal).toBe('0800 848 488');
    expect(smile?.claimsPhoneAbroad).toBe('+41 800 848 488');

    const axaFr = detectInsurerPresetInText('Police AXA auto', 'FR');
    expect(axaFr?.name).toBe('AXA France');
    expect(axaFr?.claimsPhoneLocal).toBe('01 55 92 26 92');

    expect(isValidInsurerName('CGA')).toBe(false);
    expect(isValidInsurerName('AVB 2026')).toBe(false);
    expect(isValidInsurerName('Smile')).toBe(true);
  });

  it('preloads country-specific leasing lenders and auto-enriches lender name & customer phone during extraction', async () => {
    const chLenders = getLenderPresetsForCountry('CH');
    expect(chLenders.length).toBeGreaterThanOrEqual(10);

    const amag = detectLenderPresetInText('Contrat de leasing AMAG Leasing SA', 'CH');
    expect(amag?.name).toBe('AMAG Leasing');
    expect(amag?.phone).toBe('0848 252 400');

    const pipeline = new ExtractionPipeline();
    const res = await pipeline.analyzeOcrResult({
      documentId: 'doc-lender-ch',
      countryCode: 'CH',
      filename: 'leasing-cembra.pdf',
      ocrResult: buildOcrResultFromPages([
        `Contrat de leasing véhicule
        Durée : 48 mois
        Redevance mensuelle : CHF 520.00
        Valeur résiduelle : CHF 16'500.00
        Kilométrage annuel : 15'000 km`,
      ]),
    });

    expect(res.envelope.detectedKind).toBe('financing_contract');
    const payload = res.envelope.payload as FinancingContractExtraction;
    expect(payload.lenderName.value).toBe('Cembra Money Bank');
    expect(payload.lenderPhone.value).toBe('044 439 54 50');
    expect(payload.monthlyPayment.value).toBe(520);
    expect(payload.durationMonths.value).toBe(48);
  });

  it('splits multi-word automotive makes cleanly on Swiss/EU registration certificates and provides model autocomplete', async () => {
    expect(getModelsForMake('Volkswagen')).toContain('Golf');
    expect(splitKnownVehicleMakeAndModel('Mercedes-Benz Classe C 220d')).toEqual({
      make: 'Mercedes-Benz',
      model: 'Classe C 220d',
    });
    expect(splitKnownVehicleMakeAndModel('Alfa Romeo Tonale Hybrid')).toEqual({
      make: 'Alfa Romeo',
      model: 'Tonale Hybrid',
    });

    const pipeline = new ExtractionPipeline();
    const res = await pipeline.analyzeOcrResult({
      documentId: 'doc-reg-multiword',
      countryCode: 'CH',
      ocrResult: buildOcrResultFromPages([
        `PERMIS DE CIRCULATION
        01 Plaque : VD 555111
        21 Marque et type : Land Rover Defender 110
        23 N° de châssis : SALZA2BN7LH000123
        36 1ère mise en circulation : 12.05.2025
        Carburant : Hybride rechargeable`,
      ]),
    });
    expect(res.envelope.detectedKind).toBe('vehicle_registration');
    const payload = res.envelope.payload as VehicleRegistrationExtraction;
    expect(payload.make.value).toBe('Land Rover');
    expect(payload.model.value).toBe('Defender 110');
    expect(payload.fuelType.value).toBe('phev');
  });

  it('clusters geometric (x, y, width) PDF spans into exact columns for tables and insurance coverage parsing', async () => {
    const rows = clusterItemsIntoRows([
      { x: 40, y: 700, width: 70, str: 'Casco collision' },
      { x: 260, y: 700, width: 45, str: "CHF 1'000" },
      { x: 40, y: 680, width: 65, str: 'Bris de glace' },
      { x: 260, y: 680, width: 30, str: 'CHF 0' },
      { x: 40, y: 660, width: 75, str: 'Prime annuelle' },
      { x: 260, y: 660, width: 55, str: "CHF 1'620.00" },
    ]);

    expect(rows).toHaveLength(3);
    expect(rows[0]?.cells).toEqual(['Casco collision', "CHF 1'000"]);
    expect(rows[1]?.cells).toEqual(['Bris de glace', 'CHF 0']);
    expect(rows[2]?.cells).toEqual(['Prime annuelle', "CHF 1'620.00"]);

    const pipeline = new ExtractionPipeline();
    const res = await pipeline.analyzeOcrResult({
      documentId: 'doc-geom-ins',
      countryCode: 'CH',
      ocrResult: {
        source: 'pdf_native_text',
        warnings: [],
        pages: [
          {
            pageNumber: 1,
            rawText: "Contrat d'assurance auto\nResponsabilité civile",
            tables: [rows.map((r) => r.cells)],
          },
        ],
      },
    });
    expect(res.envelope.detectedKind).toBe('insurance_policy');
    const payload = res.envelope.payload as InsurancePolicyExtraction;
    expect(payload.annualPremium.value).toBe(1620);
    const fullCasco = payload.coverages.find((c) => c.category === 'full_casco');
    expect(fullCasco?.deductibleAmount).toBe(1000);
  });
});
