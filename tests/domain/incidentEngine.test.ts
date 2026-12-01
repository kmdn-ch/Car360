import { describe, expect, it } from 'vitest';
import { evaluateIncidentDecision } from '../../src/domain/engines/incidentEngine';
import type { FinancingContract, InsurancePolicy } from '../../src/domain/schemas';

const NOW = '2026-12-01T10:00:00.000Z';

function buildSyntheticPolicies(): InsurancePolicy[] {
  return [
    {
      id: 'pol-primary',
      vehicleId: 'veh-1',
      insurerName: 'Assurance HelvetiaDemo SA',
      policyNumber: 'POL-DEMO-1001',
      policyRole: 'primary_auto',
      excludedCountries: ['XX'],
      currency: 'CHF',
      startDate: '2026-01-01',
      endDate: '2027-12-31',
      autoRenew: true,
      cancellationNoticeDays: 90,
      annualPremium: 1800,
      monthlyPremium: 150,
      claimsPhone: '+41 800 000 111',
      emergencyPhoneAbroad: '+41 44 000 01 11',
      coverages: [
        {
          id: 'cov-rc',
          category: 'liability',
          label: 'Responsabilité civile',
          isCovered: true,
          deductibleAmount: 0,
          limitPerEvent: 100_000_000,
          limitPerYear: null,
          bonusProtected: true,
          affectsBonus: true,
          policeReportRequired: false,
          preApprovalRequired: false,
        },
        {
          id: 'cov-glass',
          category: 'glass',
          label: 'Casco partielle — Bris de glace plus',
          isCovered: true,
          deductibleAmount: 200,
          limitPerEvent: null,
          limitPerYear: null,
          bonusProtected: null,
          affectsBonus: false,
          policeReportRequired: false,
          preApprovalRequired: true,
        },
        {
          id: 'cov-parking',
          category: 'parking_damage',
          label: 'Dommages de parc',
          isCovered: true,
          deductibleAmount: 0,
          limitPerEvent: null,
          limitPerYear: null,
          bonusProtected: null,
          affectsBonus: false,
          policeReportRequired: true,
          preApprovalRequired: false,
        },
        {
          id: 'cov-full',
          category: 'full_casco',
          label: 'Casco complète (Collision)',
          isCovered: true,
          deductibleAmount: 500,
          limitPerEvent: null,
          limitPerYear: null,
          bonusProtected: true,
          affectsBonus: true,
          policeReportRequired: false,
          preApprovalRequired: false,
        },
      ],
      exclusions: [
        { id: 'ex-1', label: 'Assistance dépannage exclue' },
        { id: 'ex-2', label: 'Protection juridique exclue' },
      ],
      documentIds: [],
      createdAt: NOW,
      updatedAt: NOW,
    },
    {
      id: 'pol-comp',
      vehicleId: 'veh-1',
      insurerName: 'Protection Complémentaire Demo',
      policyNumber: 'COMP-DEMO-2002',
      policyRole: 'complementary',
      excludedCountries: [],
      currency: 'CHF',
      startDate: '2026-01-01',
      endDate: '2027-06-30',
      autoRenew: false,
      claimsPhone: '+41 800 000 222',
      claimsEmail: 'claims@example.invalid',
      coverages: [
        {
          id: 'cov-tire',
          category: 'tire_rim',
          label: 'Protection Pneus & Jantes',
          isCovered: true,
          deductibleAmount: 0,
          limitPerEvent: 600,
          limitPerYear: 2400,
          bonusProtected: null,
          affectsBonus: false,
          policeReportRequired: false,
          preApprovalRequired: false,
        },
        {
          id: 'cov-key',
          category: 'key_protection',
          label: 'Protection Clés',
          isCovered: true,
          deductibleAmount: 0,
          limitPerEvent: 500,
          limitPerYear: null,
          bonusProtected: null,
          affectsBonus: false,
          policeReportRequired: true,
          preApprovalRequired: false,
        },
      ],
      exclusions: [],
      documentIds: [],
      createdAt: NOW,
      updatedAt: NOW,
    },
    {
      id: 'pol-roadside',
      vehicleId: 'veh-1',
      insurerName: 'Club Dépannage Demo',
      policyNumber: 'ROAD-DEMO-3003',
      policyRole: 'roadside',
      excludedCountries: [],
      currency: 'CHF',
      startDate: '2026-01-01',
      endDate: '2027-12-31',
      autoRenew: true,
      emergencyPhoneLocal: '0800 000 333',
      emergencyPhoneAbroad: '+41 58 000 03 33',
      coverages: [
        {
          id: 'cov-road',
          category: 'roadside',
          label: 'Dépannage 24/7 Suisse & Europe',
          isCovered: true,
          deductibleAmount: 0,
          limitPerEvent: null,
          limitPerYear: null,
          bonusProtected: null,
          affectsBonus: false,
          policeReportRequired: false,
          preApprovalRequired: true,
        },
      ],
      exclusions: [],
      documentIds: [],
      createdAt: NOW,
      updatedAt: NOW,
    },
    {
      id: 'pol-expired',
      vehicleId: 'veh-1',
      insurerName: 'Ancien Assureur Expiré',
      policyNumber: 'OLD-999',
      policyRole: 'primary_auto',
      excludedCountries: [],
      currency: 'CHF',
      startDate: '2024-01-01',
      endDate: '2025-12-31',
      autoRenew: false,
      claimsPhone: '+41 800 999 999',
      coverages: [
        {
          id: 'cov-old-glass',
          category: 'glass',
          label: 'Ancien Bris de glace',
          isCovered: true,
          deductibleAmount: 0,
          limitPerEvent: null,
          limitPerYear: null,
          bonusProtected: null,
          affectsBonus: false,
          policeReportRequired: false,
          preApprovalRequired: false,
        },
      ],
      exclusions: [],
      documentIds: [],
      createdAt: NOW,
      updatedAt: NOW,
    },
  ];
}

