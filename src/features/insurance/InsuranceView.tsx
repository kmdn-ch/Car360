import React, { useMemo, useState } from 'react';
import {
  CalendarPlus,
  Phone,
  Plus,
  Trash2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useGarage } from '../../app/GarageProvider';
import { getInsurerPresetsForCountry } from '../../domain/presets/insurers';
import type {
  CoverageCategory,
  CoverageRule,
  InsurancePolicy,
  PolicyRole,
  Warranty,
  WarrantyCategory,
} from '../../domain/schemas';
import { addDaysIso } from '../../domain/utils/dates';
import { BrandBadge } from '../../shared/components/BrandBadge';
import {
  Field,
  cardClass,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
  sectionTitleClass,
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
    showToast,
  } = useGarage();

  const [policyModalOpen, setPolicyModalOpen] = useState(false);
  const [warrantyModalOpen, setWarrantyModalOpen] = useState(false);

  const [insurerName, setInsurerName] = useState('');
  const [policyNumber, setPolicyNumber] = useState('');
  const [policyRole, setPolicyRole] = useState<PolicyRole>('primary_auto');
  const [startDate, setStartDate] = useState(todayIsoDate());
  const [endDate, setEndDate] = useState('');
  const [annualPremium, setAnnualPremium] = useState('');
  const [noticeDays, setNoticeDays] = useState('90');
  const [claimsPhone, setClaimsPhone] = useState('');
  const [claimsPhoneAbroad, setClaimsPhoneAbroad] = useState('');
  const [selectedPresetId, setSelectedPresetId] = useState('');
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

  const [warTitle, setWarTitle] = useState('');
  const [warProvider, setWarProvider] = useState('');
  const [warCategory, setWarCategory] =
    useState<WarrantyCategory>('manufacturer');
  const [warStart, setWarStart] = useState(todayIsoDate());
  const [warEnd, setWarEnd] = useState('');
  const [warMaxKm, setWarMaxKm] = useState('');

  const countryCode = state.settings.countryCode;
  const currency = state.settings.currency;
  const countryInsurers = useMemo(
    () => getInsurerPresetsForCountry(countryCode),
    [countryCode]
  );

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
      emergencyPhoneAbroad: claimsPhoneAbroad.trim() || undefined,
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
    setPolicyModalOpen(false);
    showToast(newPolicy.insurerName);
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

  return (
    <div className="space-y-6">
      {/* Compact Action Bar */}
      <button
        type="button"
        onClick={() => setPolicyModalOpen(true)}
        className={`${primaryBtnClass} w-full text-xs`}
      >
        <Plus className="h-3.5 w-3.5" />
        {t('insurance.addPolicy')}
      </button>

      {/* Policies */}
      {policies.length === 0 ? (
        <p className="py-8 text-center text-xs text-slate-500 border-y border-white/[0.08]">
          {t('insurance.emptyPolicies')}
        </p>
      ) : (
        <div className="space-y-3">
          {policies.map((pol) => {
            const cancelDate =
              pol.endDate && pol.cancellationNoticeDays
                ? addDaysIso(pol.endDate, -pol.cancellationNoticeDays)
                : null;
            return (
              <article key={pol.id} className={`${cardClass} space-y-3`}>
                <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <BrandBadge
                      kind="insurer"
                      name={pol.insurerName}
                      countryCode={countryCode}
                    />
                    <div className="min-w-0">
                      <h2 className="font-display text-sm font-semibold truncate">
                        {pol.insurerName}
                      </h2>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                        <span className="text-slate-300">
                          {t(`insurance.roles.${pol.policyRole}`)}
                        </span>
                        {pol.policyNumber && (
                          <>
                            <span>·</span>
                            <span className="font-mono">{pol.policyNumber}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-start gap-2 shrink-0">
                    {pol.annualPremium !== undefined && (
                      <div className="text-right">
                        <div className="font-display text-sm font-semibold tabular-nums">
                          {formatMoney(
                            pol.annualPremium,
                            pol.currency,
                            countryCode
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {t('common.perYear')}
                        </div>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        updateState((prev) => ({
                          ...prev,
                          insurancePolicies: prev.insurancePolicies.filter(
                            (p) => p.id !== pol.id
                          ),
                        }))
                      }
                      aria-label={t('common.delete')}
                      className="rounded-[4px] p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  {(pol.claimsPhone || pol.emergencyPhoneLocal) && (
                    <a
                      href={telHref(
                        pol.claimsPhone ?? pol.emergencyPhoneLocal ?? ''
                      )}
                      className="inline-flex items-center gap-1.5 rounded-[4px] border border-white/[0.1] bg-[#0E131E] px-2.5 py-1.5 font-medium text-slate-200"
                    >
                      <Phone className="h-3 w-3 text-emerald-400" />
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
                          description: `Délai de résiliation (${pol.cancellationNoticeDays} j avant le ${pol.endDate}).`,
                          startLocal: `${cancelDate}T09:00`,
                          filename: `car360-assurance-${pol.id}.ics`,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-[4px] border border-white/[0.1] bg-[#0E131E] px-2.5 py-1.5 text-slate-300 cursor-pointer"
                    >
                      <CalendarPlus className="h-3 w-3 text-amber-400" />
                      {formatDateDisplay(cancelDate, countryCode)}
                    </button>
                  )}
                </div>

                {pol.coverages.length > 0 && (
                  <div className="divide-y divide-white/[0.06] border-t border-white/[0.08] text-xs">
                    {pol.coverages.map((cov) => (
                      <div
                        key={cov.id}
                        className={`flex items-center justify-between py-2 ${
                          cov.isCovered ? '' : 'text-slate-500 line-through'
                        }`}
                      >
                        <span className="truncate pr-2">{cov.label}</span>
                        {cov.isCovered && cov.deductibleAmount !== null && (
                          <span className="shrink-0 font-mono text-[11px] text-amber-300 tabular-nums">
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
                )}

                {pol.exclusions.length > 0 && (
                  <div className="border-l-2 border-rose-500/60 pl-2.5 text-[11px] text-slate-400">
                    {pol.exclusions.map((ex) => ex.label).join(' · ')}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Warranties */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className={sectionTitleClass}>
            {t('insurance.warrantiesTitle')}
          </h2>
          <button
            type="button"
            onClick={() => setWarrantyModalOpen(true)}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#60A5FA] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            {t('common.add')}
          </button>
        </div>

        {warranties.length === 0 ? (
          <p className="py-4 text-xs text-slate-500 border-y border-white/[0.08]">
            {t('insurance.emptyWarranties')}
          </p>
        ) : (
          <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
            {warranties.map((w) => (
              <div
                key={w.id}
                className="flex items-center justify-between gap-2 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-medium truncate">{w.title}</div>
                  <div className="text-[11px] text-slate-500">
                    {w.provider} · {formatDateDisplay(w.endDate, countryCode)}
                    {w.maxKm ? ` · ${w.maxKm} ${t('common.km')}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateState((prev) => ({
                      ...prev,
                      warranties: prev.warranties.filter((x) => x.id !== w.id),
                    }))
                  }
                  aria-label={t('common.delete')}
                  className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Add Policy Bottom Sheet */}
      <Modal
        open={policyModalOpen}
        title={t('insurance.addPolicy')}
        onClose={() => setPolicyModalOpen(false)}
      >
        <form onSubmit={handleAddPolicy} className="space-y-3.5">
          {countryInsurers.length > 0 && (
            <Field
              label={t('insurance.form.presetLabel', {
                country: t(`country.names.${countryCode}`),
              })}
            >
              <select
                value={selectedPresetId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedPresetId(nextId);
                  const preset = countryInsurers.find((p) => p.id === nextId);
                  if (preset) {
                    setInsurerName(preset.name);
                    setClaimsPhone(preset.claimsPhoneLocal);
                    setClaimsPhoneAbroad(preset.claimsPhoneAbroad ?? '');
                    setPolicyRole(preset.defaultRole);
                  }
                }}
                className={selectClass}
              >
                <option value="">{t('insurance.form.presetPlaceholder')}</option>
                {countryInsurers.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.name} ({preset.claimsPhoneLocal})
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label={`${t('insurance.form.insurerName')} *`}>
            <div className="flex items-center gap-2">
              <BrandBadge
                kind="insurer"
                name={insurerName}
                countryCode={countryCode}
                size="sm"
              />
              <input
                type="text"
                required
                value={insurerName}
                onChange={(e) => {
                  setInsurerName(e.target.value);
                  setSelectedPresetId('');
                }}
                className={inputClass}
              />
            </div>
          </Field>
          <div className="grid grid-cols-2 gap-2.5">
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
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label={`${t('insurance.form.annualPremium')} (${currency})`}>
              <input
                type="number"
                step="0.01"
                value={annualPremium}
                onChange={(e) => setAnnualPremium(e.target.value)}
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
          </div>
          <div className="grid grid-cols-2 gap-2.5">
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
          </div>
          <Field label={t('insurance.form.noticeDays')}>
            <input
              type="number"
              value={noticeDays}
              onChange={(e) => setNoticeDays(e.target.value)}
              className={inputClass}
            />
          </Field>

          <div className="space-y-1.5 pt-1">
            <div className={sectionTitleClass}>
              {t('insurance.form.quickCoverages')}
            </div>
            <div className="divide-y divide-white/[0.07] border-y border-white/[0.08]">
              {QUICK_COVERAGE_OPTIONS.map((opt) => {
                const entry = selectedCovs[opt.category];
                return (
                  <div
                    key={opt.category}
                    className="flex items-center justify-between gap-2 py-2 text-xs"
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
                        className="w-20 rounded-[4px] border border-white/[0.12] bg-[#0E131E] px-2 py-1 text-right text-xs"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-2">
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

      {/* Add Warranty Bottom Sheet */}
      <Modal
        open={warrantyModalOpen}
        title={t('insurance.addWarranty')}
        onClose={() => setWarrantyModalOpen(false)}
      >
        <form onSubmit={handleAddWarranty} className="space-y-3.5">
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
          <div className="grid grid-cols-2 gap-2.5">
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
          <div className="grid grid-cols-2 gap-2.5">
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
          <div className="grid grid-cols-2 gap-2.5 pt-2">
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
