import React, { useMemo, useRef, useState } from 'react';
import {
  CalendarPlus,
  FileUp,
  Phone,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useGarage } from '../../app/GarageProvider';
import type {
  CoverageCategory,
  CoverageRule,
  InsurancePolicy,
  PolicyRole,
  Warranty,
  WarrantyCategory,
} from '../../domain/schemas';
import { addDaysIso } from '../../domain/utils/dates';
import {
  Field,
  cardClass,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
  selectClass,
} from '../../shared/components/FormPrimitives';
import { Modal } from '../../shared/components/Modal';
import { downloadIcsReminder } from '../../shared/utils/files';
import {
  createId,
  formatDateDisplay,
  formatMoney,
  telHref,
  todayIsoDate,
} from '../../shared/utils/format';

const QUICK_COVERAGE_OPTIONS: {
  category: CoverageCategory;
  label: string;
  defaultDeductible: string;
}[] = [
  { category: 'liability', label: 'Responsabilité civile', defaultDeductible: '0' },
  { category: 'partial_casco', label: 'Casco partielle', defaultDeductible: '200' },
  { category: 'glass', label: 'Bris de glace', defaultDeductible: '200' },
  { category: 'parking_damage', label: 'Dommages de parc', defaultDeductible: '0' },
  { category: 'full_casco', label: 'Casco complète (Collision)', defaultDeductible: '500' },
  { category: 'roadside', label: 'Assistance dépannage', defaultDeductible: '0' },
  { category: 'legal_protection', label: 'Protection juridique', defaultDeductible: '0' },
  { category: 'tire_rim', label: 'Pneus & Jantes', defaultDeductible: '0' },
  { category: 'key_protection', label: 'Protection clés', defaultDeductible: '0' },
];

