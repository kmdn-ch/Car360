import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, FileText, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type {
  FinancingContractExtraction,
  InsurancePolicyExtraction,
  MaintenanceInvoiceExtraction,
  VehicleRegistrationExtraction,
  WarrantyExtraction,
} from '../../domain/schemas';
import type { AnyExtractionEnvelope } from '../../intelligence';
import {
  Field,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
} from '../../shared/components/FormPrimitives';
import { Modal } from '../../shared/components/Modal';

interface ExtractionReviewModalProps {
  open: boolean;
  filename: string;
  envelope: AnyExtractionEnvelope | null;
  needsOcr: boolean;
  onConfirm: (editedEnvelope: AnyExtractionEnvelope) => void;
  onStoreOnly: () => void;
}

interface ConfidenceMetaProps {
  confidence: number;
  pageNumber?: number;
  quote?: string;
}

const ConfidenceMeta: React.FC<ConfidenceMetaProps> = ({
  confidence,
  pageNumber,
  quote,
}) => {
  const { t } = useTranslation();
  const pct = Math.round(confidence * 100);
  const isHigh = confidence >= 0.75;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
      <span
        className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium ${
          isHigh
            ? 'bg-emerald-500/15 text-emerald-300'
            : 'bg-amber-500/15 text-amber-300'
        }`}
      >
        {isHigh ? (
          <CheckCircle2 className="h-3 w-3" />
        ) : (
          <AlertTriangle className="h-3 w-3" />
        )}
        {isHigh
          ? t('vault.review.confidenceHigh', { pct })
          : t('vault.review.confidenceLow', { pct })}
      </span>
      {pageNumber && (
        <span className="text-slate-400">
          {t('vault.review.sourcePage', { page: pageNumber })}
        </span>
      )}
      {quote && (
        <span className="truncate max-w-full text-slate-500 italic">
          « {quote} »
        </span>
      )}
    </div>
  );
};

export const ExtractionReviewModal: React.FC<ExtractionReviewModalProps> = ({
  open,
  filename,
  envelope,
  needsOcr,
  onConfirm,
  onStoreOnly,
}) => {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<AnyExtractionEnvelope | null>(envelope);

  // Sync draft when a new envelope opens
  React.useEffect(() => {
    setDraft(envelope ? structuredClone(envelope) : null);
  }, [envelope]);

  if (!open || !draft) return null;

  const renderFields = () => {
    switch (draft.detectedKind) {
      case 'insurance_policy': {
        const p = draft.payload as InsurancePolicyExtraction;
        const updateIns = (patch: Partial<InsurancePolicyExtraction>) =>
          setDraft({ ...draft, payload: { ...p, ...patch } });

        return (
          <div className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Field label={t('insurance.form.insurerName')}>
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
                </Field>
                <ConfidenceMeta
                  confidence={p.insurerName.confidence}
                  pageNumber={p.insurerName.provenance?.pageNumber}
                  quote={p.insurerName.provenance?.quote}
                />
              </div>

              <div>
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
                <ConfidenceMeta
                  confidence={p.policyNumber.confidence}
                  pageNumber={p.policyNumber.provenance?.pageNumber}
                />
              </div>

              <div>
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
                <ConfidenceMeta confidence={p.annualPremium.confidence} />
              </div>

              <div>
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
                <ConfidenceMeta confidence={p.emergencyPhoneLocal.confidence} />
              </div>

              <div>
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
              </div>

              <div>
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
            </div>

            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-2">
              <div className="text-xs font-medium text-slate-300">
                {t('vault.review.coveragesDetected', {
                  count: p.coverages.length,
                })}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {p.coverages.map((c, idx) => (
                  <span
                    key={`${c.category}-${idx}`}
                    className={`rounded-lg px-2 py-1 text-xs ${
                      c.isCovered
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-rose-500/15 text-rose-300 line-through'
                    }`}
                  >
                    {c.label}
                    {c.deductibleAmount !== null
                      ? ` (${c.deductibleAmount})`
                      : ''}
                  </span>
                ))}
              </div>
            </div>
          </div>
        );
      }

      case 'financing_contract': {
        const p = draft.payload as FinancingContractExtraction;
        const updateFin = (patch: Partial<FinancingContractExtraction>) =>
          setDraft({ ...draft, payload: { ...p, ...patch } });

        return (
          <div className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Field label={t('financing.lender')}>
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
                </Field>
                <ConfidenceMeta confidence={p.lenderName.confidence} />
              </div>

              <div>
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
                <ConfidenceMeta confidence={p.monthlyPayment.confidence} />
              </div>

              <div>
                <Field label={t('financing.duration')}>
                  <input
                    type="number"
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

              <div>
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
              </div>

              <div>
                <Field label={t('financing.annualKm')}>
                  <input
                    type="number"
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

              <div>
                <Field label={t('financing.damageThreshold')}>
                  <input
                    type="number"
                    className={inputClass}
                    value={p.damageNotificationThreshold.value ?? ''}
                    onChange={(e) =>
                      updateFin({
                        damageNotificationThreshold: {
                          ...p.damageNotificationThreshold,
                          value: e.target.value ? Number(e.target.value) : null,
                        },
                      })
                    }
                  />
                </Field>
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-slate-300">
              {t('vault.review.scheduleRowsDetected', {
                count: p.amortizationSchedule.rows.length,
              })}
            </div>
          </div>
        );
      }

      case 'vehicle_registration': {
        const p = draft.payload as VehicleRegistrationExtraction;
        const updateReg = (patch: Partial<VehicleRegistrationExtraction>) =>
          setDraft({ ...draft, payload: { ...p, ...patch } });

        return (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Field label={t('onboarding.makeLabel')}>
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
              </Field>
              <ConfidenceMeta confidence={p.make.confidence} />
            </div>

            <div>
              <Field label={t('onboarding.modelLabel')}>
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
              <ConfidenceMeta confidence={p.model.confidence} />
            </div>

            <div>
              <Field label={t('onboarding.plateLabel')}>
                <input
                  type="text"
                  className={inputClass}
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
              <ConfidenceMeta confidence={p.plateNumber.confidence} />
            </div>

            <div>
              <Field label={t('onboarding.vinLabel')}>
                <input
                  type="text"
                  className={inputClass}
                  value={p.vin.value ?? ''}
                  onChange={(e) =>
                    updateReg({
                      vin: { ...p.vin, value: e.target.value || null },
                    })
                  }
                />
              </Field>
              <ConfidenceMeta confidence={p.vin.confidence} />
            </div>
          </div>
        );
      }

      case 'warranty_certificate': {
        const p = draft.payload as WarrantyExtraction;
        const updateWar = (patch: Partial<WarrantyExtraction>) =>
          setDraft({ ...draft, payload: { ...p, ...patch } });

        return (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
            <Field label={t('insurance.form.maxKm')}>
              <input
                type="number"
                className={inputClass}
                value={p.maxKm.value ?? ''}
                onChange={(e) =>
                  updateWar({
                    maxKm: {
                      ...p.maxKm,
                      value: e.target.value ? Number(e.target.value) : null,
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
            <Field label={t('maintenance.form.performedBy')}>
              <input
                type="text"
                className={inputClass}
                value={p.providerName.value ?? ''}
                onChange={(e) =>
                  updateInv({
                    providerName: {
                      ...p.providerName,
                      value: e.target.value || null,
                    },
                  })
                }
              />
            </Field>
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
        );
      }
    }
  };

  return (
    <Modal
      open={open}
      title={t('vault.review.title')}
      subtitle={t('vault.review.subtitle')}
      onClose={onStoreOnly}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="h-4 w-4 text-[#60A5FA] shrink-0" />
            <span className="truncate font-medium">{filename}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-lg bg-[#2563EB]/20 px-2 py-0.5 text-[#93C5FD] font-medium">
              {t(`vault.kinds.${draft.detectedKind}`)}
            </span>
            <span className="inline-flex items-center gap-1 text-slate-400">
              <Sparkles className="h-3 w-3" />
              {draft.engineUsed}
            </span>
          </div>
        </div>

        {needsOcr && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{t('onboarding.scanLowText')}</span>
          </div>
        )}

        {renderFields()}

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={onStoreOnly}
            className={secondaryBtnClass}
          >
            {t('vault.review.storeOnlyBtn')}
          </button>
          <button
            type="button"
            onClick={() => onConfirm(draft)}
            className={primaryBtnClass}
          >
            <CheckCircle2 className="h-4 w-4" />
            {t('vault.review.applyBtn')}
          </button>
        </div>
      </div>
    </Modal>
  );
};
