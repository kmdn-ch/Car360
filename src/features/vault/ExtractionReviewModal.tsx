import React, { useState } from 'react';
import { AlertTriangle, Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  findInsurerPresetByName,
  getInsurerPresetsForCountry,
} from '../../domain/presets/insurers';
import {
  findLenderPresetByName,
  getLenderPresetsForCountry,
} from '../../domain/presets/lenders';
import type {
  CountryCode,
  DocumentKind,
  FinancingContractExtraction,
  FuelType,
  InsurancePolicyExtraction,
  MaintenanceInvoiceExtraction,
  PolicyRole,
  VehicleRegistrationExtraction,
  WarrantyExtraction,
} from '../../domain/schemas';
import {
  evaluateTemplateCompletion,
  type AnyExtractionEnvelope,
  type DocumentOcrResult,
} from '../../intelligence';
import {
  getOfficialCodeForField,
  type RegistrationTargetField,
} from '../../domain/presets/registrationNomenclature';
import {
  CoverageListEditor,
  type EditableCoverageItem,
} from '../insurance/CoverageListEditor';
import { BrandBadge } from '../../shared/components/BrandBadge';
import { RegistrationNomenclatureGuide } from '../../shared/components/RegistrationNomenclatureGuide';
import {
  Field,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
  selectClass,
} from '../../shared/components/FormPrimitives';
import { Modal } from '../../shared/components/Modal';

const FUEL_OPTIONS: FuelType[] = [
  'petrol',
  'diesel',
  'hybrid',
  'phev',
  'ev',
  'lpg',
  'hydrogen',
  'other',
];

const REVIEW_KIND_OPTIONS: DocumentKind[] = [
  'vehicle_registration',
  'insurance_policy',
  'financing_contract',
  'warranty_certificate',
  'maintenance_invoice',
  'other',
];

interface ExtractionReviewModalProps {
  open: boolean;
  filename: string;
  envelope: AnyExtractionEnvelope | null;
  ocrResult?: DocumentOcrResult | null;
  needsOcr: boolean;
  countryCode?: CountryCode;
  onChangeKind?: (kind: DocumentKind) => void | Promise<void>;
  onConfirm: (editedEnvelope: AnyExtractionEnvelope) => void;
  onStoreOnly: () => void;
}

const ConfidenceLine: React.FC<{ confidence: number; pageNumber?: number }> = ({
  confidence,
  pageNumber,
}) => {
  const { t } = useTranslation();
  const pct = Math.round(confidence * 100);
  const isHigh = confidence >= 0.75;
  return (
    <div className="mt-1 flex items-center gap-2 text-[10px]">
      <span className={isHigh ? 'text-emerald-400' : 'text-amber-300'}>
        {isHigh
          ? t('vault.review.confidenceHigh', { pct })
          : t('vault.review.confidenceLow', { pct })}
      </span>
      {pageNumber && (
        <span className="text-slate-500">
          {t('vault.review.sourcePage', { page: pageNumber })}
        </span>
      )}
    </div>
  );
};

