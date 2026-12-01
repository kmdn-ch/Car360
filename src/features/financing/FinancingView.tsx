import React, { useMemo, useRef, useState } from 'react';
import { FileUp, Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useGarage } from '../../app/GarageProvider';
import {
  buildAmortizationSchedule,
  evaluateFinancingExit,
} from '../../domain/engines';
import type { FinancingContract, FinancingType } from '../../domain/schemas';
import {
  Field,
  cardClass,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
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
    ingestDocumentForActiveVehicle,
    showToast,
  } = useGarage();

  const pdfInputRef = useRef<HTMLInputElement>(null);
  const [modalOpen, setModalOpen] = useState(false);

  // Simulator controls
  const [exitMonth, setExitMonth] = useState(36);
  const [projectedKm, setProjectedKm] = useState(60000);
  const [marketValInput, setMarketValInput] = useState('');

  // Form state
  const [finType, setFinType] = useState<FinancingType>('leasing');
  const [lenderName, setLenderName] = useState('');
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

  const handleUploadPdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await ingestDocumentForActiveVehicle(file, 'financing_contract');
  };

  const handleSaveContract = async (e: React.FormEvent) => {
    e.preventDefault();
    const nowIso = new Date().toISOString();
    const newContract: FinancingContract = {
      id: contract?.id ?? createId('fin'),
      vehicleId: activeVehicle.id,
      type: finType,
      lenderName: lenderName.trim() || undefined,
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

  const handleDeleteContract = async () => {
    if (!contract) return;
    await updateState((prev) => ({
      ...prev,
      financingContracts: prev.financingContracts.filter(
        (c) => c.id !== contract.id
      ),
    }));
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">
            {t('financing.title')}
          </h1>
          <p className="text-xs text-slate-400">{t('financing.subtitle')}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            ref={pdfInputRef}
            type="file"
            accept=".pdf,.txt"
            onChange={handleUploadPdf}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => pdfInputRef.current?.click()}
            className={secondaryBtnClass}
          >
            <FileUp className="h-4 w-4 text-[#60A5FA]" />
            {t('financing.importContractPdf')}
          </button>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className={primaryBtnClass}
          >
            <Plus className="h-4 w-4" />
            {t('financing.addContract')}
          </button>
        </div>
      </header>

      {!contract ? (
        <div className={`${cardClass} text-center py-8 text-xs text-slate-400`}>
          {t('financing.emptyState')}
        </div>
      ) : (
        <>
          {/* Contract Summary */}
          <section className={`${cardClass} space-y-4`}>
            <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-lg bg-[#2563EB]/20 px-2 py-0.5 text-xs font-medium text-blue-300">
                    {t(`financing.types.${contract.type}`)}
                  </span>
                  {contract.lenderName && (
                    <h2 className="text-base font-semibold">
                      {contract.lenderName}
                    </h2>
                  )}
                </div>
                {contract.contractNumber && (
                  <p className="mt-1 text-xs font-mono text-slate-400">
                    {contract.contractNumber}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={handleDeleteContract}
                aria-label={t('common.delete')}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>

            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div>
                <dt className="text-slate-400">{t('financing.monthlyPayment')}</dt>
                <dd className="mt-1 text-sm font-semibold tabular-nums">
                  {formatMoney(
                    contract.monthlyPayment,
                    contract.currency,
                    countryCode
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">{t('financing.duration')}</dt>
                <dd className="mt-1 text-sm font-semibold tabular-nums">
                  {contract.durationMonths
                    ? `${contract.durationMonths} ${t('common.months')}`
                    : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">{t('financing.residualValue')}</dt>
                <dd className="mt-1 text-sm font-semibold tabular-nums">
                  {formatMoney(
                    contract.residualValue,
                    contract.currency,
                    countryCode
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">{t('financing.annualKm')}</dt>
                <dd className="mt-1 text-sm font-semibold tabular-nums">
                  {contract.annualKmAllowance
                    ? `${formatNumber(contract.annualKmAllowance, countryCode)} ${t('common.km')}`
                    : '—'}
                </dd>
              </div>
            </dl>

            {contract.includedOptions.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-2 border-t border-white/10">
                {contract.includedOptions.map((opt) => (
                  <span
                    key={opt}
                    className="rounded-lg bg-white/[0.06] px-2.5 py-1 text-xs text-slate-300"
                  >
                    {opt}
                  </span>
                ))}
              </div>
            )}
          </section>

          {/* Buyout vs Restitution Simulator */}
          {exitEval && contract.durationMonths && (
            <section className={`${cardClass} space-y-4`}>
              <h2 className="text-sm font-semibold">
                {t('financing.simulatorTitle')}
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Field
                  label={`${t('financing.exitMonth')} (${exitMonth} / ${contract.durationMonths})`}
                >
                  <input
                    type="range"
                    min={1}
                    max={contract.durationMonths}
                    value={Math.min(exitMonth, contract.durationMonths)}
                    onChange={(e) => setExitMonth(Number(e.target.value))}
                    className="w-full accent-[#2563EB]"
                  />
                </Field>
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

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
                  <div className="text-slate-400">
                    {t('financing.totalBuyout')}
                  </div>
                  <div className="mt-1 text-base font-semibold tabular-nums">
                    {formatMoney(
                      exitEval.totalBuyoutCost,
                      exitEval.currency,
                      countryCode
                    )}
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
                  <div className="text-slate-400">
                    {t('financing.totalRestitution')}
                  </div>
                  <div className="mt-1 text-base font-semibold tabular-nums">
                    {formatMoney(
                      exitEval.totalRestitutionCost,
                      exitEval.currency,
                      countryCode
                    )}
                  </div>
                </div>
                {exitEval.netBuyoutAfterResale !== null && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
                    <div className="text-emerald-300">
                      {exitEval.recommendedPath === 'buyout'
                        ? t('financing.recBuyout')
                        : t('financing.recRestitution')}
                    </div>
                    <div className="mt-1 text-base font-semibold tabular-nums">
                      {formatMoney(
                        exitEval.netBuyoutAfterResale,
                        exitEval.currency,
                        countryCode
                      )}
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Amortization Table */}
          {amortization && amortization.rows.length > 0 && (
            <section className={`${cardClass} space-y-3`}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">
                  {t('financing.scheduleTitle')}
                </h2>
                <span className="rounded-lg bg-white/10 px-2.5 py-0.5 text-[11px] text-slate-300">
                  {amortization.usedExtractedTable
                    ? t('financing.sourceExtracted')
                    : t('financing.sourceCalculated')}
                </span>
              </div>

              <div className="overflow-x-auto max-h-80">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-[#101624] text-slate-400 border-b border-white/10">
                    <tr>
                      <th className="py-2 pr-3">{t('financing.colMonth')}</th>
                      <th className="py-2 pr-3">{t('financing.colDate')}</th>
                      <th className="py-2 pr-3 text-right">
                        {t('financing.colPayment')}
                      </th>
                      <th className="py-2 pr-3 text-right">
                        {t('financing.colBalance')}
                      </th>
                      <th className="py-2 text-right">
                        {t('financing.colBuyout')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] tabular-nums">
                    {amortization.rows.map((row) => (
                      <tr key={row.monthIndex}>
                        <td className="py-2 pr-3 font-medium">
                          #{row.monthIndex}
                        </td>
                        <td className="py-2 pr-3 text-slate-400">
                          {formatDateDisplay(row.dueDate, countryCode)}
                        </td>
                        <td className="py-2 pr-3 text-right">
                          {formatMoney(
                            row.monthlyPayment,
                            contract.currency,
                            countryCode
                          )}
                        </td>
                        <td className="py-2 pr-3 text-right">
                          {formatMoney(
                            row.remainingBalance,
                            contract.currency,
                            countryCode
                          )}
                        </td>
                        <td className="py-2 text-right font-medium text-blue-300">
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

      {/* Add/Edit Contract Modal */}
      <Modal
        open={modalOpen}
        title={t('financing.addContract')}
        onClose={() => setModalOpen(false)}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSaveContract} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
              <input
                type="text"
                value={lenderName}
                onChange={(e) => setLenderName(e.target.value)}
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
            <Field label={t('insurance.form.startDate')}>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className={inputClass}
              />
            </Field>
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
            <Field label={t('financing.annualKm')}>
              <input
                type="number"
                value={annualKmAllowance}
                onChange={(e) => setAnnualKmAllowance(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={`${t('financing.excessKmFee')} (${currency}/km)`}>
              <input
                type="number"
                step="0.01"
                value={excessKmFee}
                onChange={(e) => setExcessKmFee(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={`${t('financing.damageThreshold')} (${currency})`}>
              <input
                type="number"
                step="1"
                value={damageThreshold}
                onChange={(e) => setDamageThreshold(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
          <div className="flex justify-end gap-2">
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