export const InsuranceView: React.FC = () => {
  const { t } = useTranslation();
  const {
    state,
    activeVehicle,
    updateState,
    ingestDocumentForActiveVehicle,
    showToast,
  } = useGarage();

  const pdfInputRef = useRef<HTMLInputElement>(null);
  const [policyModalOpen, setPolicyModalOpen] = useState(false);
  const [warrantyModalOpen, setWarrantyModalOpen] = useState(false);

  // Policy form state
  const [insurerName, setInsurerName] = useState('');
  const [policyNumber, setPolicyNumber] = useState('');
  const [policyRole, setPolicyRole] = useState<PolicyRole>('primary_auto');
  const [startDate, setStartDate] = useState(todayIsoDate());
  const [endDate, setEndDate] = useState('');
  const [annualPremium, setAnnualPremium] = useState('');
  const [noticeDays, setNoticeDays] = useState('90');
  const [claimsPhone, setClaimsPhone] = useState('');
  const [abroadPhone, setAbroadPhone] = useState('');
  const [selectedCovs, setSelectedCovs] = useState<
    Record<string, { checked: boolean; deductible: string }>
  >(() =>
    Object.fromEntries(
      QUICK_COVERAGE_OPTIONS.map((c) => [
        c.category,
        {
          checked:
            c.category === 'liability' ||
            c.category === 'partial_casco' ||
            c.category === 'glass',
          deductible: c.defaultDeductible,
        },
      ])
    )
  );

  // Warranty form state
  const [warTitle, setWarTitle] = useState('');
  const [warProvider, setWarProvider] = useState('');
  const [warCategory, setWarCategory] =
    useState<WarrantyCategory>('manufacturer');
  const [warStart, setWarStart] = useState(todayIsoDate());
  const [warEnd, setWarEnd] = useState('');
  const [warMaxKm, setWarMaxKm] = useState('');

  const countryCode = state.settings.countryCode;
  const currency = state.settings.currency;

  const policies = useMemo(
    () =>
      activeVehicle
        ? state.insurancePolicies.filter((p) => p.vehicleId === activeVehicle.id)
        : [],
    [state.insurancePolicies, activeVehicle]
  );

  const warranties = useMemo(
    () =>
      activeVehicle
        ? state.warranties.filter((w) => w.vehicleId === activeVehicle.id)
        : [],
    [state.warranties, activeVehicle]
  );

  if (!activeVehicle) return null;

  const handlePolicyPdfUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await ingestDocumentForActiveVehicle(file, 'insurance_policy');
  };

  const handleAddPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!insurerName.trim()) return;
    const nowIso = new Date().toISOString();
    const policyId = createId('pol');
    const annNum = annualPremium ? Number.parseFloat(annualPremium) : undefined;

    const coverages: CoverageRule[] = QUICK_COVERAGE_OPTIONS.filter(
      (opt) => selectedCovs[opt.category]?.checked
    ).map((opt, idx) => {
      const rawDed = selectedCovs[opt.category]?.deductible ?? '';
      const dedNum = rawDed.trim() ? Number.parseFloat(rawDed) : null;
      return {
        id: `${policyId}-cov-${idx + 1}`,
        category: opt.category,
        label: opt.label,
        isCovered: true,
        deductibleAmount:
          dedNum !== null && Number.isFinite(dedNum) ? dedNum : null,
        limitPerEvent: null,
        limitPerYear: null,
        bonusProtected: null,
        affectsBonus: null,
        policeReportRequired:
          opt.category === 'parking_damage' || opt.category === 'key_protection'
            ? true
            : null,
        preApprovalRequired: opt.category === 'glass' ? true : null,
      };
    });

    const newPolicy: InsurancePolicy = {
      id: policyId,
      vehicleId: activeVehicle.id,
      insurerName: insurerName.trim(),
      policyNumber: policyNumber.trim() || undefined,
      policyRole,
      excludedCountries: [],
      currency,
      startDate,
      endDate: endDate || undefined,
      autoRenew: true,
      cancellationNoticeDays: noticeDays
        ? Number.parseInt(noticeDays, 10)
        : undefined,
      annualPremium: annNum,
      monthlyPremium: annNum ? Math.round((annNum / 12) * 100) / 100 : undefined,
      claimsPhone: claimsPhone.trim() || undefined,
      emergencyPhoneLocal: claimsPhone.trim() || undefined,
      emergencyPhoneAbroad: abroadPhone.trim() || undefined,
      coverages,
      exclusions: [],
      documentIds: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await updateState((prev) => ({
      ...prev,
      insurancePolicies: [...prev.insurancePolicies, newPolicy],
    }));
    setInsurerName('');
    setPolicyNumber('');
    setAnnualPremium('');
    setClaimsPhone('');
    setAbroadPhone('');
    setPolicyModalOpen(false);
    showToast(newPolicy.insurerName);
  };

  const handleDeletePolicy = async (id: string) => {
    await updateState((prev) => ({
      ...prev,
      insurancePolicies: prev.insurancePolicies.filter((p) => p.id !== id),
    }));
  };

  const handleAddWarranty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!warTitle.trim() || !warProvider.trim() || !warEnd) return;
    const nowIso = new Date().toISOString();
    const item: Warranty = {
      id: createId('war'),
      vehicleId: activeVehicle.id,
      title: warTitle.trim(),
      provider: warProvider.trim(),
      category: warCategory,
      startDate: warStart,
      endDate: warEnd,
      maxKm: warMaxKm ? Number.parseInt(warMaxKm, 10) : undefined,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await updateState((prev) => ({
      ...prev,
      warranties: [...prev.warranties, item],
    }));
    setWarTitle('');
    setWarProvider('');
    setWarEnd('');
    setWarMaxKm('');
    setWarrantyModalOpen(false);
  };

  const handleDeleteWarranty = async (id: string) => {
    await updateState((prev) => ({
      ...prev,
      warranties: prev.warranties.filter((w) => w.id !== id),
    }));
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">
            {t('insurance.title')}
          </h1>
          <p className="text-xs text-slate-400">{t('insurance.subtitle')}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            ref={pdfInputRef}
            type="file"
            accept=".pdf,.txt"
            onChange={handlePolicyPdfUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => pdfInputRef.current?.click()}
            className={secondaryBtnClass}
          >
            <FileUp className="h-4 w-4 text-[#60A5FA]" />
            {t('insurance.importPolicyPdf')}
          </button>
          <button
            type="button"
            onClick={() => setPolicyModalOpen(true)}
            className={primaryBtnClass}
          >
            <Plus className="h-4 w-4" />
            {t('insurance.addPolicy')}
          </button>
        </div>
      </header>

      {/* Policies list */}
      {policies.length === 0 ? (
        <div className={`${cardClass} text-center py-8 text-xs text-slate-400`}>
          {t('insurance.emptyPolicies')}
        </div>
      ) : (
        <div className="space-y-4">
          {policies.map((pol) => {
            const cancelDate =
              pol.endDate && pol.cancellationNoticeDays
                ? addDaysIso(pol.endDate, -pol.cancellationNoticeDays)
                : null;
            return (
              <article key={pol.id} className={`${cardClass} space-y-4`}>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold">
                        {pol.insurerName}
                      </h2>
                      <span className="rounded-lg bg-[#2563EB]/20 px-2 py-0.5 text-[11px] font-medium text-blue-300">
                        {t(`insurance.roles.${pol.policyRole}`)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      {pol.policyNumber && (
                        <span className="font-mono text-slate-300">
                          {pol.policyNumber}
                        </span>
                      )}
                      <span>
                        {t('insurance.validity')} :{' '}
                        {formatDateDisplay(pol.startDate, countryCode)}
                        {pol.endDate
                          ? ` → ${formatDateDisplay(pol.endDate, countryCode)}`
                          : ''}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <div className="text-right">
                      {pol.annualPremium !== undefined && (
                        <div className="text-sm font-semibold tabular-nums">
                          {formatMoney(
                            pol.annualPremium,
                            pol.currency,
                            countryCode
                          )}{' '}
                          <span className="text-[11px] font-normal text-slate-400">
                            {t('common.perYear')}
                          </span>
                        </div>
                      )}
                      {pol.monthlyPremium !== undefined && (
                        <div className="text-xs text-slate-400 tabular-nums">
                          {formatMoney(
                            pol.monthlyPremium,
                            pol.currency,
                            countryCode
                          )}{' '}
                          {t('common.perMonth')}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeletePolicy(pol.id)}
                      aria-label={t('common.delete')}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Quick contact & ICS notice */}
                <div className="flex flex-wrap gap-2">
                  {(pol.claimsPhone || pol.emergencyPhoneLocal) && (
                    <a
                      href={telHref(
                        pol.claimsPhone ?? pol.emergencyPhoneLocal ?? ''
                      )}
                      className={`${secondaryBtnClass} px-3 py-1.5 text-xs`}
                    >
                      <Phone className="h-3.5 w-3.5 text-emerald-400" />
                      {pol.claimsPhone ?? pol.emergencyPhoneLocal}
                    </a>
                  )}
                  {cancelDate && pol.endDate && (
                    <button
                      type="button"
                      onClick={() =>
                        downloadIcsReminder({
                          id: `car360-ins-${pol.id}`,
                          title: `${activeVehicle.make} ${activeVehicle.model} — Préavis ${pol.insurerName}`,
                          description: `Dernier délai de résiliation (${pol.cancellationNoticeDays} j avant le ${pol.endDate}).`,
                          startLocal: `${cancelDate}T09:00`,
                          filename: `car360-assurance-${pol.id}.ics`,
                        })
                      }
                      className={`${secondaryBtnClass} px-3 py-1.5 text-xs`}
                    >
                      <CalendarPlus className="h-3.5 w-3.5 text-amber-300" />
                      {t('insurance.noticeDeadline', {
                        days: pol.cancellationNoticeDays,
                      })}{' '}
                      ({formatDateDisplay(cancelDate, countryCode)})
                    </button>
                  )}
                </div>

                {/* Coverages */}
                {pol.coverages.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-slate-400">
                      {t('insurance.coveragesTitle')}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {pol.coverages.map((cov) => (
                        <div
                          key={cov.id}
                          className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                            cov.isCovered
                              ? 'border-white/10 bg-white/[0.02]'
                              : 'border-rose-500/20 bg-rose-500/5 text-slate-400 line-through'
                          }`}
                        >
                          <span className="truncate pr-2">{cov.label}</span>
                          {cov.isCovered && cov.deductibleAmount !== null && (
                            <span className="shrink-0 font-medium text-amber-300 tabular-nums">
                              {formatMoney(
                                cov.deductibleAmount,
                                pol.currency,
                                countryCode
                              )}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {pol.exclusions.length > 0 && (
                  <div className="border-l-2 border-rose-500/60 pl-3 text-xs text-slate-400 space-y-1">
                    <div className="font-medium text-rose-300">
                      {t('insurance.exclusionsTitle')}
                    </div>
                    <div>
                      {pol.exclusions.map((ex) => ex.label).join(' · ')}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Warranties section */}
      <section className={`${cardClass} space-y-4`}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-semibold">
              {t('insurance.warrantiesTitle')}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setWarrantyModalOpen(true)}
            className={`${secondaryBtnClass} px-3 py-1.5 text-xs`}
          >
            <Plus className="h-3.5 w-3.5" />
            {t('insurance.addWarranty')}
          </button>
        </div>

        {warranties.length === 0 ? (
          <p className="text-xs text-slate-400">
            {t('insurance.emptyWarranties')}
          </p>
        ) : (
          <div className="divide-y divide-white/10">
            {warranties.map((w) => (
              <div
                key={w.id}
                className="flex items-center justify-between gap-3 py-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-medium text-slate-200">{w.title}</div>
                  <div className="text-slate-400">
                    {w.provider} ·{' '}
                    {t(`insurance.warrantyCategories.${w.category}`)} ·{' '}
                    {formatDateDisplay(w.startDate, countryCode)} →{' '}
                    {formatDateDisplay(w.endDate, countryCode)}
                    {w.maxKm ? ` · max ${w.maxKm} ${t('common.km')}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteWarranty(w.id)}
                  aria-label={t('common.delete')}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Add Policy Modal */}
      <Modal
        open={policyModalOpen}
        title={t('insurance.addPolicy')}
        onClose={() => setPolicyModalOpen(false)}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleAddPolicy} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={`${t('insurance.form.insurerName')} *`}>
              <input
                type="text"
                required
                value={insurerName}
                onChange={(e) => setInsurerName(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={t('insurance.form.role')}>
              <select
                value={policyRole}
                onChange={(e) => setPolicyRole(e.target.value as PolicyRole)}
                className={selectClass}
              >
                {(['primary_auto', 'complementary', 'roadside', 'legal', 'other'] as PolicyRole[]).map(
                  (r) => (
                    <option key={r} value={r}>
                      {t(`insurance.roles.${r}`)}
                    </option>
                  )
                )}
              </select>
            </Field>
            <Field label={t('insurance.form.policyNumber')}>
              <input
                type="text"
                value={policyNumber}
                onChange={(e) => setPolicyNumber(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={`${t('insurance.form.annualPremium')} (${currency})`}>
              <input
                type="number"
                step="0.01"
                value={annualPremium}
                onChange={(e) => setAnnualPremium(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={t('insurance.form.startDate')}>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={t('insurance.form.endDate')}>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={t('insurance.form.claimsPhone')}>
              <input
                type="tel"
                value={claimsPhone}
                onChange={(e) => setClaimsPhone(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={t('insurance.form.noticeDays')}>
              <input
                type="number"
                value={noticeDays}
                onChange={(e) => setNoticeDays(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-300">
              {t('insurance.form.quickCoverages')}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {QUICK_COVERAGE_OPTIONS.map((opt) => {
                const entry = selectedCovs[opt.category];
                return (
                  <div
                    key={opt.category}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-xs"
                  >
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(entry?.checked)}
                        onChange={(e) =>
                          setSelectedCovs((prev) => ({
                            ...prev,
                            [opt.category]: {
                              checked: e.target.checked,
                              deductible:
                                prev[opt.category]?.deductible ??
                                opt.defaultDeductible,
                            },
                          }))
                        }
                      />
                      <span>{opt.label}</span>
                    </label>
                    {entry?.checked && (
                      <input
                        type="number"
                        min={0}
                        aria-label={opt.label}
                        value={entry.deductible}
                        onChange={(e) =>
                          setSelectedCovs((prev) => ({
                            ...prev,
                            [opt.category]: {
                              checked: true,
                              deductible: e.target.value,
                            },
                          }))
                        }
                        className="w-20 rounded-lg border border-white/15 bg-black/30 px-2 py-1 text-right text-xs"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPolicyModalOpen(false)}
              className={secondaryBtnClass}
            >
              {t('common.cancel')}
            </button>
            <button type="submit" className={primaryBtnClass}>
              {t('common.save')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Warranty Modal */}
      <Modal
        open={warrantyModalOpen}
        title={t('insurance.addWarranty')}
        onClose={() => setWarrantyModalOpen(false)}
      >
        <form onSubmit={handleAddWarranty} className="space-y-4">
          <Field label={`${t('insurance.form.warrantyTitle')} *`}>
            <input
              type="text"
              required
              value={warTitle}
              onChange={(e) => setWarTitle(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label={`${t('insurance.form.provider')} *`}>
            <input
              type="text"
              required
              value={warProvider}
              onChange={(e) => setWarProvider(e.target.value)}
              className={inputClass}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('insurance.form.startDate')}>
              <input
                type="date"
                required
                value={warStart}
                onChange={(e) => setWarStart(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={`${t('insurance.form.endDate')} *`}>
              <input
                type="date"
                required
                value={warEnd}
                onChange={(e) => setWarEnd(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('maintenance.form.category')}>
              <select
                value={warCategory}
                onChange={(e) =>
                  setWarCategory(e.target.value as WarrantyCategory)
                }
                className={selectClass}
              >
                {(['manufacturer', 'extended', 'battery', 'parts', 'other'] as WarrantyCategory[]).map(
                  (c) => (
                    <option key={c} value={c}>
                      {t(`insurance.warrantyCategories.${c}`)}
                    </option>
                  )
                )}
              </select>
            </Field>
            <Field label={t('insurance.form.maxKm')}>
              <input
                type="number"
                min={0}
                value={warMaxKm}
                onChange={(e) => setWarMaxKm(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setWarrantyModalOpen(false)}
              className={secondaryBtnClass}
            >
              {t('common.cancel')}
            </button>
            <button type="submit" className={primaryBtnClass}>
              {t('common.save')}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
