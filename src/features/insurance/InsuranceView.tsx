import React, { useMemo, useState } from 'react';
import {
  CalendarPlus,
  Globe,
  Pencil,
  Phone,
  Plus,
  Trash2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useGarage } from '../../app/GarageProvider';
import {
  findInsurerPresetByName,
  getInsurerPresetsForCountry,
} from '../../domain/presets/insurers';
import type {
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
import {
  CoverageListEditor,
  type EditableCoverageItem,
} from './CoverageListEditor';

function createDefaultAutoCoverages(): EditableCoverageItem[] {
  return [
    {
      category: 'liability',
      label: 'Responsabilité civile',
      isCovered: true,
      deductibleAmount: 0,
      limitPerEvent: null,
      limitPerYear: null,
      bonusProtected: null,
      policeReportRequired: null,
    },
    {
      category: 'partial_casco',
      label: 'Casco partielle',
      isCovered: true,
      deductibleAmount: 200,
      limitPerEvent: null,
      limitPerYear: null,
      bonusProtected: null,
      policeReportRequired: null,
    },
    {
      category: 'glass',
      label: 'Bris de glace',
      isCovered: true,
      deductibleAmount: 0,
      limitPerEvent: null,
      limitPerYear: null,
      bonusProtected: null,
      policeReportRequired: null,
    },
  ];
}

export const InsuranceView: React.FC = () => {
  const { t } = useTranslation();
  const {
    state,
    activeVehicle,
    updateState,
    showToast,
  } = useGarage();

  const [policyModalOpen, setPolicyModalOpen] = useState(false);
  const [editingPolicyId, setEditingPolicyId] = useState<string | null>(null);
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
  const [claimsProcedure, setClaimsProcedure] = useState('');
  const [selectedPresetId, setSelectedPresetId] = useState('');
  const [editableCoverages, setEditableCoverages] = useState<
    EditableCoverageItem[]
  >(createDefaultAutoCoverages);

  const [editingWarrantyId, setEditingWarrantyId] = useState<string | null>(
    null
  );
  const [warTitle, setWarTitle] = useState('');
  const [warProvider, setWarProvider] = useState('');
  const [warPolicyNumber, setWarPolicyNumber] = useState('');
  const [warCategory, setWarCategory] =
    useState<WarrantyCategory>('manufacturer');
  const [warStart, setWarStart] = useState(todayIsoDate());
  const [warEnd, setWarEnd] = useState('');
  const [warMaxKm, setWarMaxKm] = useState('');
  const [warCoverageSummary, setWarCoverageSummary] = useState('');
  const [warClaimsPhone, setWarClaimsPhone] = useState('');
  const [warClaimsProcedure, setWarClaimsProcedure] = useState('');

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

  const openNewPolicyModal = () => {
    setEditingPolicyId(null);
    setSelectedPresetId('');
    setInsurerName('');
    setPolicyNumber('');
    setPolicyRole('primary_auto');
    setStartDate(todayIsoDate());
    setEndDate('');
    setAnnualPremium('');
    setNoticeDays('90');
    setClaimsPhone('');
    setClaimsPhoneAbroad('');
    setClaimsProcedure('');
    setEditableCoverages(createDefaultAutoCoverages());
    setPolicyModalOpen(true);
  };

  const openEditPolicyModal = (pol: InsurancePolicy) => {
    setEditingPolicyId(pol.id);
    const matchedPreset = findInsurerPresetByName(pol.insurerName, countryCode);
    setSelectedPresetId(matchedPreset?.id ?? '');
    setInsurerName(pol.insurerName);
    setPolicyNumber(pol.policyNumber ?? '');
    setPolicyRole(pol.policyRole);
    setStartDate(pol.startDate);
    setEndDate(pol.endDate ?? '');
    setAnnualPremium(
      pol.annualPremium !== undefined ? String(pol.annualPremium) : ''
    );
    setNoticeDays(
      pol.cancellationNoticeDays !== undefined
        ? String(pol.cancellationNoticeDays)
        : ''
    );
    setClaimsPhone(pol.claimsPhone ?? pol.emergencyPhoneLocal ?? '');
    setClaimsPhoneAbroad(pol.emergencyPhoneAbroad ?? '');
    setClaimsProcedure(pol.claimsProcedure ?? '');
    setEditableCoverages(
      pol.coverages.map((c) => ({
        category: c.category,
        label: c.label,
        isCovered: c.isCovered,
        deductibleAmount: c.deductibleAmount,
        limitPerEvent: c.limitPerEvent,
        limitPerYear: c.limitPerYear,
        bonusProtected: c.bonusProtected,
        policeReportRequired: c.policeReportRequired,
        notes: c.notes,
      }))
    );
    setPolicyModalOpen(true);
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!insurerName.trim()) return;
    const nowIso = new Date().toISOString();
    const existingPolicy = editingPolicyId
      ? state.insurancePolicies.find((p) => p.id === editingPolicyId)
      : undefined;
    const policyId = existingPolicy?.id ?? createId('pol');
    const annNum = annualPremium ? Number.parseFloat(annualPremium) : undefined;
    const primaryPhone =
      claimsPhone.trim() || claimsPhoneAbroad.trim() || undefined;

    const coverages: CoverageRule[] = editableCoverages.map((cov, idx) => ({
      id: `${policyId}-cov-${idx + 1}`,
      category: cov.category,
      label:
        cov.label.trim() ||
        t(`insurance.coverageCategories.${cov.category}`),
      isCovered: cov.isCovered,
      deductibleAmount: cov.deductibleAmount,
      limitPerEvent: cov.limitPerEvent,
      limitPerYear: cov.limitPerYear,
      bonusProtected: cov.bonusProtected,
      affectsBonus: null,
      policeReportRequired:
        cov.policeReportRequired ??
        (cov.category === 'parking_damage' || cov.category === 'key_protection'
          ? true
          : null),
      preApprovalRequired: cov.category === 'glass' ? true : null,
      notes: cov.notes,
    }));

    const savedPolicy: InsurancePolicy = {
      id: policyId,
      vehicleId: activeVehicle.id,
      insurerName: insurerName.trim(),
      policyNumber: policyNumber.trim() || undefined,
      policyRole,
      greenCardCode: existingPolicy?.greenCardCode,
      excludedCountries: existingPolicy?.excludedCountries ?? [],
      currency: existingPolicy?.currency ?? currency,
      startDate,
      endDate: endDate || undefined,
      autoRenew: existingPolicy?.autoRenew ?? true,
      cancellationNoticeDays: noticeDays
        ? Number.parseInt(noticeDays, 10)
        : undefined,
      annualPremium: annNum,
      monthlyPremium: annNum ? Math.round((annNum / 12) * 100) / 100 : undefined,
      paymentInterval: existingPolicy?.paymentInterval,
      claimsPhone: primaryPhone,
      emergencyPhoneLocal: primaryPhone,
      emergencyPhoneAbroad: claimsPhoneAbroad.trim() || undefined,
      claimsEmail: existingPolicy?.claimsEmail,
      claimsProcedure: claimsProcedure.trim() || undefined,
      portalUrl: existingPolicy?.portalUrl,
      cgaVersion: existingPolicy?.cgaVersion,
      coverages,
      exclusions: existingPolicy?.exclusions ?? [],
      documentIds: existingPolicy?.documentIds ?? [],
      notes: existingPolicy?.notes,
      createdAt: existingPolicy?.createdAt ?? nowIso,
      updatedAt: nowIso,
    };

    await updateState((prev) => ({
      ...prev,
      insurancePolicies: existingPolicy
        ? prev.insurancePolicies.map((p) =>
            p.id === policyId ? savedPolicy : p
          )
        : [...prev.insurancePolicies, savedPolicy],
    }));
    setPolicyModalOpen(false);
    setEditingPolicyId(null);
    showToast(
      existingPolicy ? t('insurance.updatedToast') : savedPolicy.insurerName
    );
  };

  const openNewWarrantyModal = () => {
    setEditingWarrantyId(null);
    setWarTitle('');
    setWarProvider('');
    setWarPolicyNumber('');
    setWarCategory('manufacturer');
    setWarStart(todayIsoDate());
    setWarEnd('');
    setWarMaxKm('');
    setWarCoverageSummary('');
    setWarClaimsPhone('');
    setWarClaimsProcedure('');
    setWarrantyModalOpen(true);
  };

  const openEditWarrantyModal = (w: Warranty) => {
    setEditingWarrantyId(w.id);
    setWarTitle(w.title);
    setWarProvider(w.provider);
    setWarPolicyNumber(w.policyNumber ?? '');
    setWarCategory(w.category);
    setWarStart(w.startDate);
    setWarEnd(w.endDate);
    setWarMaxKm(w.maxKm !== undefined ? String(w.maxKm) : '');
    setWarCoverageSummary(w.coverageSummary ?? '');
    setWarClaimsPhone(w.claimsPhone ?? '');
    setWarClaimsProcedure(w.claimsProcedure ?? '');
    setWarrantyModalOpen(true);
  };

  const handleSaveWarranty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!warTitle.trim() || !warProvider.trim() || !warEnd) return;
    const nowIso = new Date().toISOString();
    const existing = editingWarrantyId
      ? state.warranties.find((w) => w.id === editingWarrantyId)
      : undefined;
    const warId = existing?.id ?? createId('war');
    const item: Warranty = {
      id: warId,
      vehicleId: activeVehicle.id,
      title: warTitle.trim(),
      provider: warProvider.trim(),
      policyNumber: warPolicyNumber.trim() || undefined,
      category: warCategory,
      startDate: warStart,
      endDate: warEnd,
      maxKm: warMaxKm ? Number.parseInt(warMaxKm, 10) : undefined,
      coverageSummary: warCoverageSummary.trim() || undefined,
      claimsPhone: warClaimsPhone.trim() || undefined,
      claimsEmail: existing?.claimsEmail,
      claimsProcedure: warClaimsProcedure.trim() || undefined,
      notes: existing?.notes,
      documentId: existing?.documentId,
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nowIso,
    };
    await updateState((prev) => ({
      ...prev,
      warranties: existing
        ? prev.warranties.map((w) => (w.id === warId ? item : w))
        : [...prev.warranties, item],
    }));
    setWarrantyModalOpen(false);
    setEditingWarrantyId(null);
    if (existing) {
      showToast(t('insurance.warrantyUpdatedToast'));
    }
  };

  return (
    <div className="space-y-6">
      {/* Compact Action Bar */}
      <button
        type="button"
        onClick={openNewPolicyModal}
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
                      onClick={() => openEditPolicyModal(pol)}
                      aria-label={t('common.edit')}
                      className="rounded-[4px] p-1 text-slate-400 hover:text-[#60A5FA] cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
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
                  {(pol.claimsPhone || pol.emergencyPhoneLocal) && (() => {
                    const localPhone =
                      pol.claimsPhone ?? pol.emergencyPhoneLocal ?? '';
                    const isPrimaryIntl = localPhone.trim().startsWith('+');
                    return (
                      <a
                        href={telHref(localPhone)}
                        className="inline-flex items-center gap-1.5 rounded-[4px] border border-white/[0.1] bg-[#0E131E] px-2.5 py-1.5 font-medium text-slate-200"
                      >
                        {isPrimaryIntl ? (
                          <Globe className="h-3 w-3 text-[#60A5FA]" />
                        ) : (
                          <Phone className="h-3 w-3 text-emerald-400" />
                        )}
                        {localPhone}
                      </a>
                    );
                  })()}
                  {pol.emergencyPhoneAbroad &&
                    pol.emergencyPhoneAbroad.trim() !==
                      (pol.claimsPhone ?? pol.emergencyPhoneLocal ?? '').trim() && (
                      <a
                        href={telHref(pol.emergencyPhoneAbroad)}
                        className="inline-flex items-center gap-1.5 rounded-[4px] border border-white/[0.1] bg-[#0E131E] px-2.5 py-1.5 font-medium text-slate-200"
                      >
                        <Globe className="h-3 w-3 text-[#60A5FA]" />
                        {pol.emergencyPhoneAbroad}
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

                {pol.claimsProcedure && (
                  <div className="rounded-[4px] border border-white/[0.08] bg-[#080B12] px-2.5 py-2 text-[11px] text-slate-300 leading-relaxed">
                    <span className="font-medium text-slate-400">
                      {t('insurance.form.claimsProcedure')} :{' '}
                    </span>
                    {pol.claimsProcedure}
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
            onClick={openNewWarrantyModal}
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
              <div key={w.id} className="space-y-2 py-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{w.title}</div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                      <span>{w.provider}</span>
                      {w.policyNumber && (
                        <>
                          <span>·</span>
                          <span className="font-mono text-slate-300">
                            {w.policyNumber}
                          </span>
                        </>
                      )}
                      <span>·</span>
                      <span>
                        {formatDateDisplay(w.startDate, countryCode)} →{' '}
                        {formatDateDisplay(w.endDate, countryCode)}
                      </span>
                      {w.maxKm ? ` · ${w.maxKm} ${t('common.km')}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditWarrantyModal(w)}
                      aria-label={t('common.edit')}
                      className="rounded-[4px] p-1 text-slate-400 hover:text-[#60A5FA] cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateState((prev) => ({
                          ...prev,
                          warranties: prev.warranties.filter(
                            (x) => x.id !== w.id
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
                {w.coverageSummary && (
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    {w.coverageSummary}
                  </p>
                )}
                {w.claimsPhone && (
                  <div>
                    <a
                      href={telHref(w.claimsPhone)}
                      className="inline-flex items-center gap-1.5 rounded-[4px] border border-white/[0.1] bg-[#0E131E] px-2.5 py-1 text-[11px] font-medium text-slate-200"
                    >
                      {w.claimsPhone.trim().startsWith('+') ? (
                        <Globe className="h-3 w-3 text-[#60A5FA]" />
                      ) : (
                        <Phone className="h-3 w-3 text-emerald-400" />
                      )}
                      {w.claimsPhone}
                    </a>
                  </div>
                )}
                {w.claimsProcedure && (
                  <div className="rounded-[4px] border border-white/[0.08] bg-[#080B12] px-2.5 py-1.5 text-[11px] text-slate-400 leading-relaxed">
                    <span className="font-medium text-slate-300">
                      {t('insurance.form.claimsProcedure')} :{' '}
                    </span>
                    {w.claimsProcedure}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Add / Edit Policy Bottom Sheet */}
      <Modal
        open={policyModalOpen}
        title={
          editingPolicyId ? t('insurance.editPolicy') : t('insurance.addPolicy')
        }
        onClose={() => {
          setPolicyModalOpen(false);
          setEditingPolicyId(null);
        }}
      >
        <form onSubmit={handleSavePolicy} className="space-y-3.5">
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
                    setClaimsPhone(
                      preset.isInternationalPrimary && preset.claimsPhoneAbroad
                        ? preset.claimsPhoneAbroad
                        : preset.claimsPhoneLocal
                    );
                    setClaimsPhoneAbroad(preset.claimsPhoneAbroad ?? '');
                    setPolicyRole(preset.defaultRole);
                    if (!editingPolicyId && preset.defaultRole === 'roadside') {
                      setEditableCoverages([
                        {
                          category: 'roadside',
                          label: t('insurance.coverageCategories.roadside'),
                          isCovered: true,
                          deductibleAmount: 0,
                          limitPerEvent: null,
                          limitPerYear: null,
                          bonusProtected: null,
                          policeReportRequired: null,
                        },
                      ]);
                    }
                  }
                }}
                className={selectClass}
              >
                <option value="">{t('insurance.form.presetPlaceholder')}</option>
                {countryInsurers.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.name}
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
            <Field label={t('insurance.form.noticeDays')}>
              <input
                type="number"
                value={noticeDays}
                onChange={(e) => setNoticeDays(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label={t('insurance.form.claimsPhone')}>
              <input
                type="tel"
                value={claimsPhone}
                onChange={(e) => setClaimsPhone(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={t('insurance.form.abroadPhone')}>
              <input
                type="tel"
                placeholder="+41 ..."
                value={claimsPhoneAbroad}
                onChange={(e) => setClaimsPhoneAbroad(e.target.value)}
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
          <Field label={t('insurance.form.claimsProcedure')}>
            <textarea
              rows={2}
              placeholder={t('insurance.form.claimsProcedurePlaceholder')}
              value={claimsProcedure}
              onChange={(e) => setClaimsProcedure(e.target.value)}
              className={`${inputClass} resize-none`}
            />
          </Field>

          <div className="space-y-2 pt-1">
            <div className={sectionTitleClass}>
              {t('insurance.form.quickCoverages')}
            </div>
            <CoverageListEditor
              currency={currency}
              coverages={editableCoverages}
              onChange={setEditableCoverages}
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => {
                setPolicyModalOpen(false);
                setEditingPolicyId(null);
              }}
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

      {/* Add / Edit Warranty Bottom Sheet */}
      <Modal
        open={warrantyModalOpen}
        title={
          editingWarrantyId
            ? t('insurance.editWarranty')
            : t('insurance.addWarranty')
        }
        onClose={() => {
          setWarrantyModalOpen(false);
          setEditingWarrantyId(null);
        }}
      >
        <form onSubmit={handleSaveWarranty} className="space-y-3.5">
          <Field label={`${t('insurance.form.warrantyTitle')} *`}>
            <input
              type="text"
              required
              value={warTitle}
              onChange={(e) => setWarTitle(e.target.value)}
              className={inputClass}
            />
          </Field>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label={`${t('insurance.form.provider')} *`}>
              <input
                type="text"
                required
                value={warProvider}
                onChange={(e) => setWarProvider(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={t('insurance.form.policyNumber')}>
              <input
                type="text"
                value={warPolicyNumber}
                onChange={(e) => setWarPolicyNumber(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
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
          <Field label={t('insurance.form.claimsPhone')}>
            <input
              type="tel"
              value={warClaimsPhone}
              onChange={(e) => setWarClaimsPhone(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label={t('insurance.form.coverageSummary')}>
            <textarea
              rows={2}
              value={warCoverageSummary}
              onChange={(e) => setWarCoverageSummary(e.target.value)}
              className={`${inputClass} resize-none`}
            />
          </Field>
          <Field label={t('insurance.form.claimsProcedure')}>
            <textarea
              rows={2}
              placeholder={t('insurance.form.claimsProcedurePlaceholder')}
              value={warClaimsProcedure}
              onChange={(e) => setWarClaimsProcedure(e.target.value)}
              className={`${inputClass} resize-none`}
            />
          </Field>
          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => {
                setWarrantyModalOpen(false);
                setEditingWarrantyId(null);
              }}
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
