import { getCountryProfile, type CountryProfile } from '../presets/countries';
import type { CountryCode } from '../schemas/common';
import type { FinancingContract } from '../schemas/financing';
import type {
  CoverageCategory,
  CoverageRule,
  InsurancePolicy,
} from '../schemas/insurance';

export type IncidentScenario =
  | 'windshield_damage'
  | 'parking_damage'
  | 'collision'
  | 'hail_natural'
  | 'animal_marten'
  | 'theft_vandalism'
  | 'tire_damage'
  | 'rim_damage'
  | 'key_loss_theft'
  | 'breakdown'
  | 'legal_dispute'
  | 'interior_damage';

export interface IncidentContext {
  dateIso: string; // YYYY-MM-DD
  isParked?: boolean;
  thirdPartyKnown?: boolean;
  hasInjuries?: boolean;
  onHighway?: boolean;
  isAbroad?: boolean;
  estimatedDamageAmount?: number;
}

export interface RankedCoverageOption {
  policyId: string;
  insurerName: string;
  policyNumber?: string;
  coverageId: string;
  coverageCategory: CoverageCategory;
  coverageLabel: string;
  deductibleAmount: number | null;
  limitPerEvent: number | null;
  currency: string;
  bonusSafe: boolean;
  preApprovalRequired: boolean;
  policeReportRequired: boolean;
  contactPhone?: string;
  claimsEmail?: string;
  claimsProcedure?: string;
  reasonKeys: string[];
  score: number;
}

export type PoliceUrgency = 'mandatory' | 'recommended' | 'not_required';

export interface PoliceAdvice {
  urgency: PoliceUrgency;
  policePhone: string;
  medicalPhone?: string;
  europeanEmergencyPhone: string;
  reasonKeys: string[];
}

export interface FinancingNotificationAdvice {
  contractId: string;
  lenderName?: string;
  lenderPhone?: string;
  lenderEmail?: string;
  thresholdAmount?: number;
  currency: string;
  required: boolean;
  reasonKey: string;
}

export interface IncidentDecisionResult {
  scenario: IncidentScenario;
  countryProfile: CountryProfile;
  recommendedOption: RankedCoverageOption | null;
  alternativeOptions: RankedCoverageOption[];
  policeAdvice: PoliceAdvice;
  financingNotification: FinancingNotificationAdvice | null;
  checklistStepKeys: string[];
  disclaimerKey: string;
}

const SCENARIO_CATEGORY_PRIORITY: Record<IncidentScenario, CoverageCategory[]> =
  {
    windshield_damage: ['glass', 'partial_casco', 'parking_damage', 'full_casco'],
    parking_damage: ['parking_damage', 'full_casco'],
    collision: ['full_casco', 'liability'],
    hail_natural: ['partial_casco', 'full_casco'],
    animal_marten: ['partial_casco', 'full_casco'],
    theft_vandalism: ['partial_casco', 'full_casco'],
    tire_damage: ['tire_rim', 'full_casco'],
    rim_damage: ['tire_rim', 'parking_damage', 'full_casco'],
    key_loss_theft: ['key_protection', 'partial_casco', 'full_casco'],
    breakdown: ['roadside'],
    legal_dispute: ['legal_protection'],
    interior_damage: ['other', 'full_casco'],
  };

const BONUS_NEUTRAL_CATEGORIES = new Set<CoverageCategory>([
  'glass',
  'partial_casco',
  'roadside',
  'legal_protection',
  'tire_rim',
  'key_protection',
  'parking_damage',
]);

function isPolicyActiveOn(policy: InsurancePolicy, dateIso: string): boolean {
  if (policy.startDate > dateIso) return false;
  if (policy.endDate && policy.endDate < dateIso) return false;
  return true;
}

function isBonusSafe(rule: CoverageRule): boolean {
  if (rule.affectsBonus === false) return true;
  if (rule.bonusProtected === true) return true;
  if (rule.affectsBonus === true) return false;
  return BONUS_NEUTRAL_CATEGORIES.has(rule.category);
}

function pickContactPhone(
  policy: InsurancePolicy,
  isAbroad: boolean
): string | undefined {
  if (isAbroad) {
    return (
      policy.emergencyPhoneAbroad ||
      policy.emergencyPhoneLocal ||
      policy.claimsPhone
    );
  }
  return (
    policy.claimsPhone ||
    policy.emergencyPhoneLocal ||
    policy.emergencyPhoneAbroad
  );
}

