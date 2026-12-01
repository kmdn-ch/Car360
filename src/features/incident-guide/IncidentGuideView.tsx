import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Info,
  Phone,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useGarage } from '../../app/GarageProvider';
import {
  evaluateIncidentDecision,
  type IncidentScenario,
} from '../../domain/engines';
import {
  cardClass,
  inputClass,
  secondaryBtnClass,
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
  const { state, activeVehicle, setActiveTab, showToast } = useGarage();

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

  const toggleBtn = (active: boolean) =>
    `rounded-xl border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
      active
        ? 'border-[#3B82F6] bg-[#2563EB]/20 text-blue-200'
        : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.06]'
    }`;

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-rose-400" />
          <h1 className="text-lg font-semibold tracking-tight">
            {t('incident.title')}
          </h1>
        </div>
        <p className="text-xs text-slate-400">{t('incident.subtitle')}</p>
      </header>

      {/* Step 1: Scenario picker */}
      <section className={`${cardClass} space-y-3`}>
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          {t('incident.selectScenario')}
        </h2>
        <div className="flex flex-wrap gap-2">
          {SCENARIOS.map((sc) => (
            <button
              key={sc}
              type="button"
              onClick={() => setScenario(sc)}
              className={`rounded-xl px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                scenario === sc
                  ? 'bg-[#2563EB] text-white shadow-sm'
                  : 'border border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.07]'
              }`}
            >
              {t(`incident.scenarios.${sc}`)}
            </button>
          ))}
        </div>

        {/* Step 2: Context toggles */}
        <div className="pt-3 border-t border-white/10 space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            {t('incident.contextTitle')}
          </h2>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setIsParked((v) => !v)}
              className={toggleBtn(isParked)}
            >
              {t('incident.context.isParked')}
            </button>
            <button
              type="button"
              onClick={() => setThirdPartyUnknown((v) => !v)}
              className={toggleBtn(thirdPartyUnknown)}
            >
              {t('incident.context.thirdPartyUnknown')}
            </button>
            <button
              type="button"
              onClick={() => setHasInjuries((v) => !v)}
              className={toggleBtn(hasInjuries)}
            >
              {t('incident.context.hasInjuries')}
            </button>
            <button
              type="button"
              onClick={() => setOnHighway((v) => !v)}
              className={toggleBtn(onHighway)}
            >
              {t('incident.context.onHighway')}
            </button>
            <button
              type="button"
              onClick={() => setIsAbroad((v) => !v)}
              className={toggleBtn(isAbroad)}
            >
              {t('incident.context.isAbroad')}
            </button>
          </div>
          <div className="max-w-xs pt-1">
            <input
              type="number"
              min={0}
              placeholder={t('incident.context.estimatedAmount', { currency })}
              value={estimatedAmount}
              onChange={(e) => setEstimatedAmount(e.target.value)}
              className={inputClass}
            />
          </div>
        </div>
      </section>

      {/* Police Alert Banner */}
      {decision.policeAdvice.urgency !== 'not_required' && (
        <section
          className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${
            decision.policeAdvice.urgency === 'mandatory'
              ? 'border-rose-500/45 bg-rose-500/15'
              : 'border-amber-500/40 bg-amber-500/12'
          }`}
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className={`h-5 w-5 shrink-0 mt-0.5 ${
                decision.policeAdvice.urgency === 'mandatory'
                  ? 'text-rose-400'
                  : 'text-amber-300'
              }`}
            />
            <div className="space-y-1">
              <h2 className="text-sm font-semibold">
                {decision.policeAdvice.urgency === 'mandatory'
                  ? t('incident.policeMandatory')
                  : t('incident.policeRecommended')}
              </h2>
              <ul className="space-y-1 text-xs text-slate-200">
                {decision.policeAdvice.reasonKeys.map((rk) => (
                  <li key={rk}>• {t(rk)}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <a
              href={telHref(decision.policeAdvice.policePhone)}
              className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-rose-700"
            >
              <Phone className="h-4 w-4" />
              {t('incident.callPoliceBtn', {
                phone: decision.policeAdvice.policePhone,
              })}
            </a>

            {decision.policeAdvice.medicalPhone && (
              <a
                href={telHref(decision.policeAdvice.medicalPhone)}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
              >
                <Phone className="h-4 w-4" />
                {t('incident.callMedicalBtn', {
                  phone: decision.policeAdvice.medicalPhone,
                })}
              </a>
            )}
          </div>
        </section>
      )}

      {/* Recommended Best Policy */}
      <section className={`${cardClass} space-y-4`}>
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
          <ShieldCheck className="h-4 w-4" />
          {t('incident.recommendedTitle')}
        </div>

        {decision.recommendedOption ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <h3 className="text-lg font-semibold">
                  {decision.recommendedOption.insurerName}
                </h3>
                <p className="text-sm text-blue-300 font-medium">
                  {decision.recommendedOption.coverageLabel}
                </p>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-slate-400">
                  {t('incident.deductibleLabel')}
                </div>
                <div className="text-base font-semibold text-amber-300 tabular-nums">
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

            <div className="flex flex-wrap gap-2 text-xs">
              {decision.recommendedOption.bonusSafe && (
                <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 font-medium text-emerald-300">
                  {t('incident.bonusSafeBadge')}
                </span>
              )}
              {decision.recommendedOption.preApprovalRequired && (
                <span className="rounded-lg bg-amber-500/15 px-2.5 py-1 font-medium text-amber-300">
                  {t('incident.preApprovalBadge')}
                </span>
              )}
              {decision.recommendedOption.limitPerEvent !== null && (
                <span className="rounded-lg bg-white/10 px-2.5 py-1 text-slate-200">
                  {t('incident.limitLabel')} :{' '}
                  {formatMoney(
                    decision.recommendedOption.limitPerEvent,
                    decision.recommendedOption.currency,
                    countryCode
                  )}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {decision.recommendedOption.contactPhone && (
                <a
                  href={telHref(decision.recommendedOption.contactPhone)}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1D4ED8]"
                >
                  <Phone className="h-4 w-4" />
                  {t('common.call')} ({decision.recommendedOption.contactPhone})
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
                  className={secondaryBtnClass}
                >
                  {copiedPolicy ? (
                    <Check className="h-4 w-4 text-emerald-400" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                  {t('incident.policyNumberLabel')} :{' '}
                  <span className="font-mono">
                    {decision.recommendedOption.policyNumber}
                  </span>
                </button>
              )}
            </div>

            {decision.alternativeOptions.length > 0 && (
              <div className="pt-3 border-t border-white/10 space-y-2">
                <div className="text-xs font-medium text-slate-400">
                  {t('incident.alternativesTitle')}
                </div>
                <div className="space-y-1.5">
                  {decision.alternativeOptions.map((alt) => (
                    <div
                      key={`${alt.policyId}-${alt.coverageId}`}
                      className="flex items-center justify-between rounded-xl bg-white/[0.03] px-3 py-2 text-xs"
                    >
                      <span>
                        <strong className="text-slate-200">
                          {alt.insurerName}
                        </strong>{' '}
                        · {alt.coverageLabel}
                      </span>
                      <span className="text-slate-400 tabular-nums">
                        {alt.deductibleAmount !== null
                          ? formatMoney(
                              alt.deductibleAmount,
                              alt.currency,
                              countryCode
                            )
                          : t('incident.deductibleUnknown')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <h3 className="text-sm font-semibold">
              {t('incident.noCoverageTitle')}
            </h3>
            <p className="text-xs text-slate-400">
              {t('incident.noCoverageSubtitle')}
            </p>
            <button
              type="button"
              onClick={() => setActiveTab('insurance')}
              className={secondaryBtnClass}
            >
              {t('nav.insurance')}
            </button>
          </div>
        )}
      </section>

      {/* Leasing Lender Notification */}
      {decision.financingNotification && (
        <section className="rounded-2xl border border-blue-500/30 bg-blue-500/10 p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-200">
            <Building2 className="h-4 w-4" />
            {t('incident.leasingAlertTitle')}
            {decision.financingNotification.lenderName
              ? ` · ${decision.financingNotification.lenderName}`
              : ''}
          </div>
          <p className="text-xs text-slate-200">
            {t(decision.financingNotification.reasonKey)}
            {decision.financingNotification.thresholdAmount !== undefined
              ? ` (${formatMoney(
                  decision.financingNotification.thresholdAmount,
                  decision.financingNotification.currency,
                  countryCode
                )})`
              : ''}
          </p>
          {decision.financingNotification.lenderPhone && (
            <a
              href={telHref(decision.financingNotification.lenderPhone)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700"
            >
              <Phone className="h-3.5 w-3.5" />
              {decision.financingNotification.lenderPhone}
            </a>
          )}
        </section>
      )}

      {/* Checklist */}
      <section className={`${cardClass} space-y-3`}>
        <h2 className="text-sm font-semibold">{t('incident.checklistTitle')}</h2>
        <ol className="space-y-2 text-xs text-slate-200">
          {decision.checklistStepKeys.map((stepKey, idx) => (
            <li key={stepKey} className="flex items-start gap-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
              <span>
                <span className="font-semibold text-slate-400 mr-1">
                  {idx + 1}.
                </span>
                {t(stepKey)}
              </span>
            </li>
          ))}
        </ol>
      </section>

      {/* Mandatory CGA Disclaimer */}
      <footer className="flex items-start gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-3 text-[11px] text-slate-400">
        <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
        <span>{t(decision.disclaimerKey)}</span>
      </footer>
    </div>
  );
};
