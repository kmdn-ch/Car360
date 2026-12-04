import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useGarage } from '../../app/GarageProvider';
import { getLenderPresetsForCountry } from '../../domain/presets/lenders';
import {
  buildAmortizationSchedule,
  evaluateFinancingExit,
} from '../../domain/engines';
import type { FinancingContract, FinancingType } from '../../domain/schemas';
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
import {
  createId,
  formatDateDisplay,
  formatMoney,
  formatNumber,
  todayIsoDate,
} from '../../shared/utils/format';

export const FinancingView: React.FC = () => {
  const { t } = useTranslation();
  const {
    state,
    activeVehicle,
    updateState,
    showToast,
  } = useGarage();

  const [modalOpen, setModalOpen] = useState(false);

  const [exitMonth, setExitMonth] = useState(36);
  const [projectedKm, setProjectedKm] = useState(60000);
  const [marketValInput, setMarketValInput] = useState('');

  const [finType, setFinType] = useState<FinancingType>('leasing');
  const [lenderName, setLenderName] = useState('');
  const [lenderPhone, setLenderPhone] = useState('');
  const [selectedLenderId, setSelectedLenderId] = useState('');
  const [contractNumber, setContractNumber] = useState('');
  const [startDate, setStartDate] = useState(todayIsoDate());
  const [durationMonths, setDurationMonths] = useState('48');
  const [netVehiclePrice, setNetVehiclePrice] = useState('');
  const [downPayment, setDownPayment] = useState('0');
  const [monthlyPayment, setMonthlyPayment] = useState('');
  const [nominalRatePct, setNominalRatePct] = useState('');
  const [residualValue, setResidualValue] = useState('');
  const [annualKmAllowance, setAnnualKmAllowance] = useState('20000');
  const [excessKmFee, setExcessKmFee] = useState('0.35');
  const [damageThreshold, setDamageThreshold] = useState('1000');

  const countryCode = state.settings.countryCode;
  const currency = state.settings.currency;
  const countryLenders = useMemo(
    () => getLenderPresetsForCountry(countryCode),
    [countryCode]
  );

  const contract = useMemo(
    () =>
      activeVehicle
        ? state.financingContracts.find((c) => c.vehicleId === activeVehicle.id)
        : undefined,
    [state.financingContracts, activeVehicle]
  );

  const amortization = useMemo(
    () => (contract ? buildAmortizationSchedule(contract) : null),
    [contract]
  );

  const exitEval = useMemo(() => {
    if (!contract || contract.type === 'cash') return null;
    const marketVal = marketValInput.trim()
      ? Number.parseFloat(marketValInput)
      : undefined;
    return evaluateFinancingExit({
      contract,
      exitMonth,
      projectedDrivenKmAtExit: projectedKm,
      estimatedMarketValue:
        marketVal !== undefined && Number.isFinite(marketVal)
          ? marketVal
          : undefined,
    });
  }, [contract, exitMonth, projectedKm, marketValInput]);

  if (!activeVehicle) return null;

  const handleSaveContract = async (e: React.FormEvent) => {
    e.preventDefault();
    const nowIso = new Date().toISOString();
    const newContract: FinancingContract = {
      id: contract?.id ?? createId('fin'),
      vehicleId: activeVehicle.id,
      type: finType,
      lenderName: lenderName.trim() || undefined,
      lenderPhone: lenderPhone.trim() || undefined,
      contractNumber: contractNumber.trim() || undefined,
      currency,
      startDate,
      durationMonths: durationMonths
        ? Number.parseInt(durationMonths, 10)
        : undefined,
      netVehiclePrice: netVehiclePrice
        ? Number.parseFloat(netVehiclePrice)
        : undefined,
      downPayment: downPayment ? Number.parseFloat(downPayment) : 0,
      securityDeposit: 0,
      monthlyPayment: monthlyPayment ? Number.parseFloat(monthlyPayment) : 0,
      nominalRatePct: nominalRatePct
        ? Number.parseFloat(nominalRatePct)
        : undefined,
      residualValue: residualValue ? Number.parseFloat(residualValue) : undefined,
      annualKmAllowance: annualKmAllowance
        ? Number.parseInt(annualKmAllowance, 10)
        : undefined,
      excessKmFee: excessKmFee ? Number.parseFloat(excessKmFee) : undefined,
      damageNotificationThreshold: damageThreshold
        ? Number.parseFloat(damageThreshold)
        : undefined,
      includedOptions: contract?.includedOptions ?? [],
      amortizationSchedule: contract?.amortizationSchedule ?? [],
      documentIds: contract?.documentIds ?? [],
      createdAt: contract?.createdAt ?? nowIso,
      updatedAt: nowIso,
    };

    await updateState((prev) => ({
      ...prev,
      financingContracts: [
        ...prev.financingContracts.filter((c) => c.vehicleId !== activeVehicle.id),
        newContract,
      ],
    }));
    setModalOpen(false);
    showToast(t(`financing.types.${finType}`));
  };

  return (
    <div className="space-y-5">
      <button
        type="button"
        onClick={() => setModalOpen(true)}
        className={`${primaryBtnClass} w-full text-xs`}
      >
        <Plus className="h-3.5 w-3.5" />
        {t('financing.addContract')}
      </button>

      {!contract ? (
        <p className="py-8 text-center text-xs text-slate-500 border-y border-white/[0.08]">
          {t('financing.emptyState')}
        </p>
      ) : (
        <>
          <section className={`${cardClass} space-y-3`}>
            <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
              <div className="flex items-start gap-2.5 min-w-0">
                <BrandBadge
                  kind="lender"
                  name={contract.lenderName}
                  countryCode={countryCode}
                />
                <div className="min-w-0">
                  <div className="text-[11px] uppercase tracking-wider text-[#60A5FA] font-semibold">
                    {t(`financing.types.${contract.type}`)}
                  </div>
                  {contract.lenderName && (
                    <h2 className="font-display text-sm font-semibold mt-0.5 truncate">
                      {contract.lenderName}
                    </h2>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  updateState((prev) => ({
                    ...prev,
                    financingContracts: prev.financingContracts.filter(
                      (c) => c.id !== contract.id
                    ),
                  }))
                }
                aria-label={t('common.delete')}
                className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-[11px] text-slate-500">
                  {t('financing.monthlyPayment')}
                </div>
                <div className="font-display text-sm font-semibold tabular-nums mt-0.5">
                  {formatMoney(
                    contract.monthlyPayment,
                    contract.currency,
                    countryCode
                  )}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">
                  {t('financing.duration')}
                </div>
                <div className="font-display text-sm font-semibold tabular-nums mt-0.5">
                  {contract.durationMonths
                    ? `${contract.durationMonths} ${t('common.months')}`
                    : '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">
                  {t('financing.residualValue')}
                </div>
                <div className="font-display text-sm font-semibold tabular-nums mt-0.5">
                  {formatMoney(
                    contract.residualValue,
                    contract.currency,
                    countryCode
                  )}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">
                  {t('financing.annualKm')}
                </div>
                <div className="font-display text-sm font-semibold tabular-nums mt-0.5">
                  {contract.annualKmAllowance
                    ? `${formatNumber(contract.annualKmAllowance, countryCode)} ${t('common.km')}`
                    : '—'}
                </div>
              </div>
            </div>
          </section>

          {exitEval && contract.durationMonths && (
            <section className={`${cardClass} space-y-3.5`}>
              <h2 className={sectionTitleClass}>
                {t('financing.simulatorTitle')}
              </h2>

              <Field
                label={`${t('financing.exitMonth')} · ${exitMonth}/${contract.durationMonths}`}
              >
                <input
                  type="range"
                  min={1}
                  max={contract.durationMonths}
                  value={Math.min(exitMonth, contract.durationMonths)}
                  onChange={(e) => setExitMonth(Number(e.target.value))}
                  className="w-full accent-[#2F6BFF]"
                />
              </Field>

              <div className="grid grid-cols-2 gap-2.5">
                <Field label={t('financing.projectedKm')}>
                  <input
                    type="number"
                    min={0}
                    value={projectedKm}
                    onChange={(e) => setProjectedKm(Number(e.target.value))}
                    className={inputClass}
                  />
                </Field>
                <Field
                  label={t('financing.marketValue', {
                    currency: contract.currency,
                  })}
                >
                  <input
                    type="number"
                    min={0}
                    value={marketValInput}
                    onChange={(e) => setMarketValInput(e.target.value)}
                    className={inputClass}
                  />
                </Field>
              </div>

              <div className="grid grid-cols-2 rounded-[4px] border border-white/[0.08] bg-[#080B12] text-xs">
                <div className="p-2.5 border-r border-white/[0.08]">
                  <div className="text-[10px] text-slate-500">
                    {t('financing.totalBuyout')}
                  </div>
                  <div className="mt-0.5 font-display font-semibold tabular-nums">
                    {formatMoney(
                      exitEval.totalBuyoutCost,
                      exitEval.currency,
                      countryCode
                    )}
                  </div>
                </div>
                <div className="p-2.5">
                  <div className="text-[10px] text-slate-500">
                    {t('financing.totalRestitution')}
                  </div>
                  <div className="mt-0.5 font-display font-semibold tabular-nums">
                    {formatMoney(
                      exitEval.totalRestitutionCost,
                      exitEval.currency,
                      countryCode
                    )}
                  </div>
                </div>
              </div>
            </section>
          )}

          {amortization && amortization.rows.length > 0 && (
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className={sectionTitleClass}>
                  {t('financing.scheduleTitle')}
                </h2>
                <span className="text-[10px] text-slate-500">
                  {amortization.usedExtractedTable
                    ? t('financing.sourceExtracted')
                    : t('financing.sourceCalculated')}
                </span>
              </div>

              <div className="overflow-x-auto max-h-64 rounded-[6px] border border-white/[0.08] bg-[#0C1018]">
                <table className="w-full text-left text-[11px]">
                  <thead className="sticky top-0 bg-[#0E131E] text-slate-400 border-b border-white/[0.08]">
                    <tr>
                      <th className="py-2 px-2.5">#</th>
                      <th className="py-2 px-2">{t('financing.colDate')}</th>
                      <th className="py-2 px-2 text-right">
                        {t('financing.colBalance')}
                      </th>
                      <th className="py-2 px-2.5 text-right">
                        {t('financing.colBuyout')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] tabular-nums">
                    {amortization.rows.map((row) => (
                      <tr key={row.monthIndex}>
                        <td className="py-1.5 px-2.5 font-mono text-slate-400">
                          {row.monthIndex}
                        </td>
                        <td className="py-1.5 px-2 text-slate-400">
                          {formatDateDisplay(row.dueDate, countryCode)}
                        </td>
                        <td className="py-1.5 px-2 text-right">
                          {formatMoney(
                            row.remainingBalance,
                            contract.currency,
                            countryCode
                          )}
                        </td>
                        <td className="py-1.5 px-2.5 text-right text-[#60A5FA] font-medium">
                          {formatMoney(
                            row.earlyBuyoutValue,
                            contract.currency,
                            countryCode
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}

      <Modal
        open={modalOpen}
        title={t('financing.addContract')}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSaveContract} className="space-y-3">
          {countryLenders.length > 0 && (
            <Field
              label={t('financing.lenderPresetLabel', {
                country: t(`country.names.${countryCode}`),
              })}
            >
              <select
                value={selectedLenderId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedLenderId(nextId);
                  const preset = countryLenders.find((p) => p.id === nextId);
                  if (preset) {
                    setLenderName(preset.name);
                    setLenderPhone(preset.phone);
                    setFinType(preset.defaultType);
                  }
                }}
                className={selectClass}
              >
                <option value="">{t('financing.lenderPresetPlaceholder')}</option>
                {countryLenders.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.name} ({preset.phone})
                  </option>
                ))}
              </select>
            </Field>
          )}
          <div className="grid grid-cols-2 gap-2.5">
            <Field label={t('insurance.form.role')}>
              <select
                value={finType}
                onChange={(e) => setFinType(e.target.value as FinancingType)}
                className={selectClass}
              >
                {(['leasing', 'loan', 'cash'] as FinancingType[]).map((ft) => (
                  <option key={ft} value={ft}>
                    {t(`financing.types.${ft}`)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('financing.lender')}>
              <div className="flex items-center gap-2">
                <BrandBadge
                  kind="lender"
                  name={lenderName}
                  countryCode={countryCode}
                  size="sm"
                />
                <input
                  type="text"
                  value={lenderName}
                  onChange={(e) => {
                    setLenderName(e.target.value);
                    setSelectedLenderId('');
                  }}
                  className={inputClass}
                />
              </div>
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
            <Field label={t('financing.contractNumber')}>
              <input
                type="text"
                value={contractNumber}
                onChange={(e) => setContractNumber(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label={`${t('financing.monthlyPayment')} (${currency})`}>
              <input
                type="number"
                step="0.01"
                value={monthlyPayment}
                onChange={(e) => setMonthlyPayment(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={`${t('financing.duration')} (${t('common.months')})`}>
              <input
                type="number"
                value={durationMonths}
                onChange={(e) => setDurationMonths(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label={`${t('financing.netPrice')} (${currency})`}>
              <input
                type="number"
                step="0.01"
                value={netVehiclePrice}
                onChange={(e) => setNetVehiclePrice(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={`${t('financing.downPayment')} (${currency})`}>
              <input
                type="number"
                step="0.01"
                value={downPayment}
                onChange={(e) => setDownPayment(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label={`${t('financing.residualValue')} (${currency})`}>
              <input
                type="number"
                step="0.01"
                value={residualValue}
                onChange={(e) => setResidualValue(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={`${t('financing.rate')} (%)`}>
              <input
                type="number"
                step="0.01"
                value={nominalRatePct}
                onChange={(e) => setNominalRatePct(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label={t('financing.annualKm')}>
              <input
                type="number"
                value={annualKmAllowance}
                onChange={(e) => setAnnualKmAllowance(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={`${t('financing.excessKmFee')} (${currency})`}>
              <input
                type="number"
                step="0.01"
                value={excessKmFee}
                onChange={(e) => setExcessKmFee(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
          <Field label={`${t('financing.damageThreshold')} (${currency})`}>
            <input
              type="number"
              value={damageThreshold}
              onChange={(e) => setDamageThreshold(e.target.value)}
              className={inputClass}
            />
          </Field>
          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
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