function evaluatePoliceAdvice(
  scenario: IncidentScenario,
  context: IncidentContext,
  topOption: RankedCoverageOption | null,
  countryProfile: CountryProfile
): PoliceAdvice {
  const mandatoryReasons: string[] = [];
  const recommendedReasons: string[] = [];

  if (context.hasInjuries) {
    mandatoryReasons.push('incident.police.reason.injuries');
  }
  if (scenario === 'theft_vandalism') {
    mandatoryReasons.push('incident.police.reason.theftVandalism');
  }
  if (topOption?.policeReportRequired) {
    mandatoryReasons.push('incident.police.reason.policyRequirement');
  }
  if (context.onHighway) {
    recommendedReasons.push('incident.police.reason.highway');
  }
  if (context.thirdPartyKnown === false && (context.isParked || scenario === 'parking_damage' || scenario === 'windshield_damage' || scenario === 'collision')) {
    recommendedReasons.push('incident.police.reason.unknownThirdParty');
  }
  if (scenario === 'animal_marten') {
    recommendedReasons.push('incident.police.reason.wildAnimal');
  }

  let urgency: PoliceUrgency = 'not_required';
  let reasonKeys: string[] = [];
  if (mandatoryReasons.length > 0) {
    urgency = 'mandatory';
    reasonKeys = [...mandatoryReasons, ...recommendedReasons];
  } else if (recommendedReasons.length > 0) {
    urgency = 'recommended';
    reasonKeys = recommendedReasons;
  }

  return {
    urgency,
    policePhone: context.isAbroad
      ? countryProfile.europeanEmergencyPhone
      : countryProfile.policePhone,
    medicalPhone: context.hasInjuries
      ? context.isAbroad
        ? countryProfile.europeanEmergencyPhone
        : countryProfile.medicalPhone
      : undefined,
    europeanEmergencyPhone: countryProfile.europeanEmergencyPhone,
    reasonKeys,
  };
}

function evaluateFinancingNotification(
  scenario: IncidentScenario,
  context: IncidentContext,
  financingContracts: FinancingContract[]
): FinancingNotificationAdvice | null {
  const activeLeasing = financingContracts.find(
    (c) =>
      c.type === 'leasing' &&
      c.startDate <= context.dateIso &&
      (!c.endDate || c.endDate >= context.dateIso)
  );
  if (!activeLeasing) return null;

  const damageScenarios = new Set<IncidentScenario>([
    'collision',
    'parking_damage',
    'theft_vandalism',
    'hail_natural',
    'windshield_damage',
  ]);
  if (!damageScenarios.has(scenario)) return null;

  const threshold = activeLeasing.damageNotificationThreshold;
  const exceedsThreshold =
    threshold !== undefined &&
    context.estimatedDamageAmount !== undefined &&
    context.estimatedDamageAmount >= threshold;

  const isMajorIncident =
    scenario === 'collision' || scenario === 'theft_vandalism';

  if (exceedsThreshold || isMajorIncident || threshold !== undefined) {
    return {
      contractId: activeLeasing.id,
      lenderName: activeLeasing.lenderName,
      lenderPhone: activeLeasing.lenderPhone,
      lenderEmail: activeLeasing.lenderEmail,
      thresholdAmount: threshold,
      currency: activeLeasing.currency,
      required: exceedsThreshold || isMajorIncident,
      reasonKey: exceedsThreshold
        ? 'incident.financing.reason.aboveThreshold'
        : 'incident.financing.reason.checkThreshold',
    };
  }

  return null;
}

