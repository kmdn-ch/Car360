import { describe, expect, it } from 'vitest';
import {
  detectInsurerPresetInText,
  formatPhoneToInternational,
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
import {
  createEmptyGarageState,
  type FinancingContractExtraction,
  type InsurancePolicyExtraction,
  type VehicleRegistrationExtraction,
} from '../../src/domain/schemas';
import {
  ExtractionPipeline,
  applyValidatedExtractionToGarage,
  buildOcrResultFromPages,
  clusterItemsIntoRows,
  isLikelyLicensePlate,
} from '../../src/intelligence';
import { resolveBrandBadgeMeta } from '../../src/shared/components/BrandBadge';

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

  it('never confuses Swiss/EU vehicle license plates with insurance policy numbers or leasing contract numbers', async () => {
    expect(isLikelyLicensePlate('VD 900123')).toBe(true);
    expect(isLikelyLicensePlate('GE 456 789')).toBe(true);
    expect(isLikelyLicensePlate('AB-123-CD')).toBe(true);
    expect(isLikelyLicensePlate('CUSTOM-99', 'CUSTOM-99')).toBe(true);
    expect(isLikelyLicensePlate('POL-99001122')).toBe(false);
    expect(isLikelyLicensePlate('123 456 789')).toBe(false);

    const pipeline = new ExtractionPipeline();
    const plateNearPolicyDoc = `
      Contrat d'assurance auto Smile
      N° de police
      VD 900123
      Plaque d'immatriculation : VD 900123
      N° de contrat : 88442211   Plaque : VD 900123
      Responsabilité civile · Casco complète · Bris de glace
      Prime annuelle : CHF 1'420.00
    `;
    const res = await pipeline.analyzeOcrResult({
      documentId: 'doc-plate-guard',
      countryCode: 'CH',
      knownPlateNumber: 'VD 900123',
      ocrResult: buildOcrResultFromPages([plateNearPolicyDoc]),
    });
    expect(res.envelope.detectedKind).toBe('insurance_policy');
    const payload = res.envelope.payload as InsurancePolicyExtraction;
    // Must ignore "VD 900123" under "N° de police" and pick the real contract ID "88442211"
    expect(payload.policyNumber.value).toBe('88442211');
  });

  it('resolves distinct monogram badges for preloaded insurers, lenders and vehicles, and falls back to generic icons for custom entries', () => {
    expect(resolveBrandBadgeMeta('insurer', 'Smile', 'CH')?.code).toBe('SM');
    expect(resolveBrandBadgeMeta('insurer', 'TCS Livret ETI / ETI+', 'CH')?.code).toBe('ETI');
    expect(resolveBrandBadgeMeta('insurer', 'Assureur Inconnu SA', 'CH')).toBeNull();

    expect(resolveBrandBadgeMeta('lender', 'AMAG Leasing', 'CH')?.code).toBe('AM');
    expect(resolveBrandBadgeMeta('lender', 'Banque Locale Perso', 'CH')).toBeNull();

    expect(resolveBrandBadgeMeta('vehicle', 'Mercedes-Benz')?.code).toBe('MB');
    expect(resolveBrandBadgeMeta('vehicle', 'AlpinDemo Custom')).toBeNull();
  });

  it('adjusts international coverage phone numbers (TCS Livret ETI+) to +41 format and extracts policy/member IDs from tables and headers', async () => {
    expect(formatPhoneToInternational('058 827 22 20', 'CH')).toBe('+41 58 827 22 20');
    expect(formatPhoneToInternational('0041 58 827 22 20', 'CH')).toBe('+41 58 827 22 20');
    expect(formatPhoneToInternational('00800 16 16 16 16', 'CH')).toBe('00800 16 16 16 16');

    const pipeline = new ExtractionPipeline();
    const etiDoc = `
      Touring Club Suisse
      Livret ETI Monde — Couverture internationale
      N° de membre : 88 412 099
      Plaque : VD 900123
      Valable du 01.01.2026 au 31.12.2026
      Prime annuelle : CHF 189.00
      Assistance monde et rapatriement 24/7
      Dépannage en Suisse : 0800 140 140
    `;
    const etiRes = await pipeline.analyzeOcrResult({
      documentId: 'doc-tcs-eti',
      countryCode: 'CH',
      filename: 'TCS Monde ETI.pdf',
      knownPlateNumber: 'VD 900123',
      ocrResult: buildOcrResultFromPages([etiDoc]),
    });

    expect(etiRes.envelope.detectedKind).toBe('insurance_policy');
    const etiPayload = etiRes.envelope.payload as InsurancePolicyExtraction;
    expect(etiPayload.insurerName.value).toBe('TCS Livret ETI / ETI+');
    expect(etiPayload.policyNumber.value).toBe('88 412 099');
    expect(etiPayload.emergencyPhoneAbroad.value).toBe('+41 58 827 22 20');
    expect(etiPayload.emergencyPhoneLocal.value).toBe('+41 58 827 22 20');
    expect(etiPayload.coverages.some((c) => c.category === 'roadside')).toBe(true);

    // Columnar PDF table where policy number is directly below header, beside a date and plate
    const tableRes = await pipeline.analyzeOcrResult({
      documentId: 'doc-table-pol',
      countryCode: 'CH',
      knownPlateNumber: 'GE 554433',
      ocrResult: {
        source: 'pdf_native_text',
        warnings: [],
        pages: [
          {
            pageNumber: 1,
            rawText: "Police d'assurance auto Smile\nResponsabilité civile\nCasco complète",
            tables: [
              [
                ['N° de police', 'Début', 'Plaque'],
                ['99120456', '09.12.2026', 'GE 554433'],
              ],
            ],
          },
        ],
      },
    });
    const tablePayload = tableRes.envelope.payload as InsurancePolicyExtraction;
    expect(tablePayload.policyNumber.value).toBe('99120456');
  });

  it('extracts all technical vehicle specs from multi-line smartphone photo OCR of Swiss Permis de circulation and French Carte grise', async () => {
    const pipeline = new ExtractionPipeline();

    // Simulated mobile camera OCR of a Swiss Permis de circulation (values on next lines, OCR O/I confusion in VIN, Swiss apostrophe cc, no repeated kW)
    const chPhotoOcr = `
      PERMIS DE CIRCULATION
      01 Plaque
      VD 778899
      18 N° matricule
      123.456.789
      21 Marque et type
      VOLKSWAGEN GOLF 1.5 eTSI
      23 N° de châssis
      WVWZZZCDZOI123456
      24 Réception par type : 1VC892
      26 Couleur
      Gris lunaire
      36 1re mise en circulation
      15.04.2023
      37 Cylindrée (cm³)
      1'498
      76 Puissance (kW)
      110.5
      Carburant : Hybride
    `;
    const chRes = await pipeline.analyzeOcrResult({
      documentId: 'doc-reg-photo-ch',
      countryCode: 'CH',
      ocrResult: buildOcrResultFromPages([chPhotoOcr], 'os_ocr'),
    });

    expect(chRes.envelope.detectedKind).toBe('vehicle_registration');
    const chPayload = chRes.envelope.payload as VehicleRegistrationExtraction;
    expect(chPayload.make.value).toBe('Volkswagen');
    expect(chPayload.model.value).toBe('GOLF 1.5 eTSI');
    expect(chPayload.plateNumber.value).toBe('VD 778899');
    // OCR "O" and "I" normalized cleanly to "0" and "1" in labeled VIN
    expect(chPayload.vin.value).toBe('WVWZZZCDZ01123456');
    expect(chPayload.registrationSerial.value).toBe('123.456.789');
    expect(chPayload.color.value).toBe('Gris lunaire');
    expect(chPayload.firstRegistrationDate.value).toBe('2023-04-15');
    expect(chPayload.displacementCc.value).toBe(1498);
    expect(chPayload.powerKw.value).toBe(110.5);
    expect(chPayload.fuelType.value).toBe('hybrid');

    // Applying validated extraction persists all technical specs + auto-derived year
    const applied = applyValidatedExtractionToGarage({
      state: createEmptyGarageState({ countryCode: 'CH' }),
      vehicleId: 'veh-ch-1',
      envelope: chRes.envelope,
    });
    const veh = applied.nextState.vehicles[0];
    expect(veh?.year).toBe(2023);
    expect(veh?.color).toBe('Gris lunaire');
    expect(veh?.registrationSerial).toBe('123.456.789');
    expect(veh?.powerKw).toBe(110.5);
    expect(veh?.displacementCc).toBe(1498);

    // French Carte grise photo OCR (P.2 without kW suffix, P.1 with space, P.3 GO)
    const frPhotoOcr = `
      CERTIFICAT D'IMMATRICULATION
      A AB-456-CD
      B 22/09/2024
      D.1 PEUGEOT
      D.3 3008 ALLURE
      E VF3MCYHZ0RS123456
      P.1 1 499
      P.2 96
      P.3 GO
    `;
    const frRes = await pipeline.analyzeOcrResult({
      documentId: 'doc-reg-photo-fr',
      countryCode: 'FR',
      ocrResult: buildOcrResultFromPages([frPhotoOcr], 'os_ocr'),
    });
    const frPayload = frRes.envelope.payload as VehicleRegistrationExtraction;
    expect(frPayload.plateNumber.value).toBe('AB-456-CD');
    expect(frPayload.firstRegistrationDate.value).toBe('2024-09-22');
    expect(frPayload.make.value).toBe('Peugeot');
    expect(frPayload.model.value).toBe('3008 ALLURE');
    expect(frPayload.displacementCc.value).toBe(1499);
    expect(frPayload.powerKw.value).toBe(96);
    expect(frPayload.fuelType.value).toBe('diesel');
  });
});
