import { describe, expect, it } from 'vitest';
import { evaluateIncidentDecision } from '../../src/domain/engines';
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
});