function buildChecklistStepKeys(
  scenario: IncidentScenario,
  context: IncidentContext,
  topOption: RankedCoverageOption | null,
  policeAdvice: PoliceAdvice,
  financingNotification: FinancingNotificationAdvice | null
): string[] {
  const steps: string[] = [];

  if (context.hasInjuries || context.onHighway || scenario === 'collision' || scenario === 'breakdown') {
    steps.push('incident.checklist.secureArea');
  }
  if (policeAdvice.urgency !== 'not_required') {
    steps.push('incident.checklist.contactPolice');
  }
  if (scenario !== 'legal_dispute') {
    steps.push('incident.checklist.takePhotos');
  }
  if (context.isParked || scenario === 'parking_damage' || scenario === 'collision') {
    steps.push('incident.checklist.gatherWitnesses');
  }
  if (scenario === 'collision' && context.thirdPartyKnown !== false) {
    steps.push('incident.checklist.fillEuropeanStatement');
  }
  if (topOption?.preApprovalRequired || scenario === 'windshield_damage' || scenario === 'breakdown') {
    steps.push('incident.checklist.declareBeforeRepair');
  } else if (topOption) {
    steps.push('incident.checklist.contactInsurer');
  } else {
    steps.push('incident.checklist.verifyPoliciesManually');
  }
  if (financingNotification) {
    steps.push('incident.checklist.notifyLender');
  }

  return steps;
}

/**
 * Pure, 100% deterministic incident recommendation engine (ADR-007).
 * Never relies on generative LLM output during emergencies.
 */
export function evaluateIncidentDecision(params: {
  scenario: IncidentScenario;
  context: IncidentContext;
  policies: InsurancePolicy[];
  financingContracts?: FinancingContract[];
  countryCode: CountryCode;
}): IncidentDecisionResult {
  const {
    scenario,
    context,
    policies,
    financingContracts = [],
    countryCode,
  } = params;

  const countryProfile = getCountryProfile(countryCode);
  const priorityList = SCENARIO_CATEGORY_PRIORITY[scenario];
  const activePolicies = policies.filter((p) =>
    isPolicyActiveOn(p, context.dateIso)
  );

  const candidates: RankedCoverageOption[] = [];

  for (const policy of activePolicies) {
    for (const rule of policy.coverages) {
      if (!rule.isCovered) continue;
      const specificityIdx = priorityList.indexOf(rule.category);
      if (specificityIdx === -1) continue;

      const bonusSafe = isBonusSafe(rule);
      const deductibleScore =
        rule.deductibleAmount === null
          ? 200
          : Math.max(0, 400 - Math.min(rule.deductibleAmount, 2000) * 0.2);
      const specificityScore = (priorityList.length - specificityIdx) * 1000;
      const bonusScore = bonusSafe ? 300 : 0;
      const phone = pickContactPhone(policy, Boolean(context.isAbroad));
      const phoneScore = phone ? 50 : 0;

      const reasonKeys: string[] = [];
      if (specificityIdx === 0) {
        reasonKeys.push('incident.rank.directCoverage');
      }
      if (bonusSafe) {
        reasonKeys.push('incident.rank.bonusSafe');
      }
      if (rule.deductibleAmount === 0) {
        reasonKeys.push('incident.rank.zeroDeductible');
      } else if (rule.deductibleAmount !== null) {
        reasonKeys.push('incident.rank.knownDeductible');
      }

      candidates.push({
        policyId: policy.id,
        insurerName: policy.insurerName,
        policyNumber: policy.policyNumber,
        coverageId: rule.id,
        coverageCategory: rule.category,
        coverageLabel: rule.label,
        deductibleAmount: rule.deductibleAmount,
        limitPerEvent: rule.limitPerEvent,
        currency: policy.currency,
        bonusSafe,
        preApprovalRequired: Boolean(rule.preApprovalRequired),
        policeReportRequired: Boolean(rule.policeReportRequired),
        contactPhone: phone,
        claimsEmail: policy.claimsEmail,
        claimsProcedure: policy.claimsProcedure,
        reasonKeys,
        score: specificityScore + bonusScore + deductibleScore + phoneScore,
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  const recommendedOption = candidates[0] ?? null;
  const alternativeOptions = candidates.slice(1);
  const policeAdvice = evaluatePoliceAdvice(
    scenario,
    context,
    recommendedOption,
    countryProfile
  );
  const financingNotification = evaluateFinancingNotification(
    scenario,
    context,
    financingContracts
  );
  const checklistStepKeys = buildChecklistStepKeys(
    scenario,
    context,
    recommendedOption,
    policeAdvice,
    financingNotification
  );

  return {
    scenario,
    countryProfile,
    recommendedOption,
    alternativeOptions,
    policeAdvice,
    financingNotification,
    checklistStepKeys,
    disclaimerKey: 'incident.disclaimer.cga',
  };
}