export const ExtractionReviewModal: React.FC<ExtractionReviewModalProps> = ({
  open,
  filename,
  envelope,
  ocrResult,
  needsOcr,
  countryCode = 'CH',
  onChangeKind,
  onConfirm,
  onStoreOnly,
}) => {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<AnyExtractionEnvelope | null>(envelope);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [isReclassifying, setIsReclassifying] = useState(false);

  React.useEffect(() => {
    setDraft(envelope ? structuredClone(envelope) : null);
    setCancelConfirmOpen(false);
    setIsReclassifying(false);
  }, [envelope]);

  if (!open || !draft) return null;

  const renderFields = () => {
    switch (draft.detectedKind) {
      case 'insurance_policy': {
        const p = draft.payload as InsurancePolicyExtraction;
        const updateIns = (patch: Partial<InsurancePolicyExtraction>) =>
          setDraft({ ...draft, payload: { ...p, ...patch } });
        const countryInsurers = getInsurerPresetsForCountry(countryCode);
        const currentPreset = p.insurerName.value
          ? findInsurerPresetByName(p.insurerName.value, countryCode)
          : null;
        return (
          <div className="space-y-3">
            {countryInsurers.length > 0 && (
              <Field
                label={t('insurance.form.presetLabel', {
                  country: t(`country.names.${countryCode}`),
                })}
              >
                <select
                  className={selectClass}
                  value={currentPreset?.id ?? ''}
                  onChange={(e) => {
                    const preset = countryInsurers.find(
                      (item) => item.id === e.target.value
                    );
                    if (!preset) return;
                    const primaryPhone =
                      preset.isInternationalPrimary && preset.claimsPhoneAbroad
                        ? preset.claimsPhoneAbroad
                        : preset.claimsPhoneLocal;
                    updateIns({
                      insurerName: {
                        ...p.insurerName,
                        value: preset.name,
                        confidence: 1,
                      },
                      policyRole: {
                        ...p.policyRole,
                        value: preset.defaultRole,
                        confidence: 1,
                      },
                      emergencyPhoneLocal: {
                        ...p.emergencyPhoneLocal,
                        value: primaryPhone,
                        confidence: 1,
                      },
                      emergencyPhoneAbroad: preset.claimsPhoneAbroad
                        ? {
                            ...p.emergencyPhoneAbroad,
                            value: preset.claimsPhoneAbroad,
                            confidence: 1,
                          }
                        : p.emergencyPhoneAbroad,
                    });
                  }}
                >
                  <option value="">
                    {t('insurance.form.presetPlaceholder')}
                  </option>
                  {countryInsurers.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <div>
              <Field label={t('insurance.form.insurerName')}>
                <div className="flex items-center gap-2">
                  <BrandBadge
                    kind="insurer"
                    name={p.insurerName.value}
                    countryCode={countryCode}
                    size="sm"
                  />
                  <input
                    type="text"
                    className={inputClass}
                    value={p.insurerName.value ?? ''}
                    onChange={(e) =>
                      updateIns({
                        insurerName: {
                          ...p.insurerName,
                          value: e.target.value || null,
                        },
                      })
                    }
                  />
                </div>
              </Field>
              <ConfidenceLine
                confidence={p.insurerName.confidence}
                pageNumber={p.insurerName.provenance?.pageNumber}
              />
            </div>
            <Field label={t('insurance.form.role')}>
              <select
                className={selectClass}
                value={p.policyRole.value ?? 'primary_auto'}
                onChange={(e) =>
                  updateIns({
                    policyRole: {
                      ...p.policyRole,
                      value: e.target.value as PolicyRole,
                      confidence: 1,
                    },
                  })
                }
              >
                {(
                  [
                    'primary_auto',
                    'complementary',
                    'roadside',
                    'legal',
                    'other',
                  ] as PolicyRole[]
                ).map((role) => (
                  <option key={role} value={role}>
                    {t(`insurance.roles.${role}`)}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label={t('insurance.form.policyNumber')}>
                <input
                  type="text"
                  className={inputClass}
                  value={p.policyNumber.value ?? ''}
                  onChange={(e) =>
                    updateIns({
                      policyNumber: {
                        ...p.policyNumber,
                        value: e.target.value || null,
                      },
                    })
                  }
                />
              </Field>
              <Field label={t('insurance.form.annualPremium')}>
                <input
                  type="number"
                  step="0.01"
                  className={inputClass}
                  value={p.annualPremium.value ?? ''}
                  onChange={(e) =>
                    updateIns({
                      annualPremium: {
                        ...p.annualPremium,
                        value: e.target.value ? Number(e.target.value) : null,
                      },
                    })
                  }
                />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label={t('insurance.form.startDate')}>
                <input
                  type="date"
                  className={inputClass}
                  value={p.startDate.value ?? ''}
                  onChange={(e) =>
                    updateIns({
                      startDate: {
                        ...p.startDate,
                        value: e.target.value || null,
                      },
                    })
                  }
                />
              </Field>
              <Field label={t('insurance.form.endDate')}>
                <input
                  type="date"
                  className={inputClass}
                  value={p.endDate.value ?? ''}
                  onChange={(e) =>
                    updateIns({
                      endDate: {
                        ...p.endDate,
                        value: e.target.value || null,
                      },
                    })
                  }
                />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label={t('insurance.form.claimsPhone')}>
                <input
                  type="tel"
                  className={inputClass}
                  value={p.emergencyPhoneLocal.value ?? ''}
                  onChange={(e) =>
                    updateIns({
                      emergencyPhoneLocal: {
                        ...p.emergencyPhoneLocal,
                        value: e.target.value || null,
                      },
                    })
                  }
                />
              </Field>
              <Field label={t('insurance.form.abroadPhone')}>
                <input
                  type="tel"
                  className={inputClass}
                  placeholder="+41 ..."
                  value={p.emergencyPhoneAbroad.value ?? ''}
                  onChange={(e) =>
                    updateIns({
                      emergencyPhoneAbroad: {
                        ...p.emergencyPhoneAbroad,
                        value: e.target.value || null,
                      },
                    })
                  }
                />
              </Field>
            </div>
            <Field label={t('insurance.form.claimsProcedure')}>
              <textarea
                rows={2}
                className={`${inputClass} resize-none`}
                placeholder={t('insurance.form.claimsProcedurePlaceholder')}
                value={p.claimsProcedure.value ?? ''}
                onChange={(e) =>
                  updateIns({
                    claimsProcedure: {
                      ...p.claimsProcedure,
                      value: e.target.value || null,
                    },
                  })
                }
              />
            </Field>
            <div className="border-t border-white/[0.08] pt-2.5 space-y-2 text-xs text-slate-400">
              <div className="flex items-center justify-between">
                <span>
                  {t('vault.review.coveragesDetected', {
                    count: p.coverages.length,
                  })}
                </span>
              </div>
              <CoverageListEditor
                compact
                currency={p.currency.value ?? 'CHF'}
                coverages={p.coverages}
                onChange={(nextCoverages: EditableCoverageItem[]) =>
                  updateIns({
                    coverages: nextCoverages.map((cov, idx) => ({
                      ...cov,
                      label:
                        cov.label.trim() ||
                        t(`insurance.coverageCategories.${cov.category}`),
                      confidence: p.coverages[idx]?.confidence ?? 1,
                      provenance: p.coverages[idx]?.provenance,
                    })),
                  })
                }
              />
            </div>
          </div>
        );
      }

      case 'financing_contract': {
        const p = draft.payload as FinancingContractExtraction;
        const updateFin = (patch: Partial<FinancingContractExtraction>) =>
          setDraft({ ...draft, payload: { ...p, ...patch } });
        const countryLenders = getLenderPresetsForCountry(countryCode);
        const currentLenderPreset = p.lenderName.value
          ? findLenderPresetByName(p.lenderName.value, countryCode)
          : null;
        const rows = p.amortizationSchedule.rows;
        const previewRows =
          rows.length <= 6
            ? rows
            : [...rows.slice(0, 3), ...rows.slice(-2)];
        return (
          <div className="space-y-3">
            {countryLenders.length > 0 && (
              <Field
                label={t('financing.lenderPresetLabel', {
                  country: t(`country.names.${countryCode}`),
                })}
              >
                <select
                  className={selectClass}
                  value={currentLenderPreset?.id ?? ''}
                  onChange={(e) => {
                    const preset = countryLenders.find(
                      (item) => item.id === e.target.value
                    );
                    if (!preset) return;
                    updateFin({
                      lenderName: {
                        ...p.lenderName,
                        value: preset.name,
                        confidence: 1,
                      },
                      lenderPhone: {
                        ...p.lenderPhone,
                        value: preset.phone,
                        confidence: 1,
                      },
                    });
                  }}
                >
                  <option value="">
                    {t('financing.lenderPresetPlaceholder')}
                  </option>
                  {countryLenders.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <div className="grid grid-cols-2 gap-2.5">
              <Field label={t('financing.lender')}>
                <div className="flex items-center gap-2">
                  <BrandBadge
                    kind="lender"
                    name={p.lenderName.value}
                    countryCode={countryCode}
                    size="sm"
                  />
                  <input
                    type="text"
                    className={inputClass}
                    value={p.lenderName.value ?? ''}
                    onChange={(e) =>
                      updateFin({
                        lenderName: {
                          ...p.lenderName,
                          value: e.target.value || null,
                        },
                      })
                    }
                  />
                </div>
              </Field>
              <Field label={t('financing.contractNumber')}>
                <input
                  type="text"
                  className={inputClass}
                  value={p.contractNumber.value ?? ''}
                  onChange={(e) =>
                    updateFin({
                      contractNumber: {
                        ...p.contractNumber,
                        value: e.target.value || null,
                      },
                    })
                  }
                />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label={t('financing.monthlyPayment')}>
                <input
                  type="number"
                  step="0.01"
                  className={inputClass}
                  value={p.monthlyPayment.value ?? ''}
                  onChange={(e) =>
                    updateFin({
                      monthlyPayment: {
                        ...p.monthlyPayment,
                        value: e.target.value ? Number(e.target.value) : null,
                      },
                    })
                  }
                />
              </Field>
              <Field label={`${t('financing.duration')} (${t('common.months')})`}>
                <input
                  type="number"
                  min={1}
                  max={240}
                  className={inputClass}
                  value={p.durationMonths.value ?? ''}
                  onChange={(e) =>
                    updateFin({
                      durationMonths: {
                        ...p.durationMonths,
                        value: e.target.value ? Number(e.target.value) : null,
                      },
                    })
                  }
                />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label={t('financing.residualValue')}>
                <input
                  type="number"
                  step="0.01"
                  className={inputClass}
                  value={p.residualValue.value ?? ''}
                  onChange={(e) =>
                    updateFin({
                      residualValue: {
                        ...p.residualValue,
                        value: e.target.value ? Number(e.target.value) : null,
                      },
                    })
                  }
                />
              </Field>
              <Field label={t('financing.annualKm')}>
                <input
                  type="number"
                  min={0}
                  className={inputClass}
                  value={p.annualKmAllowance.value ?? ''}
                  onChange={(e) =>
                    updateFin({
                      annualKmAllowance: {
                        ...p.annualKmAllowance,
                        value: e.target.value ? Number(e.target.value) : null,
                      },
                    })
                  }
                />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label={t('insurance.form.startDate')}>
                <input
                  type="date"
                  className={inputClass}
                  value={p.startDate.value ?? ''}
                  onChange={(e) =>
                    updateFin({
                      startDate: {
                        ...p.startDate,
                        value: e.target.value || null,
                      },
                    })
                  }
                />
              </Field>
              <Field label={t('insurance.form.endDate')}>
                <input
                  type="date"
                  className={inputClass}
                  value={p.endDate.value ?? ''}
                  onChange={(e) =>
                    updateFin({
                      endDate: {
                        ...p.endDate,
                        value: e.target.value || null,
                      },
                    })
                  }
                />
              </Field>
            </div>
            <div className="border-t border-white/[0.08] pt-2.5 space-y-2 text-xs text-slate-400">
              <div>
                {t('vault.review.scheduleRowsDetected', {
                  count: rows.length,
                })}
              </div>
              {previewRows.length > 0 && (
                <div className="overflow-x-auto rounded-[4px] border border-white/[0.08] bg-[#0A0E16]">
                  <table className="w-full text-[10px] tabular-nums">
                    <thead>
                      <tr className="border-b border-white/[0.08] text-slate-500">
                        <th className="px-2 py-1 text-left">
                          {t('financing.colMonth')}
                        </th>
                        <th className="px-2 py-1 text-left">
                          {t('financing.colDate')}
                        </th>
                        <th className="px-2 py-1 text-right">
                          {t('financing.colBalance')}
                        </th>
                        <th className="px-2 py-1 text-right">
                          {t('financing.colBuyout')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06] text-slate-300">
                      {previewRows.map((row) => (
                        <tr key={row.monthIndex}>
                          <td className="px-2 py-1">{row.monthIndex}</td>
                          <td className="px-2 py-1">{row.dueDate ?? '—'}</td>
                          <td className="px-2 py-1 text-right">
                            {row.remainingBalance !== undefined
                              ? row.remainingBalance.toFixed(2)
                              : '—'}
                          </td>
                          <td className="px-2 py-1 text-right">
                            {row.earlyBuyoutValue !== undefined
                              ? row.earlyBuyoutValue.toFixed(2)
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        );
      }

      case 'vehicle_registration': {
        const p = draft.payload as VehicleRegistrationExtraction;
        const updateReg = (patch: Partial<VehicleRegistrationExtraction>) =>
          setDraft({ ...draft, payload: { ...p, ...patch } });
        const withCode = (
          label: string,
          field: Exclude<RegistrationTargetField, 'none'>
        ) => {
          const code = getOfficialCodeForField(field, countryCode);
          return code ? `${label} (${code})` : label;
        };
        return (
          <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <Field label={withCode(t('onboarding.makeLabel'), 'make')}>
              <div className="flex items-center gap-2">
                <BrandBadge kind="vehicle" name={p.make.value} size="sm" />
                <input
                  type="text"
                  className={inputClass}
                  value={p.make.value ?? ''}
                  onChange={(e) =>
                    updateReg({
                      make: { ...p.make, value: e.target.value || null },
                    })
                  }
                />
              </div>
            </Field>
            <Field label={withCode(t('onboarding.modelLabel'), 'model')}>
              <input
                type="text"
                className={inputClass}
                value={p.model.value ?? ''}
                onChange={(e) =>
                  updateReg({
                    model: { ...p.model, value: e.target.value || null },
                  })
                }
              />
            </Field>
            <div className="col-span-2">
              <Field label={withCode(t('vehicle.typeLabel'), 'vehicleType')}>
                <input
                  type="text"
                  className={inputClass}
                  value={p.vehicleType.value ?? ''}
                  onChange={(e) =>
                    updateReg({
                      vehicleType: {
                        ...p.vehicleType,
                        value: e.target.value || null,
                      },
                    })
                  }
                />
              </Field>
            </div>
            <Field label={withCode(t('onboarding.plateLabel'), 'plateNumber')}>
              <input
                type="text"
                className={`${inputClass} font-mono uppercase`}
                value={p.plateNumber.value ?? ''}
                onChange={(e) =>
                  updateReg({
                    plateNumber: {
                      ...p.plateNumber,
                      value: e.target.value || null,
                    },
                  })
                }
              />
            </Field>
            <Field label={withCode(t('onboarding.fuelLabel'), 'fuelType')}>
              <select
                className={selectClass}
                value={p.fuelType.value ?? ''}
                onChange={(e) =>
                  updateReg({
                    fuelType: {
                      ...p.fuelType,
                      value: (e.target.value || null) as FuelType | null,
                    },
                  })
                }
              >
                <option value="">—</option>
                {FUEL_OPTIONS.map((f) => (
                  <option key={f} value={f}>
                    {t(`fuel.${f}`)}
                  </option>
                ))}
              </select>
            </Field>
            <div className="col-span-2">
              <Field label={withCode(t('onboarding.vinLabel'), 'vin')}>
                <input
                  type="text"
                  className={`${inputClass} font-mono uppercase`}
                  value={p.vin.value ?? ''}
                  onChange={(e) =>
                    updateReg({
                      vin: { ...p.vin, value: e.target.value.toUpperCase() || null },
                    })
                  }
                />
              </Field>
            </div>
            <Field label={withCode(t('onboarding.firstRegLabel'), 'firstRegistrationDate')}>
              <input
                type="date"
                className={inputClass}
                value={p.firstRegistrationDate.value ?? ''}
                onChange={(e) =>
                  updateReg({
                    firstRegistrationDate: {
                      ...p.firstRegistrationDate,
                      value: e.target.value || null,
                    },
                  })
                }
              />
            </Field>
            <Field label={withCode(t('vehicle.inspectionDateLabel'), 'lastInspectionDate')}>
              <input
                type="date"
                className={inputClass}
                value={p.lastInspectionDate.value ?? ''}
                onChange={(e) =>
                  updateReg({
                    lastInspectionDate: {
                      ...p.lastInspectionDate,
                      value: e.target.value || null,
                    },
                  })
                }
              />
            </Field>
            <Field label={withCode(t('vehicle.powerKwLabel'), 'powerKw')}>
              <input
                type="number"
                step="0.1"
                className={inputClass}
                value={p.powerKw.value ?? ''}
                onChange={(e) =>
                  updateReg({
                    powerKw: {
                      ...p.powerKw,
                      value: e.target.value ? Number(e.target.value) : null,
                    },
                  })
                }
              />
            </Field>
            <Field label={withCode(t('vehicle.displacementCcLabel'), 'displacementCc')}>
              <input
                type="number"
                min={0}
                className={inputClass}
                value={p.displacementCc.value ?? ''}
                onChange={(e) =>
                  updateReg({
                    displacementCc: {
                      ...p.displacementCc,
                      value: e.target.value
                        ? Number.parseInt(e.target.value, 10)
                        : null,
                    },
                  })
                }
              />
            </Field>
            <Field label={withCode(t('vehicle.grossWeightLabel'), 'grossWeightKg')}>
              <input
                type="number"
                min={0}
                className={inputClass}
                value={p.grossWeightKg.value ?? ''}
                onChange={(e) =>
                  updateReg({
                    grossWeightKg: {
                      ...p.grossWeightKg,
                      value: e.target.value
                        ? Number.parseInt(e.target.value, 10)
                        : null,
                    },
                  })
                }
              />
            </Field>
            <Field label={withCode(t('vehicle.seatsLabel'), 'seatsCount')}>
              <input
                type="number"
                min={1}
                max={99}
                className={inputClass}
                value={p.seatsCount.value ?? ''}
                onChange={(e) =>
                  updateReg({
                    seatsCount: {
                      ...p.seatsCount,
                      value: e.target.value
                        ? Number.parseInt(e.target.value, 10)
                        : null,
                    },
                  })
                }
              />
            </Field>
            <Field label={withCode(t('vehicle.colorLabel'), 'color')}>
              <input
                type="text"
                className={inputClass}
                value={p.color.value ?? ''}
                onChange={(e) =>
                  updateReg({
                    color: {
                      ...p.color,
                      value: e.target.value || null,
                    },
                  })
                }
              />
            </Field>
            <Field label={withCode(t('vehicle.registrationSerialLabel'), 'registrationSerial')}>
              <input
                type="text"
                className={`${inputClass} font-mono`}
                value={p.registrationSerial.value ?? ''}
                onChange={(e) =>
                  updateReg({
                    registrationSerial: {
                      ...p.registrationSerial,
                      value: e.target.value || null,
                    },
                  })
                }
              />
            </Field>
          </div>
          <RegistrationNomenclatureGuide countryCode={countryCode} />
          </div>
        );
      }

      case 'warranty_certificate': {
        const p = draft.payload as WarrantyExtraction;
        const updateWar = (patch: Partial<WarrantyExtraction>) =>
          setDraft({ ...draft, payload: { ...p, ...patch } });
        return (
          <div className="space-y-3">
            <Field label={t('insurance.form.warrantyTitle')}>
              <input
                type="text"
                className={inputClass}
                value={p.title.value ?? ''}
                onChange={(e) =>
                  updateWar({
                    title: { ...p.title, value: e.target.value || null },
                  })
                }
              />
            </Field>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label={t('insurance.form.provider')}>
                <input
                  type="text"
                  className={inputClass}
                  value={p.provider.value ?? ''}
                  onChange={(e) =>
                    updateWar({
                      provider: { ...p.provider, value: e.target.value || null },
                    })
                  }
                />
              </Field>
              <Field label={t('insurance.form.policyNumber')}>
                <input
                  type="text"
                  className={inputClass}
                  value={p.policyNumber.value ?? ''}
                  onChange={(e) =>
                    updateWar({
                      policyNumber: {
                        ...p.policyNumber,
                        value: e.target.value || null,
                      },
                    })
                  }
                />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label={t('insurance.form.startDate')}>
                <input
                  type="date"
                  className={inputClass}
                  value={p.startDate.value ?? ''}
                  onChange={(e) =>
                    updateWar({
                      startDate: {
                        ...p.startDate,
                        value: e.target.value || null,
                      },
                    })
                  }
                />
              </Field>
              <Field label={t('insurance.form.endDate')}>
                <input
                  type="date"
                  className={inputClass}
                  value={p.endDate.value ?? ''}
                  onChange={(e) =>
                    updateWar({
                      endDate: { ...p.endDate, value: e.target.value || null },
                    })
                  }
                />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label={t('insurance.form.claimsPhone')}>
                <input
                  type="tel"
                  className={inputClass}
                  value={p.claimsPhone.value ?? ''}
                  onChange={(e) =>
                    updateWar({
                      claimsPhone: {
                        ...p.claimsPhone,
                        value: e.target.value || null,
                      },
                    })
                  }
                />
              </Field>
              <Field label={t('insurance.form.maxKm')}>
                <input
                  type="number"
                  min={0}
                  className={inputClass}
                  value={p.maxKm.value ?? ''}
                  onChange={(e) =>
                    updateWar({
                      maxKm: {
                        ...p.maxKm,
                        value: e.target.value
                          ? Number.parseInt(e.target.value, 10)
                          : null,
                      },
                    })
                  }
                />
              </Field>
            </div>
            <Field label={t('insurance.form.coverageSummary')}>
              <textarea
                rows={2}
                className={`${inputClass} resize-none`}
                value={p.coverageSummary.value ?? ''}
                onChange={(e) =>
                  updateWar({
                    coverageSummary: {
                      ...p.coverageSummary,
                      value: e.target.value || null,
                    },
                  })
                }
              />
            </Field>
            <Field label={t('insurance.form.claimsProcedure')}>
              <textarea
                rows={2}
                className={`${inputClass} resize-none`}
                placeholder={t('insurance.form.claimsProcedurePlaceholder')}
                value={p.claimsProcedure.value ?? ''}
                onChange={(e) =>
                  updateWar({
                    claimsProcedure: {
                      ...p.claimsProcedure,
                      value: e.target.value || null,
                    },
                  })
                }
              />
            </Field>
          </div>
        );
      }

      case 'maintenance_invoice':
      case 'other': {
        const p = draft.payload as MaintenanceInvoiceExtraction;
        const updateInv = (patch: Partial<MaintenanceInvoiceExtraction>) =>
          setDraft({ ...draft, payload: { ...p, ...patch } });
        return (
          <div className="space-y-3">
            <Field label={t('maintenance.form.title')}>
              <input
                type="text"
                className={inputClass}
                value={p.title.value ?? ''}
                onChange={(e) =>
                  updateInv({
                    title: { ...p.title, value: e.target.value || null },
                  })
                }
              />
            </Field>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label={t('maintenance.form.date')}>
                <input
                  type="date"
                  className={inputClass}
                  value={p.date.value ?? ''}
                  onChange={(e) =>
                    updateInv({
                      date: { ...p.date, value: e.target.value || null },
                    })
                  }
                />
              </Field>
              <Field label={t('maintenance.form.cost')}>
                <input
                  type="number"
                  step="0.01"
                  className={inputClass}
                  value={p.totalAmount.value ?? ''}
                  onChange={(e) =>
                    updateInv({
                      totalAmount: {
                        ...p.totalAmount,
                        value: e.target.value ? Number(e.target.value) : null,
                      },
                    })
                  }
                />
              </Field>
            </div>
          </div>
        );
      }
    }
  };

  const extractedRawText = ocrResult
    ? ocrResult.pages
        .map((p) => p.rawText.trim())
        .filter(Boolean)
        .join('\n\n')
    : '';

  const templateCompletion = evaluateTemplateCompletion(draft, countryCode);

  const requestCancel = () => {
    setCancelConfirmOpen(true);
  };

  return (
    <Modal
      open={open}
      title={t('vault.review.title')}
      subtitle={`${filename} · ${t(`vault.kinds.${draft.detectedKind}`)}`}
      preventBackdropClose
      onClose={requestCancel}
    >
      <div className="space-y-4">
        {cancelConfirmOpen ? (
          <div className="space-y-4 py-2">
            <div className="flex items-start gap-2.5 rounded-[6px] border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-100">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300 mt-0.5" />
              <div className="space-y-1">
                <div className="font-semibold">
                  {t('vault.review.cancelConfirmTitle')}
                </div>
                <p className="text-[11px] text-amber-200/80 leading-relaxed">
                  {t('vault.review.cancelConfirmText')}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setCancelConfirmOpen(false)}
                className={secondaryBtnClass}
              >
                {t('vault.review.continueReviewBtn')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setCancelConfirmOpen(false);
                  onStoreOnly();
                }}
                className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-[6px] bg-rose-600 px-4 text-xs font-semibold text-white cursor-pointer"
              >
                {t('vault.review.confirmCancelBtn')}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>{t('vault.review.engineLabel')}</span>
              <span className="rounded-[4px] border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                {t('vault.review.engineRules')}
              </span>
            </div>

            {needsOcr && (
              <div className="flex items-start gap-2 border-l-2 border-amber-400 pl-3 text-xs text-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{t('onboarding.scanLowText')}</span>
              </div>
            )}

            {onChangeKind && (
              <Field label={t('vault.review.documentKindLabel')}>
                <select
                  disabled={isReclassifying}
                  value={draft.detectedKind}
                  onChange={(e) => {
                    const nextKind = e.target.value as DocumentKind;
                    setIsReclassifying(true);
                    void Promise.resolve(onChangeKind(nextKind)).finally(() => {
                      setIsReclassifying(false);
                    });
                  }}
                  className={selectClass}
                >
                  {REVIEW_KIND_OPTIONS.map((k) => (
                    <option key={k} value={k}>
                      {t(`vault.kinds.${k}`)}
                    </option>
                  ))}
                </select>
                {isReclassifying && (
                  <p className="mt-1 text-[11px] text-[#60A5FA]">
                    {t('vault.review.reclassifying')}
                  </p>
                )}
              </Field>
            )}

            {templateCompletion && (
              <div className="rounded-[4px] border border-white/[0.08] bg-[#0A0E16] px-3 py-2 space-y-1 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-200">
                    {t('vault.templates.completionBadge', {
                      title: t(templateCompletion.templateTitleKey),
                      matched: templateCompletion.matchedCount,
                      total: templateCompletion.totalCount,
                    })}
                  </span>
                  {draft.classificationConfidence !== undefined && (
                    <span
                      className={`shrink-0 rounded-[4px] px-1.5 py-0.5 text-[10px] font-medium tabular-nums ${
                        draft.classificationConfidence >= 0.75
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-amber-500/15 text-amber-300'
                      }`}
                    >
                      {t('vault.templates.assumptionConfidence', {
                        pct: Math.round(draft.classificationConfidence * 100),
                      })}
                    </span>
                  )}
                </div>
                {templateCompletion.missingLabelKeys.length > 0 && (
                  <div className="text-[10px] text-amber-300/90 leading-relaxed">
                    {t('vault.templates.missingPrefix')} :{' '}
                    {templateCompletion.missingLabelKeys
                      .map((k) => t(k))
                      .join(', ')}
                  </div>
                )}
              </div>
            )}

            {renderFields()}

            {ocrResult && (
              <details className="rounded-[4px] border border-white/[0.08] bg-[#0A0E16] px-3 py-2 text-xs">
                <summary className="cursor-pointer select-none text-[11px] font-medium text-slate-400">
                  {t('vault.review.rawTextToggle')}
                </summary>
                <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words font-mono text-[10px] leading-relaxed text-slate-300">
                  {extractedRawText || t('vault.review.rawTextEmpty')}
                </pre>
              </details>
            )}

            <div className="space-y-2 pt-2 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() => onConfirm(draft)}
                className={`${primaryBtnClass} w-full`}
              >
                <Check className="h-4 w-4" />
                {t('vault.review.applyBtn')}
              </button>
              <button
                type="button"
                onClick={requestCancel}
                className={`${secondaryBtnClass} w-full text-xs`}
              >
                {t('vault.review.storeOnlyBtn')}
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
};
