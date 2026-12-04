import { describe, expect, it } from 'vitest';
import { evaluateIncidentDecision } from '../../src/domain/engines';
import {
  getOfficialCodeForField,
  getRegistrationNomenclatureForCountry,
} from '../../src/domain/presets/registrationNomenclature';
import {
  createEmptyGarageState,
  type InsurancePolicyExtraction,
  type VehicleRegistrationExtraction,
  type WarrantyExtraction,
} from '../../src/domain/schemas';
import {
  ExtractionPipeline,
  applyValidatedExtractionToGarage,
  buildOcrResultFromPages,
  classifyDocumentByTemplateAssumptions,
  countRecognizedRegistrationCodes,
  evaluateTemplateCompletion,
} from '../../src/intelligence';

describe('Dedicated extraction templates (Carte grise, Assurance, Garantie)', () => {
  it('sorts all 11 Swiss Permis de circulation template fields cleanly and distinguishes matricule from plate', async () => {
    const pipeline = new ExtractionPipeline();
    const swissRegistrationScan = `
      PERMIS DE CIRCULATION — CONFÉDÉRATION SUISSE
      01 Plaque d'immatriculation : VD 654321
      18 N° de matricule : 456.789.012
      19 Genre de véhicule : Voiture de tourisme
      21 Marque et type : Skoda Octavia Combi 2.0 TDI
      23 N° de châssis : TMBJJ7NX0NY012345
      26 Couleur : Bleu métallisé
      27 Nombre de places : 5
      30 Poids à vide : 1'520 kg
      33 Poids total : 2'150 kg
      36 1re mise en circulation : 10.06.2022
      37 Cylindrée : 1'968 cm³
      39 Expertises : 12.05.2024 / 14.05.2025
      76 Puissance : 110 kW
      Carburant : Diesel
    `;

    const res = await pipeline.analyzeOcrResult({
      documentId: 'doc-tpl-reg',
      countryCode: 'CH',
      ocrResult: buildOcrResultFromPages([swissRegistrationScan], 'os_ocr'),
    });

    expect(res.envelope.detectedKind).toBe('vehicle_registration');
    const p = res.envelope.payload as VehicleRegistrationExtraction;

    expect(p.vehicleType.value).toBe('Voiture de tourisme');
    expect(p.make.value).toBe('Škoda');
    expect(p.model.value).toBe('Octavia Combi 2.0 TDI');
    expect(p.displacementCc.value).toBe(1968);
    expect(p.color.value).toBe('Bleu métallisé');
    expect(p.firstRegistrationDate.value).toBe('2022-06-10');
    expect(p.plateNumber.value).toBe('VD 654321');
    expect(p.grossWeightKg.value).toBe(2150);
    expect(p.seatsCount.value).toBe(5);
    expect(p.registrationSerial.value).toBe('456.789.012');
    expect(p.registrationSerial.value).not.toBe(p.plateNumber.value);
    expect(p.vin.value).toBe('TMBJJ7NX0NY012345');
    expect(p.lastInspectionDate.value).toBe('2025-05-14');

    const chCompletion = evaluateTemplateCompletion(res.envelope, 'CH');
    expect(chCompletion?.matchedCount).toBe(11);
    expect(chCompletion?.totalCount).toBe(11);
    expect(chCompletion?.missingLabelKeys).toEqual([]);

    const frCompletion = evaluateTemplateCompletion(res.envelope, 'FR');
    expect(frCompletion?.totalCount).toBe(10);

    const applied = applyValidatedExtractionToGarage({
      state: createEmptyGarageState({ countryCode: 'CH' }),
      vehicleId: 'veh-tpl-1',
      envelope: res.envelope,
    });
    const vehicle = applied.nextState.vehicles[0];
    expect(vehicle?.vehicleType).toBe('Voiture de tourisme');
    expect(vehicle?.grossWeightKg).toBe(2150);
    expect(vehicle?.seatsCount).toBe(5);
    expect(vehicle?.lastInspectionDate).toBe('2025-05-14');
    expect(vehicle?.registrationSerial).toBe('456.789.012');
    expect(vehicle?.plateNumber).toBe('VD 654321');
  });

  it('sorts scanned insurance contract template fields (startDate, policyNumber, coverages, phone & reporting procedure)', async () => {
    const pipeline = new ExtractionPipeline();
    const scannedInsurance = `
      POLICE D'ASSURANCE AUTOMOBILE
      Assureur : Vaudoise Assurances
      N° de police : 44556677
      Plaque : VD 654321
      Début du contrat : 01.01.2026
      Échéance : 31.12.2026
      Prime annuelle : CHF 1'380.00
      Responsabilité civile · Franchise CHF 0
      Casco complète · Franchise CHF 500
      Bris de glace · Franchise CHF 0
      En cas de sinistre :
      Déclarer immédiatement par téléphone 24/7 au 0800 811 911 ou en ligne avant toute réparation.
      En cas de vol ou vandalisme, faire établir un rapport de police sous 24h.
    `;

    const res = await pipeline.analyzeOcrResult({
      documentId: 'doc-tpl-ins',
      countryCode: 'CH',
      knownPlateNumber: 'VD 654321',
      ocrResult: buildOcrResultFromPages([scannedInsurance], 'os_ocr'),
    });

    expect(res.envelope.detectedKind).toBe('insurance_policy');
    const p = res.envelope.payload as InsurancePolicyExtraction;
    expect(p.startDate.value).toBe('2026-01-01');
    expect(p.policyNumber.value).toBe('44556677');
    expect(p.coverages.some((c) => c.category === 'glass')).toBe(true);
    expect(p.coverages.some((c) => c.category === 'full_casco')).toBe(true);
    expect(p.emergencyPhoneLocal.value).toBe('0800 811 911');
    expect(p.claimsProcedure.value).toContain('Déclarer immédiatement');
    expect(p.claimsProcedure.value).toContain('rapport de police');

    const completion = evaluateTemplateCompletion(res.envelope, 'CH');
    expect(completion?.matchedCount).toBe(4);
    expect(completion?.totalCount).toBe(4);

    const applied = applyValidatedExtractionToGarage({
      state: createEmptyGarageState({ countryCode: 'CH' }),
      vehicleId: 'veh-tpl-ins',
      envelope: res.envelope,
    });
    const policy = applied.nextState.insurancePolicies[0];
    expect(policy?.claimsProcedure).toContain('Déclarer immédiatement');

    const decision = evaluateIncidentDecision({
      scenario: 'windshield_damage',
      context: { dateIso: '2026-06-15', isParked: true },
      policies: applied.nextState.insurancePolicies,
      countryCode: 'CH',
    });
    expect(decision.recommendedOption?.claimsProcedure).toContain(
      'Déclarer immédiatement'
    );
  });

  it('sorts warranty certificate template fields (startDate, policyNumber, coverages, phone & reporting procedure)', async () => {
    const pipeline = new ExtractionPipeline();
    const scannedWarranty = `
      CERTIFICAT D'EXTENSION DE GARANTIE VÉHICULE
      Prestataire : AlpinGarant SA
      N° de police : GAR-2025-99881
      Plaque : VD 654321
      Validité : du 01.03.2025 au 01.03.2028
      Plafond : jusqu'à 120'000 km
      Couverture : Moteur, boîte de vitesses, système électrique et pièces et main-d'œuvre
      Faire valoir la garantie :
      Contacter le service garantie au +41 44 555 22 11 ou sinistres@alpingarant.example avant toute réparation avec devis et carnet d'entretien.
    `;

    const res = await pipeline.analyzeOcrResult({
      documentId: 'doc-tpl-war',
      countryCode: 'CH',
      knownPlateNumber: 'VD 654321',
      ocrResult: buildOcrResultFromPages([scannedWarranty], 'os_ocr'),
    });

    expect(res.envelope.detectedKind).toBe('warranty_certificate');
    const p = res.envelope.payload as WarrantyExtraction;
    expect(p.startDate.value).toBe('2025-03-01');
    expect(p.endDate.value).toBe('2028-03-01');
    expect(p.policyNumber.value).toBe('GAR-2025-99881');
    expect(p.coverageSummary.value).toContain('Moteur');
    expect(p.claimsPhone.value).toBe('+41 44 555 22 11');
    expect(p.claimsEmail.value).toBe('sinistres@alpingarant.example');
    expect(p.claimsProcedure.value).toContain('avant toute réparation');

    const completion = evaluateTemplateCompletion(res.envelope, 'CH');
    expect(completion?.matchedCount).toBe(4);
    expect(completion?.totalCount).toBe(4);

    const applied = applyValidatedExtractionToGarage({
      state: createEmptyGarageState({ countryCode: 'CH' }),
      vehicleId: 'veh-tpl-war',
      envelope: res.envelope,
    });
    const warranty = applied.nextState.warranties[0];
    expect(warranty?.policyNumber).toBe('GAR-2025-99881');
    expect(warranty?.startDate).toBe('2025-03-01');
    expect(warranty?.claimsPhone).toBe('+41 44 555 22 11');
    expect(warranty?.claimsProcedure).toContain('avant toute réparation');
  });

  it('classifies a headerless, OCR-noisy registration photo (IMG_4821.jpg) as vehicle_registration by field assumptions with high confidence', async () => {
    // No "Permis de circulation" or "Carte grise" title, generic camera filename, star-wrapped spaced VIN, short Swiss dates, missing field labels
    const messyPhotoOcr = `
      VD 998877
      456.789.012
      Voiture de tourisme
      AUDI Q3 35 TFSI
      *WAU ZZZ F3X M1 123456*
      gris métallisé
      27 5
      33 2'150
      36 14.03.23
      37 1'498
      39 08.04.25
      76 110
    `;

    const ocrResult = buildOcrResultFromPages([messyPhotoOcr], 'wasm_ocr');
    const assumption = classifyDocumentByTemplateAssumptions({
      ocrResult,
      countryCode: 'CH',
      filename: 'IMG_4821.jpg',
    });

    expect(assumption.bestKind).toBe('vehicle_registration');
    expect(assumption.confidence).toBeGreaterThanOrEqual(0.85);

    const pipeline = new ExtractionPipeline();
    const res = await pipeline.analyzeOcrResult({
      documentId: 'doc-headerless-reg',
      countryCode: 'CH',
      filename: 'IMG_4821.jpg',
      ocrResult,
    });
    expect(res.envelope.detectedKind).toBe('vehicle_registration');
    expect(res.envelope.classificationConfidence).toBeGreaterThanOrEqual(0.85);
    const p = res.envelope.payload as VehicleRegistrationExtraction;
    expect(p.plateNumber.value).toBe('VD 998877');
    expect(p.registrationSerial.value).toBe('456.789.012');
    expect(p.vehicleType.value).toBe('Voiture de tourisme');
    expect(p.make.value).toBe('Audi');
    expect(p.model.value).toBe('Q3 35 TFSI');
    expect(p.vin.value).toBe('WAUZZZF3XM1123456');
    expect(p.color.value).toBe('gris métallisé');
    expect(p.seatsCount.value).toBe(5);
    expect(p.grossWeightKg.value).toBe(2150);
    expect(p.firstRegistrationDate.value).toBe('2023-03-14');
    expect(p.displacementCc.value).toBe(1498);
    expect(p.lastInspectionDate.value).toBe('2025-04-08');
    expect(p.powerKw.value).toBe(110);
  });

  it('classifies a headerless scan containing a policy number and claims coverages as insurance_policy by assumptions', () => {
    const headerlessPolicy = `
      N° de police : 77889911
      Début : 01.01.2026
      Responsabilité civile · Franchise 0
      Casco partielle · Franchise 200
      Bris de glace · Franchise 0
      Dommages de parc · Franchise 0
      En cas de sinistre : appeler le 0800 809 809
    `;
    const assumption = classifyDocumentByTemplateAssumptions({
      ocrResult: buildOcrResultFromPages([headerlessPolicy], 'wasm_ocr'),
      countryCode: 'CH',
      filename: 'scan_002.pdf',
    });
    expect(assumption.bestKind).toBe('insurance_policy');
    expect(assumption.confidence).toBeGreaterThanOrEqual(0.8);
    expect(assumption.payloads.insurance_policy.policyNumber.value).toBe(
      '77889911'
    );
    expect(
      assumption.payloads.insurance_policy.coverages.length
    ).toBeGreaterThanOrEqual(3);
  });

  it('uses official CH (15..78) and EU (A..X.1) nomenclature codes to split multi-code horizontal rows and reject trap fields', () => {
    expect(getOfficialCodeForField('plateNumber', 'CH')).toBe('15');
    expect(getOfficialCodeForField('plateNumber', 'FR')).toBe('A');
    expect(getRegistrationNomenclatureForCountry('CH').primaryStandard).toBe('CH');
    expect(getRegistrationNomenclatureForCountry('FR').primaryStandard).toBe('EU');

    // Swiss OFROU compact multi-code scan with trap codes (01 owner, 24 homologation, 30 empty weight, 32 payload, 35 train weight, 55 roof load, 78 kW/kg)
    const chNomenclatureScan = buildOcrResultFromPages([
      `01 AlpinDemo Conducteur
      15 GE 334455   18 987.654.321
      21 BMW X3 xDrive20d
      23 WBAUZ35090N123456   24 1BC999
      25 Break   26 Blanc   27 5
      30 1520   32 580   33 2100   35 3900   55 75
      36 18.02.2022   37 1995   39 20.03.2025
      72 B6d   76 140   78 0.092`,
    ]);
    expect(countRecognizedRegistrationCodes(chNomenclatureScan)).toBeGreaterThanOrEqual(12);
    const chRes = classifyDocumentByTemplateAssumptions({
      ocrResult: chNomenclatureScan,
      countryCode: 'CH',
      filename: 'IMG_001.jpg',
    });
    expect(chRes.bestKind).toBe('vehicle_registration');
    expect(chRes.confidence).toBeGreaterThanOrEqual(0.9);
    const chP = chRes.payloads.vehicle_registration;
    expect(chP.plateNumber.value).toBe('GE 334455');
    expect(chP.registrationSerial.value).toBe('987.654.321');
    expect(chP.make.value).toBe('BMW');
    expect(chP.model.value).toBe('X3 xDrive20d');
    expect(chP.vehicleType.value).toBe('Break');
    expect(chP.color.value).toBe('Blanc');
    expect(chP.seatsCount.value).toBe(5);
    expect(chP.grossWeightKg.value).toBe(2100);
    expect(chP.powerKw.value).toBe(140);
    expect(chP.displacementCc.value).toBe(1995);
    expect(chP.lastInspectionDate.value).toBe('2025-03-20');

    // EU Directive 1999/37/CE compact multi-code scan with trap codes (C.1, I, D.2, F.3, G.1, P.6, S.2)
    const euNomenclatureScan = buildOcrResultFromPages([
      `A AB-789-EF   B 10/03/2024
      C.1 DUPONT DEMO   I 12/03/2024
      D.1 RENAULT   D.2 RFB00123   D.3 AUSTRAL E-TECH
      E VF1RFB00165987654   K e2*2007/46*0123
      F.1 2050   F.2 2050   F.3 3550   G.1 1510
      J.1 VP   J.3 CI
      P.1 1199   P.2 147   P.3 EH   P.6 7
      S.1 5   S.2 0   X.1 10/03/2028`,
    ]);
    expect(countRecognizedRegistrationCodes(euNomenclatureScan)).toBeGreaterThanOrEqual(12);
    const euRes = classifyDocumentByTemplateAssumptions({
      ocrResult: euNomenclatureScan,
      countryCode: 'FR',
      filename: 'scan_doc.jpg',
    });
    expect(euRes.bestKind).toBe('vehicle_registration');
    expect(euRes.confidence).toBeGreaterThanOrEqual(0.9);
    const euP = euRes.payloads.vehicle_registration;
    expect(euP.plateNumber.value).toBe('AB-789-EF');
    expect(euP.firstRegistrationDate.value).toBe('2024-03-10');
    expect(euP.make.value).toBe('Renault');
    expect(euP.model.value).toBe('AUSTRAL E-TECH');
    expect(euP.vin.value).toBe('VF1RFB00165987654');
    expect(euP.grossWeightKg.value).toBe(2050);
    expect(euP.vehicleType.value).toBe('VP');
    expect(euP.displacementCc.value).toBe(1199);
    expect(euP.powerKw.value).toBe(147);
    expect(euP.fuelType.value).toBe('hybrid');
    expect(euP.seatsCount.value).toBe(5);
    expect(euP.lastInspectionDate.value).toBe('2028-03-10');
  });
});