const SYNTHETIC_LEASING: FinancingContract = {
  id: 'fin-1',
  vehicleId: 'veh-1',
  type: 'leasing',
  lenderName: 'Leasing Exemple SA',
  contractNumber: 'LSG-DEMO-55',
  lenderPhone: '+41 58 000 05 55',
  currency: 'CHF',
  startDate: '2026-01-01',
  endDate: '2030-12-31',
  downPayment: 2000,
  securityDeposit: 0,
  monthlyPayment: 550,
  damageNotificationThreshold: 1000,
  includedOptions: [],
  amortizationSchedule: [],
  documentIds: [],
  createdAt: NOW,
  updatedAt: NOW,
};

describe('IncidentDecisionEngine (deterministic)', () => {
  it('handles flagship case: windshield damaged while parked in a parking lot (CH)', () => {
    const result = evaluateIncidentDecision({
      scenario: 'windshield_damage',
      context: {
        dateIso: '2026-12-01',
        isParked: true,
        thirdPartyKnown: false,
        estimatedDamageAmount: 1200,
      },
      policies: buildSyntheticPolicies(),
      financingContracts: [SYNTHETIC_LEASING],
      countryCode: 'CH',
    });

    // Recommends dedicated Glass coverage over Parking or Full Casco, ignoring expired policy
    expect(result.recommendedOption).not.toBeNull();
    expect(result.recommendedOption?.policyId).toBe('pol-primary');
    expect(result.recommendedOption?.coverageCategory).toBe('glass');
    expect(result.recommendedOption?.deductibleAmount).toBe(200);
    expect(result.recommendedOption?.contactPhone).toBe('+41 800 000 111');
    expect(result.recommendedOption?.bonusSafe).toBe(true);

    // Expired policy must never be selected
    expect(
      result.alternativeOptions.some((o) => o.policyId === 'pol-expired')
    ).toBe(false);

    // Parked + unknown third party => recommends calling Swiss police 117
    expect(result.policeAdvice.urgency).toBe('recommended');
    expect(result.policeAdvice.policePhone).toBe('117');
    expect(result.policeAdvice.reasonKeys).toContain(
      'incident.police.reason.unknownThirdParty'
    );

    // Leasing damage >= 1000 => flags lender notification
    expect(result.financingNotification?.required).toBe(true);
    expect(result.financingNotification?.lenderPhone).toBe('+41 58 000 05 55');

    // Includes declare-before-repair and CGA disclaimer
    expect(result.checklistStepKeys).toContain(
      'incident.checklist.declareBeforeRepair'
    );
    expect(result.disclaimerKey).toBe('incident.disclaimer.cga');
  });

  it('routes breakdown to dedicated roadside policy and switches phone abroad', () => {
    const abroad = evaluateIncidentDecision({
      scenario: 'breakdown',
      context: {
        dateIso: '2026-12-01',
        isAbroad: true,
      },
      policies: buildSyntheticPolicies(),
      countryCode: 'CH',
    });

    expect(abroad.recommendedOption?.policyId).toBe('pol-roadside');
    expect(abroad.recommendedOption?.contactPhone).toBe('+41 58 000 03 33');
    expect(abroad.policeAdvice.policePhone).toBe('112');
  });

  it('routes tire damage to complementary policy with CHF 0 deductible before full casco', () => {
    const res = evaluateIncidentDecision({
      scenario: 'tire_damage',
      context: { dateIso: '2026-12-01' },
      policies: buildSyntheticPolicies(),
      countryCode: 'CH',
    });

    expect(res.recommendedOption?.policyId).toBe('pol-comp');
    expect(res.recommendedOption?.coverageCategory).toBe('tire_rim');
    expect(res.recommendedOption?.deductibleAmount).toBe(0);
  });

  it('enforces mandatory police call on theft, injuries, or policy requirement (FR profile)', () => {
    const keyLoss = evaluateIncidentDecision({
      scenario: 'key_loss_theft',
      context: { dateIso: '2026-12-01', thirdPartyKnown: false },
      policies: buildSyntheticPolicies(),
      countryCode: 'FR',
    });

    expect(keyLoss.policeAdvice.urgency).toBe('mandatory');
    expect(keyLoss.policeAdvice.policePhone).toBe('17');
    expect(keyLoss.policeAdvice.reasonKeys).toContain(
      'incident.police.reason.policyRequirement'
    );

    const injuredCollision = evaluateIncidentDecision({
      scenario: 'collision',
      context: { dateIso: '2026-12-01', hasInjuries: true },
      policies: buildSyntheticPolicies(),
      countryCode: 'CH',
    });

    expect(injuredCollision.policeAdvice.urgency).toBe('mandatory');
    expect(injuredCollision.policeAdvice.policePhone).toBe('117');
    expect(injuredCollision.policeAdvice.medicalPhone).toBe('144');
  });
});
