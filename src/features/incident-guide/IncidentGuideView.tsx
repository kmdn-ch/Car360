import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Phone,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useGarage } from '../../app/GarageProvider';
import {
  evaluateIncidentDecision,
  type IncidentScenario,
} from '../../domain/engines';
import { BrandBadge } from '../../shared/components/BrandBadge';
import {
  cardClass,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
  sectionTitleClass,
} from '../../shared/components/FormPrimitives';
import { formatMoney, telHref, todayIsoDate } from '../../shared/utils/format';

const SCENARIOS: IncidentScenario[] = [
  'windshield_damage',
  'parking_damage',
  'collision',
  'hail_natural',
  'animal_marten',
  'theft_vandalism',
  'tire_damage',
  'rim_damage',
  'key_loss_theft',
  'breakdown',
  'legal_dispute',
  'interior_damage',
];

export const IncidentGuideView: React.FC = () => {
  const { t } = useTranslation();
  const {
    state,
    activeVehicle,
    setActiveTab,
    showToast,
  } = useGarage();

  const [scenario, setScenario] =
    useState<IncidentScenario>('windshield_damage');
  const [isParked, setIsParked] = useState(true);
  const [thirdPartyUnknown, setThirdPartyUnknown] = useState(true);
  const [hasInjuries, setHasInjuries] = useState(false);
  const [onHighway, setOnHighway] = useState(false);
  const [isAbroad, setIsAbroad] = useState(false);
  const [estimatedAmount, setEstimatedAmount] = useState('');
  const [copiedPolicy, setCopiedPolicy] = useState(false);

  const countryCode = state.settings.countryCode;
  const currency = state.settings.currency;

  const vehiclePolicies = useMemo(
    () =>
      activeVehicle
        ? state.insurancePolicies.filter((p) => p.vehicleId === activeVehicle.id)
        : [],
    [state.insurancePolicies, activeVehicle]
  );

  const vehicleFinancing = useMemo(
    () =>
      activeVehicle
        ? state.financingContracts.filter(
            (c) => c.vehicleId === activeVehicle.id
          )
        : [],
    [state.financingContracts, activeVehicle]
  );

  const decision = useMemo(() => {
    const parsedAmt = estimatedAmount.trim()
      ? Number.parseFloat(estimatedAmount)
      : undefined;

    return evaluateIncidentDecision({
      scenario,
      context: {
        dateIso: todayIsoDate(),
        isParked,
        thirdPartyKnown: !thirdPartyUnknown,
        hasInjuries,
        onHighway,
        isAbroad,
        estimatedDamageAmount:
          parsedAmt !== undefined && Number.isFinite(parsedAmt)
            ? parsedAmt
            : undefined,
      },
      policies: vehiclePolicies,
      financingContracts: vehicleFinancing,
      countryCode,
    });
  }, [
    scenario,
    isParked,
    thirdPartyUnknown,
    hasInjuries,
    onHighway,
    isAbroad,
    estimatedAmount,
    vehiclePolicies,
    vehicleFinancing,
    countryCode,
  ]);

  const copyPolicyNumber = async (policyNumber: string) => {
    try {
      await navigator.clipboard.writeText(policyNumber);
      setCopiedPolicy(true);
      showToast(`${t('common.copied')} : ${policyNumber}`);
      window.setTimeout(() => setCopiedPolicy(false), 1800);
    } catch {
      showToast(policyNumber);
    }
  };

  const ctxChip = (active: boolean) =>
    `rounded-[4px] border px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer select-none ${
      active
        ? 'border-[#2F6BFF] bg-[#2F6BFF]/18 text-white'
        : 'border-white/[0.1] bg-[#0C1018] text-slate-400'
    }`;

  return (
    <div className="space-y-5">
      {/* Scenario Selector */}
      <section className="space-y-2.5">
        <div className={sectionTitleClass}>{t('incident.selectScenario')}</div>
        <div className="flex flex-wrap gap-1.5">
          {SCENARIOS.map((sc) => (
            <button
              key={sc}
              type="button"
              onClick={() => setScenario(sc)}
              className={`rounded-[4px] border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer select-none ${
                scenario === sc
                  ? 'border-white bg-white text-[#05070B]'
                  : 'border-white/[0.1] bg-[#0C1018] text-slate-300'
              }`}
            >
              {t(`incident.scenarios.${sc}`)}
            </button>
          ))}
        </div>
      </section>

      {/* Compact Context Row */}
      <section className="space-y-2.5 pb-4 border-b border-white/[0.08]">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setIsParked((v) => !v)}
            className={ctxChip(isParked)}
          >
            {t('incident.context.isParked')}
          </button>
          <button
            type="button"
            onClick={() => setThirdPartyUnknown((v) => !v)}
            className={ctxChip(thirdPartyUnknown)}
          >
            {t('incident.context.thirdPartyUnknown')}
          </button>
          <button
            type="button"
            onClick={() => setHasInjuries((v) => !v)}
            className={ctxChip(hasInjuries)}
          >
            {t('incident.context.hasInjuries')}
          </button>
          <button
            type="button"
            onClick={() => setOnHighway((v) => !v)}
            className={ctxChip(onHighway)}
          >
            {t('incident.context.onHighway')}
          </button>
          <button
            type="button"
            onClick={() => setIsAbroad((v) => !v)}
            className={ctxChip(isAbroad)}
          >
            {t('incident.context.isAbroad')}
          </button>
        </div>

        <input
          type="number"
          min={0}
          placeholder={t('incident.context.estimatedAmount', { currency })}
          value={estimatedAmount}
          onChange={(e) => setEstimatedAmount(e.target.value)}
          className={inputClass}
        />
      </section>

      {/* Police Alert */}
      {decision.policeAdvice.urgency !== 'not_required' && (
        <section
          className={`rounded-[6px] border border-l-[3px] p-3.5 space-y-3 ${
            decision.policeAdvice.urgency === 'mandatory'
              ? 'border-rose-500/35 border-l-rose-500 bg-rose-500/10'
              : 'border-amber-500/30 border-l-amber-400 bg-amber-500/10'
          }`}
        >
          <div className="flex items-start gap-2">
            <AlertTriangle
              className={`h-4 w-4 shrink-0 mt-0.5 ${
                decision.policeAdvice.urgency === 'mandatory'
                  ? 'text-rose-400'
                  : 'text-amber-300'
              }`}
            />
            <div className="space-y-1">
              <div className="text-xs font-semibold">
                {decision.policeAdvice.urgency === 'mandatory'
                  ? t('incident.policeMandatory')
                  : t('incident.policeRecommended')}
              </div>
              {decision.policeAdvice.reasonKeys.map((rk) => (
                <p key={rk} className="text-[11px] text-slate-300">
                  {t(rk)}
                </p>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <a
              href={telHref(decision.policeAdvice.policePhone)}
              className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-2 rounded-[6px] bg-rose-600 px-3 text-xs font-semibold text-white"
            >
              <Phone className="h-3.5 w-3.5" />
              {t('incident.callPoliceBtn', {
                phone: decision.policeAdvice.policePhone,
              })}
            </a>
            {decision.policeAdvice.medicalPhone && (
              <a
                href={telHref(decision.policeAdvice.medicalPhone)}
                className="inline-flex min-h-[38px] items-center justify-center gap-2 rounded-[6px] bg-amber-400 px-3 text-xs font-semibold text-[#05070B]"
              >
                <Phone className="h-3.5 w-3.5" />
                {decision.policeAdvice.medicalPhone}
              </a>
            )}
          </div>
        </section>
      )}

      {/* Recommended Policy */}
      <section className="rounded-[6px] border border-white/[0.1] bg-[#0C1018] overflow-hidden">
        <div className="h-[2px] w-full bg-emerald-500" />
        <div className="p-4 space-y-3.5">
          <div className={sectionTitleClass}>
            {t('incident.recommendedTitle')}
          </div>

          {decision.recommendedOption ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <BrandBadge
                    kind="insurer"
                    name={decision.recommendedOption.insurerName}
                    countryCode={countryCode}
                  />
                  <div className="min-w-0">
                    <h3 className="font-display text-base font-semibold truncate">
                      {decision.recommendedOption.insurerName}
                    </h3>
                    <p className="text-xs text-[#60A5FA] font-medium mt-0.5">
                      {decision.recommendedOption.coverageLabel}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[10px] uppercase text-slate-500">
                    {t('incident.deductibleLabel')}
                  </div>
                  <div className="font-display text-sm font-semibold text-amber-300 tabular-nums">
                    {decision.recommendedOption.deductibleAmount !== null
                      ? formatMoney(
                          decision.recommendedOption.deductibleAmount,
                          decision.recommendedOption.currency,
                          countryCode
                        )
                      : t('incident.deductibleUnknown')}
                  </div>
                </div>
              </div>

              {(decision.recommendedOption.bonusSafe ||
                decision.recommendedOption.preApprovalRequired) && (
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {decision.recommendedOption.bonusSafe && (
                    <span className="rounded-[4px] bg-emerald-500/15 px-2 py-0.5 text-emerald-300">
                      {t('incident.bonusSafeBadge')}
                    </span>
                  )}
                  {decision.recommendedOption.preApprovalRequired && (
                    <span className="rounded-[4px] bg-amber-500/15 px-2 py-0.5 text-amber-300">
                      {t('incident.preApprovalBadge')}
                    </span>
                  )}
                </div>
              )}

              <div className="space-y-2 pt-1">
                {decision.recommendedOption.contactPhone && (
                  <a
                    href={telHref(decision.recommendedOption.contactPhone)}
                    className={`${primaryBtnClass} w-full`}
                  >
                    <Phone className="h-4 w-4" />
                    {t('common.call')} · {decision.recommendedOption.contactPhone}
                  </a>
                )}

                {decision.recommendedOption.policyNumber && (
                  <button
                    type="button"
                    onClick={() =>
                      copyPolicyNumber(
                        decision.recommendedOption?.policyNumber ?? ''
                      )
                    }
                    className={`${secondaryBtnClass} w-full justify-between text-xs`}
                  >
                    <span className="text-slate-400">
                      {t('incident.policyNumberLabel')}
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-mono text-slate-100">
                      {decision.recommendedOption.policyNumber}
                      {copiedPolicy ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5 text-slate-400" />
                      )}
                    </span>
                  </button>
                )}

                {decision.recommendedOption.claimsProcedure && (
                  <div className="rounded-[4px] border border-white/[0.08] bg-[#080B12] px-3 py-2 text-[11px] text-slate-300 leading-relaxed">
                    <div className="text-[10px] font-medium uppercase tracking-wider text-slate-500 mb-0.5">
                      {t('insurance.form.claimsProcedure')}
                    </div>
                    {decision.recommendedOption.claimsProcedure}
                  </div>
                )}
              </div>

              {decision.alternativeOptions.length > 0 && (
                <div className="pt-3 border-t border-white/[0.08] space-y-1.5">
                  <div className="text-[11px] text-slate-500">
                    {t('incident.alternativesTitle')}
                  </div>
                  {decision.alternativeOptions.map((alt) => (
                    <div
                      key={`${alt.policyId}-${alt.coverageId}`}
                      className="flex items-center justify-between text-xs py-1"
                    >
                      <span className="text-slate-300 truncate pr-2">
                        {alt.insurerName} · {alt.coverageLabel}
                      </span>
                      <span className="text-slate-400 tabular-nums shrink-0">
                        {alt.deductibleAmount !== null
                          ? formatMoney(
                              alt.deductibleAmount,
                              alt.currency,
                              countryCode
                            )
                          : '—'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-slate-400">
                {t('incident.noCoverageSubtitle')}
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('insurance')}
                className={`${secondaryBtnClass} w-full`}
              >
                {t('nav.insurance')}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Leasing Lender Alert */}
      {decision.financingNotification && (
        <section className={`${cardClass} border-l-[3px] border-l-[#2F6BFF] space-y-2`}>
          <div className="text-xs font-semibold">
            {t('incident.leasingAlertTitle')}
            {decision.financingNotification.lenderName
              ? ` · ${decision.financingNotification.lenderName}`
              : ''}
          </div>
          <p className="text-[11px] text-slate-400">
            {t(decision.financingNotification.reasonKey)}
          </p>
          {decision.financingNotification.lenderPhone && (
            <a
              href={telHref(decision.financingNotification.lenderPhone)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#60A5FA]"
            >
              <Phone className="h-3.5 w-3.5" />
              {decision.financingNotification.lenderPhone}
            </a>
          )}
        </section>
      )}

      {/* Checklist */}
      <section className="space-y-2">
        <h2 className={sectionTitleClass}>{t('incident.checklistTitle')}</h2>
        <ol className="divide-y divide-white/[0.08] border-y border-white/[0.08] text-xs text-slate-300">
          {decision.checklistStepKeys.map((stepKey, idx) => (
            <li key={stepKey} className="flex gap-3 py-2.5">
              <span className="font-mono text-[11px] text-slate-500 w-4 shrink-0">
                {idx + 1}.
              </span>
              <span>{t(stepKey)}</span>
            </li>
          ))}
        </ol>
      </section>

      <p className="text-[11px] text-slate-500 leading-relaxed">
        {t(decision.disclaimerKey)}
      </p>
    </div>
  );
};
