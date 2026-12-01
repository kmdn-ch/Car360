import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  Disc,
  FileUp,
  Gauge,
  ShieldAlert,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useGarage } from '../../app/GarageProvider';
import {
  computeMileageMetrics,
  computeVehicleAlerts,
} from '../../domain/engines';
import {
  Field,
  cardClass,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
} from '../../shared/components/FormPrimitives';
import { Modal } from '../../shared/components/Modal';
import { downloadIcsReminder } from '../../shared/utils/files';
import {
  createId,
  formatMoney,
  formatNumber,
  todayIsoDate,
} from '../../shared/utils/format';

export const DashboardView: React.FC = () => {
  const { t } = useTranslation();
  const { state, activeVehicle, setActiveTab, updateState, showToast } =
    useGarage();
  const [mileageModalOpen, setMileageModalOpen] = useState(false);
  const [newKm, setNewKm] = useState('');
  const [kmNote, setKmNote] = useState('');

  const today = todayIsoDate();
  const countryCode = state.settings.countryCode;
  const currency = state.settings.currency;

  const vehiclePolicies = useMemo(
    () =>
      activeVehicle
        ? state.insurancePolicies.filter((p) => p.vehicleId === activeVehicle.id)
        : [],
    [state.insurancePolicies, activeVehicle]
  );

  const activeFinancing = useMemo(
    () =>
      activeVehicle
        ? state.financingContracts.find((c) => c.vehicleId === activeVehicle.id)
        : undefined,
    [state.financingContracts, activeVehicle]
  );

  const mountedTireSet = useMemo(
    () =>
      activeVehicle
        ? state.tireSets.find(
            (s) => s.vehicleId === activeVehicle.id && s.isMounted
          )
        : undefined,
    [state.tireSets, activeVehicle]
  );

  const mileageMetrics = useMemo(() => {
    if (!activeVehicle) return null;
    return computeMileageMetrics({
      vehicle: activeVehicle,
      mileageHistory: state.mileageHistory,
      financingContract: activeFinancing,
      todayIso: today,
    });
  }, [activeVehicle, state.mileageHistory, activeFinancing, today]);

  const alerts = useMemo(() => {
    if (!activeVehicle) return [];
    return computeVehicleAlerts({
      vehicle: activeVehicle,
      mileageHistory: state.mileageHistory,
      policies: state.insurancePolicies,
      warranties: state.warranties,
      financingContracts: state.financingContracts,
      maintenanceSchedules: state.maintenanceSchedules,
      tireSets: state.tireSets,
      tireChanges: state.tireChanges,
      plannedTireChanges: state.plannedTireChanges,
      todayIso: today,
    });
  }, [activeVehicle, state, today]);

  if (!activeVehicle) return null;

  const monthlyInsurance = vehiclePolicies.reduce((sum, p) => {
    if (p.monthlyPremium) return sum + p.monthlyPremium;
    if (p.annualPremium) return sum + p.annualPremium / 12;
    return sum;
  }, 0);
  const monthlyFixedTotal =
    monthlyInsurance + (activeFinancing?.monthlyPayment ?? 0);

  const openMileageModal = () => {
    setNewKm(String(activeVehicle.currentMileageKm));
    setKmNote('');
    setMileageModalOpen(true);
  };

  const handleSaveMileage = async (e: React.FormEvent) => {
    e.preventDefault();
    const kmVal = Number.parseInt(newKm, 10);
    if (!Number.isFinite(kmVal) || kmVal < 0) return;
    const nowIso = new Date().toISOString();

    await updateState((prev) => ({
      ...prev,
      vehicles: prev.vehicles.map((v) =>
        v.id === activeVehicle.id
          ? {
              ...v,
              currentMileageKm: kmVal,
              lastMileageDate: today,
              updatedAt: nowIso,
            }
          : v
      ),
      mileageHistory: [
        ...prev.mileageHistory,
        {
          id: createId('km'),
          vehicleId: activeVehicle.id,
          date: today,
          odometerKm: kmVal,
          source: 'manual',
          note: kmNote.trim() || undefined,
        },
      ],
    }));

    setMileageModalOpen(false);
    showToast(`${formatNumber(kmVal, countryCode)} ${t('common.km')}`);
  };

  return (
    <div className="space-y-6">
      {/* Hero Vehicle Card */}
      <section className={`${cardClass} space-y-4`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl font-semibold tracking-tight">
              {activeVehicle.nickname ||
                `${activeVehicle.make} ${activeVehicle.model}`}
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span>
                {activeVehicle.make} {activeVehicle.model}
              </span>
              <span>·</span>
              <span>{t(`fuel.${activeVehicle.fuelType}`)}</span>
              {activeVehicle.plateNumber && (
                <>
                  <span>·</span>
                  <span className="rounded-md bg-white/10 px-2 py-0.5 font-mono text-slate-200">
                    {activeVehicle.plateNumber}
                  </span>
                </>
              )}
            </div>
            {activeVehicle.vin && (
              <div className="text-[11px] font-mono text-slate-500">
                VIN {activeVehicle.vin}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={openMileageModal}
            className={primaryBtnClass}
          >
            <Gauge className="h-4 w-4" />
            <span className="tabular-nums">
              {formatNumber(activeVehicle.currentMileageKm, countryCode)}{' '}
              {t('common.km')}
            </span>
          </button>
        </div>

        {/* Emergency & Upload shortcuts */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => setActiveTab('incident')}
            className="flex items-center gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-left text-xs font-medium text-rose-200 hover:bg-rose-500/15 transition-colors cursor-pointer"
          >
            <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400" />
            <span>{t('dashboard.quickIncidentCta')}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('documents')}
            className="flex items-center gap-2.5 rounded-xl border border-[#3B82F6]/30 bg-[#2563EB]/10 px-4 py-3 text-left text-xs font-medium text-blue-200 hover:bg-[#2563EB]/15 transition-colors cursor-pointer"
          >
            <FileUp className="h-4 w-4 shrink-0 text-[#60A5FA]" />
            <span>{t('dashboard.quickUploadCta')}</span>
          </button>
        </div>
      </section>

      {/* KPIs Grid */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className={cardClass}>
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <Gauge className="h-3.5 w-3.5 text-[#60A5FA]" />
            {t('dashboard.annualPace')}
          </div>
          <div className="mt-2 text-lg font-semibold tabular-nums">
            {formatNumber(mileageMetrics?.annualizedKmPerYear ?? 0, countryCode)}{' '}
            <span className="text-xs font-normal text-slate-400">
              {t('common.km')}
              {t('common.perYear')}
            </span>
          </div>
          {mileageMetrics?.contractAnnualAllowanceKm && (
            <div className="mt-1 text-[11px] text-slate-400">
              {t('dashboard.contractAllowance')} :{' '}
              {formatNumber(
                mileageMetrics.contractAnnualAllowanceKm,
                countryCode
              )}{' '}
              {t('common.km')}
            </div>
          )}
        </div>

        <div className={cardClass}>
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <Disc className="h-3.5 w-3.5 text-emerald-400" />
            {t('dashboard.mountedTires')}
          </div>
          <div className="mt-2 text-sm font-semibold truncate">
            {mountedTireSet ? mountedTireSet.name : t('dashboard.noTireSet')}
          </div>
          {mountedTireSet && (
            <div className="mt-1 text-[11px] text-slate-400">
              {t(`maintenance.seasons.${mountedTireSet.season}`)}
              {mountedTireSet.treadDepthMm !== undefined
                ? ` · ${mountedTireSet.treadDepthMm} mm`
                : ''}
            </div>
          )}
        </div>

        <div className={cardClass}>
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            {t('dashboard.activePolicies')}
          </div>
          <div className="mt-2 text-lg font-semibold tabular-nums">
            {vehiclePolicies.length}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            {formatMoney(monthlyInsurance, currency, countryCode)}{' '}
            {t('common.perMonth')}
          </div>
        </div>

        <div className={cardClass}>
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <Wallet className="h-3.5 w-3.5 text-amber-400" />
            {t('dashboard.monthlyFixed')}
          </div>
          <div className="mt-2 text-lg font-semibold tabular-nums">
            {formatMoney(monthlyFixedTotal, currency, countryCode)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            {t('common.perMonth')}
          </div>
        </div>
      </section>

      {/* Active Alerts */}
      <section className={`${cardClass} space-y-3`}>
        <h2 className="text-sm font-semibold tracking-tight">
          {t('dashboard.alertsTitle')}
        </h2>

        {alerts.length === 0 ? (
          <p className="text-xs text-slate-400">{t('dashboard.noAlerts')}</p>
        ) : (
          <div className="space-y-2.5">
            {alerts.map((alert) => {
              const borderClass =
                alert.severity === 'urgent'
                  ? 'border-rose-500/35 bg-rose-500/10'
                  : alert.severity === 'warning'
                    ? 'border-amber-500/35 bg-amber-500/10'
                    : 'border-blue-500/30 bg-blue-500/10';
              return (
                <div
                  key={alert.id}
                  className={`flex flex-wrap items-start justify-between gap-3 rounded-xl border p-3.5 ${borderClass}`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-300" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold">
                        {t(alert.titleKey, alert.params)}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-300">
                        {t(alert.subtitleKey, alert.params)}
                      </div>
                    </div>
                  </div>
                  {alert.icsEvent && (
                    <button
                      type="button"
                      onClick={() => {
                        if (alert.icsEvent) downloadIcsReminder(alert.icsEvent);
                      }}
                      className={`${secondaryBtnClass} px-3 py-1.5 text-xs`}
                    >
                      <CalendarPlus className="h-3.5 w-3.5" />
                      {t('common.exportIcs')}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Quick Mileage Modal */}
      <Modal
        open={mileageModalOpen}
        title={t('dashboard.mileageModalTitle')}
        onClose={() => setMileageModalOpen(false)}
      >
        <form onSubmit={handleSaveMileage} className="space-y-4">
          <Field label={t('onboarding.mileageLabel')}>
            <input
              type="number"
              required
              min={0}
              value={newKm}
              onChange={(e) => setNewKm(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label={t('dashboard.mileageNoteLabel')}>
            <input
              type="text"
              value={kmNote}
              onChange={(e) => setKmNote(e.target.value)}
              className={inputClass}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setMileageModalOpen(false)}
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
