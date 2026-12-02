import React, { useMemo, useRef, useState } from 'react';
import {
  CalendarPlus,
  Camera,
  ChevronRight,
  Plus,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useGarage } from '../../app/GarageProvider';
import {
  VEHICLE_PHOTO_ACCEPT,
  useVehiclePhotoActions,
  useVehiclePhotoUrl,
} from '../vehicles/vehiclePhoto';
import {
  computeMileageMetrics,
  computeTireSetWearStats,
  computeVehicleAlerts,
  ensureMountedTireBaseline,
} from '../../domain/engines';
import {
  Field,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
  sectionTitleClass,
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
  const { state, activeVehicle, updateState, showToast } = useGarage();
  const [mileageModalOpen, setMileageModalOpen] = useState(false);
  const [newKm, setNewKm] = useState('');
  const [kmNote, setKmNote] = useState('');
  const [photoError, setPhotoError] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const vehiclePhotoUrl = useVehiclePhotoUrl(activeVehicle?.photoDocId);
  const { uploadVehiclePhoto } = useVehiclePhotoActions();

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

  const mountedTireKm = useMemo(() => {
    if (!activeVehicle || !mountedTireSet) return null;
    const vehicleSets = state.tireSets.filter(
      (s) => s.vehicleId === activeVehicle.id
    );
    const vehicleChanges = state.tireChanges.filter(
      (c) => c.vehicleId === activeVehicle.id
    );
    const stats = computeTireSetWearStats({
      tireSets: vehicleSets,
      tireChanges: vehicleChanges,
      currentVehicleMileageKm: activeVehicle.currentMileageKm,
    });
    return stats[mountedTireSet.id]?.totalKm ?? 0;
  }, [activeVehicle, mountedTireSet, state.tireSets, state.tireChanges]);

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

  const handlePhotoSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError(null);
    const result = await uploadVehiclePhoto(activeVehicle, file);
    if (!result.ok) {
      setPhotoError(
        result.reason === 'too_large'
          ? t('vehicle.photoTooLarge')
          : t('vehicle.photoInvalidFormat')
      );
      return;
    }
    showToast(t('vehicle.photoUpdatedToast'));
  };

  const handleSaveMileage = async (e: React.FormEvent) => {
    e.preventDefault();
    const kmVal = Number.parseInt(newKm, 10);
    if (!Number.isFinite(kmVal) || kmVal < 0) return;
    const nowIso = new Date().toISOString();

    await updateState((prev) => ({
      ...prev,
      tireSets: ensureMountedTireBaseline({
        tireSets: prev.tireSets,
        tireChanges: prev.tireChanges,
        vehicleId: activeVehicle.id,
        previousVehicleMileageKm: activeVehicle.currentMileageKm,
      }),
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

  const paceRatio =
    mileageMetrics?.contractAnnualAllowanceKm &&
    mileageMetrics.contractAnnualAllowanceKm > 0
      ? Math.min(
          100,
          Math.round(
            (mileageMetrics.annualizedKmPerYear /
              mileageMetrics.contractAnnualAllowanceKm) *
              100
          )
        )
      : null;

  const vehicleDisplayName =
    activeVehicle.nickname || `${activeVehicle.make} ${activeVehicle.model}`;

  return (
    <div className="space-y-6">
      {/* Vehicle Photo */}
      <section className="space-y-1.5">
        <input
          ref={photoInputRef}
          type="file"
          accept={VEHICLE_PHOTO_ACCEPT}
          aria-label={t('vehicle.photoLabel')}
          onChange={handlePhotoSelected}
          className="hidden"
        />

        {vehiclePhotoUrl ? (
          <div className="relative overflow-hidden rounded-[6px] border border-white/[0.09] bg-[#0C1018]">
            <img
              src={vehiclePhotoUrl}
              alt={vehicleDisplayName}
              className="h-44 w-full object-cover"
            />
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              aria-label={t('vehicle.photoChangeBtn')}
              className="absolute right-2.5 bottom-2.5 inline-flex h-8 items-center gap-1.5 rounded-[4px] border border-white/[0.16] bg-[#080B12]/85 px-2.5 text-[11px] font-medium text-slate-100 backdrop-blur-sm active:bg-[#080B12] cursor-pointer"
            >
              <Camera className="h-3.5 w-3.5 text-[#60A5FA]" />
              {t('vehicle.photoChangeBtn')}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => photoInputRef.current?.click()}
            className="flex w-full items-center justify-between gap-3 rounded-[6px] border border-dashed border-white/[0.14] bg-[#0C1018] px-3.5 py-3 text-left active:bg-white/[0.04] cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] border border-white/[0.1] bg-[#121826]">
                <Camera className="h-4 w-4 text-[#60A5FA]" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-200 truncate">
                  {t('vehicle.photoAddBtn')}
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {t('vehicle.photoHint')}
                </div>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" />
          </button>
        )}

        {photoError && <p className="text-xs text-rose-400">{photoError}</p>}
      </section>

      {/* Instrument Cluster: Odometer */}
      <section className="space-y-3 pb-5 border-b border-white/[0.08]">
        <div className="flex items-end justify-between gap-3">
          <div>
            <div className={sectionTitleClass}>{t('dashboard.odometer')}</div>
            <div className="mt-1 font-display text-3xl font-semibold tracking-tight tabular-nums leading-none">
              {formatNumber(activeVehicle.currentMileageKm, countryCode)}{' '}
              <span className="text-sm font-normal text-slate-500">
                {t('common.km')}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={openMileageModal}
            className="inline-flex h-9 items-center gap-1.5 rounded-[4px] border border-white/[0.12] bg-[#0E131E] px-3 text-xs font-medium text-slate-200 active:bg-white/[0.08] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5 text-[#2F6BFF]" />
            {t('dashboard.updateMileage')}
          </button>
        </div>

        {paceRatio !== null && (
          <div className="space-y-1.5 pt-1">
            <div className="h-[3px] w-full bg-white/[0.08]">
              <div
                className={`h-full ${
                  paceRatio > 100 ? 'bg-rose-500' : 'bg-[#2F6BFF]'
                }`}
                style={{ width: `${paceRatio}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] text-slate-500 tabular-nums">
              <span>
                {formatNumber(
                  mileageMetrics?.annualizedKmPerYear ?? 0,
                  countryCode
                )}{' '}
                {t('common.km')}
                {t('common.perYear')}
              </span>
              <span>
                {t('dashboard.contractAllowance')}{' '}
                {formatNumber(
                  mileageMetrics?.contractAnnualAllowanceKm ?? 0,
                  countryCode
                )}{' '}
                {t('common.km')}
              </span>
            </div>
          </div>
        )}
      </section>

      {/* Sharp 2x2 Hairline Metric Grid */}
      <section className="grid grid-cols-2 rounded-[6px] border border-white/[0.09] bg-[#0C1018] overflow-hidden">
        <div className="p-3.5 border-r border-b border-white/[0.08]">
          <div className="text-[11px] text-slate-500">
            {t('dashboard.annualPace')}
          </div>
          <div className="mt-1 font-display text-base font-semibold tabular-nums">
            {formatNumber(mileageMetrics?.annualizedKmPerYear ?? 0, countryCode)}
            <span className="ml-1 text-[11px] font-normal text-slate-500">
              {t('common.km')}
            </span>
          </div>
        </div>

        <div className="p-3.5 border-b border-white/[0.08]">
          <div className="text-[11px] text-slate-500">
            {t('dashboard.monthlyFixed')}
          </div>
          <div className="mt-1 font-display text-base font-semibold tabular-nums">
            {formatMoney(monthlyFixedTotal, currency, countryCode)}
          </div>
        </div>

        <div className="p-3.5 border-r border-white/[0.08]">
          <div className="text-[11px] text-slate-500">
            {t('dashboard.mountedTires')}
          </div>
          <div className="mt-1 text-xs font-semibold truncate">
            {mountedTireSet ? mountedTireSet.name : '—'}
          </div>
          {mountedTireSet && mountedTireKm !== null && (
            <div className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
              {formatNumber(mountedTireKm, countryCode)} {t('common.km')}
            </div>
          )}
        </div>

        <div className="p-3.5">
          <div className="text-[11px] text-slate-500">
            {t('dashboard.activePolicies')}
          </div>
          <div className="mt-1 font-display text-base font-semibold tabular-nums">
            {vehiclePolicies.length}
          </div>
        </div>
      </section>

      {/* Hairline Alerts List */}
      <section className="space-y-2">
        <h2 className={sectionTitleClass}>{t('dashboard.alertsTitle')}</h2>

        {alerts.length === 0 ? (
          <p className="py-4 text-xs text-slate-500">
            {t('dashboard.noAlerts')}
          </p>
        ) : (
          <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
            {alerts.map((alert) => {
              const dotClass =
                alert.severity === 'urgent'
                  ? 'bg-rose-500'
                  : alert.severity === 'warning'
                    ? 'bg-amber-400'
                    : 'bg-[#2F6BFF]';
              return (
                <div
                  key={alert.id}
                  className="flex items-start justify-between gap-3 py-3"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${dotClass}`}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-100">
                        {t(alert.titleKey, alert.params)}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400">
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
                      aria-label={t('common.exportIcs')}
                      className="rounded-[4px] border border-white/[0.1] p-1.5 text-slate-300 hover:bg-white/[0.06] cursor-pointer shrink-0"
                    >
                      <CalendarPlus className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Mileage Bottom Sheet */}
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
          <div className="grid grid-cols-2 gap-2.5 pt-1">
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
