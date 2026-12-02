import React, { useMemo, useState } from 'react';
import {
  CalendarPlus,
  Check,
  Disc,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useGarage } from '../../app/GarageProvider';
import {
  computeTireMileageAdjustment,
  computeTireSetWearStats,
  ensureMountedTireBaseline,
  getDefaultTireLifespanKm,
} from '../../domain/engines';
import type {
  AccessoryItem,
  AccessoryStatus,
  MaintenanceCategory,
  MaintenanceEntry,
  MaintenanceSchedule,
  TireChange,
  TireSeason,
  TireSet,
} from '../../domain/schemas';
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
  formatNumber,
  todayIsoDate,
} from '../../shared/utils/format';

type SubTab = 'log' | 'schedules' | 'tires' | 'accessories';

const CATEGORIES: MaintenanceCategory[] = [
  'oil',
  'service',
  'brakes',
  'tires',
  'inspection',
  'repair',
  'accessory',
  'wash_care',
  'other',
];

export const MaintenanceView: React.FC = () => {
  const { t } = useTranslation();
  const { state, activeVehicle, updateState, showToast } = useGarage();

  const [subTab, setSubTab] = useState<SubTab>('log');

  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [schedModalOpen, setSchedModalOpen] = useState(false);
  const [tireSetModalOpen, setTireSetModalOpen] = useState(false);
  const [swapModalOpen, setSwapModalOpen] = useState(false);
  const [accModalOpen, setAccModalOpen] = useState(false);

  const [eDate, setEDate] = useState(todayIsoDate());
  const [eKm, setEKm] = useState('');
  const [eCat, setECat] = useState<MaintenanceCategory>('oil');
  const [eTitle, setETitle] = useState('');
  const [eCost, setECost] = useState('');
  const [eBy, setEBy] = useState('');
  const [eDetails, setEDetails] = useState('');

  const [sTitle, setSTitle] = useState('');
  const [sCat, setSCat] = useState<MaintenanceCategory>('service');
  const [sDueDate, setSDueDate] = useState('');
  const [sDueKm, setSDueKm] = useState('');

  const [tName, setTName] = useState('');
  const [tSeason, setTSeason] = useState<TireSeason>('winter');
  const [tBrand, setTBrand] = useState('');
  const [tSize, setTSize] = useState('');
  const [tTread, setTTread] = useState('');
  const [tStorage, setTStorage] = useState('');
  const [tInitialKm, setTInitialKm] = useState('');
  const [tLifespanKm, setTLifespanKm] = useState('');

  const [editingTireSet, setEditingTireSet] = useState<TireSet | null>(null);
  const [editTireTotalKm, setEditTireTotalKm] = useState('');
  const [editTireTread, setEditTireTread] = useState('');
  const [editTireLifespan, setEditTireLifespan] = useState('');
  const [editTireStorage, setEditTireStorage] = useState('');

  const [swapToSetId, setSwapToSetId] = useState('');
  const [swapDate, setSwapDate] = useState(todayIsoDate());
  const [swapKm, setSwapKm] = useState('');
  const [swapDoneBy, setSwapDoneBy] = useState<'self' | 'garage'>('self');
  const [swapCost, setSwapCost] = useState('0');

  const [aName, setAName] = useState('');
  const [aStatus, setAStatus] = useState<AccessoryStatus>('installed');
  const [aCost, setACost] = useState('');

  const countryCode = state.settings.countryCode;
  const currency = state.settings.currency;

  const entries = useMemo(
    () =>
      activeVehicle
        ? [...state.maintenanceEntries]
            .filter((m) => m.vehicleId === activeVehicle.id)
            .sort((a, b) => b.date.localeCompare(a.date))
        : [],
    [state.maintenanceEntries, activeVehicle]
  );

  const schedules = useMemo(
    () =>
      activeVehicle
        ? state.maintenanceSchedules.filter(
            (s) => s.vehicleId === activeVehicle.id
          )
        : [],
    [state.maintenanceSchedules, activeVehicle]
  );

  const tireSets = useMemo(
    () =>
      activeVehicle
        ? state.tireSets.filter((s) => s.vehicleId === activeVehicle.id)
        : [],
    [state.tireSets, activeVehicle]
  );

  const tireChanges = useMemo(
    () =>
      activeVehicle
        ? [...state.tireChanges]
            .filter((c) => c.vehicleId === activeVehicle.id)
            .sort((a, b) => b.dateTime.localeCompare(a.dateTime))
        : [],
    [state.tireChanges, activeVehicle]
  );

  const tireStatsMap = useMemo(
    () =>
      activeVehicle
        ? computeTireSetWearStats({
            tireSets,
            tireChanges,
            currentVehicleMileageKm: activeVehicle.currentMileageKm,
          })
        : {},
    [tireSets, tireChanges, activeVehicle]
  );

  const accessories = useMemo(
    () =>
      activeVehicle
        ? state.accessories.filter((a) => a.vehicleId === activeVehicle.id)
        : [],
    [state.accessories, activeVehicle]
  );

  if (!activeVehicle) return null;

  const totalSpent = entries.reduce((sum, e) => sum + e.cost, 0);

  const handleAddEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eTitle.trim()) return;
    const nowIso = new Date().toISOString();
    const kmNum = eKm
      ? Number.parseInt(eKm, 10)
      : activeVehicle.currentMileageKm;
    const costNum = eCost ? Number.parseFloat(eCost) : 0;

    const entry: MaintenanceEntry = {
      id: createId('mnt'),
      vehicleId: activeVehicle.id,
      date: eDate,
      odometerKm: Math.max(0, kmNum || 0),
      category: eCat,
      title: eTitle.trim(),
      details: eDetails.trim() || undefined,
      cost: Math.max(0, costNum || 0),
      currency,
      performedBy: eBy.trim() || undefined,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await updateState((prev) => ({
      ...prev,
      tireSets:
        entry.odometerKm > activeVehicle.currentMileageKm
          ? ensureMountedTireBaseline({
              tireSets: prev.tireSets,
              tireChanges: prev.tireChanges,
              vehicleId: activeVehicle.id,
              previousVehicleMileageKm: activeVehicle.currentMileageKm,
            })
          : prev.tireSets,
      vehicles: prev.vehicles.map((v) =>
        v.id === activeVehicle.id && entry.odometerKm > v.currentMileageKm
          ? {
              ...v,
              currentMileageKm: entry.odometerKm,
              lastMileageDate: entry.date,
              updatedAt: nowIso,
            }
          : v
      ),
      maintenanceEntries: [entry, ...prev.maintenanceEntries],
    }));

    setETitle('');
    setECost('');
    setEBy('');
    setEDetails('');
    setEntryModalOpen(false);
    showToast(entry.title);
  };

  const handleAddSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sTitle.trim()) return;
    const item: MaintenanceSchedule = {
      id: createId('sch'),
      vehicleId: activeVehicle.id,
      title: sTitle.trim(),
      category: sCat,
      dueDate: sDueDate || undefined,
      dueKm: sDueKm ? Number.parseInt(sDueKm, 10) : undefined,
    };
    await updateState((prev) => ({
      ...prev,
      maintenanceSchedules: [...prev.maintenanceSchedules, item],
    }));
    setSTitle('');
    setSDueDate('');
    setSDueKm('');
    setSchedModalOpen(false);
  };

  const handleAddTireSet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tName.trim()) return;
    const isFirst = tireSets.length === 0;
    const initKm = tInitialKm
      ? Math.max(0, Number.parseInt(tInitialKm, 10) || 0)
      : undefined;
    const lifeKm = tLifespanKm
      ? Math.max(5000, Number.parseInt(tLifespanKm, 10) || 0)
      : undefined;
    const setItem: TireSet = {
      id: createId('tire'),
      vehicleId: activeVehicle.id,
      name: tName.trim(),
      season: tSeason,
      tireBrand: tBrand.trim() || undefined,
      sizeFront: tSize.trim() || undefined,
      treadDepthMm: tTread ? Number.parseFloat(tTread) : undefined,
      storageLocation: tStorage.trim() || undefined,
      isMounted: isFirst,
      initialMileageKm: initKm,
      mountedAtOdometerKm: isFirst ? activeVehicle.currentMileageKm : undefined,
      expectedLifespanKm: lifeKm,
    };
    await updateState((prev) => ({
      ...prev,
      tireSets: [...prev.tireSets, setItem],
    }));
    setTName('');
    setTBrand('');
    setTSize('');
    setTTread('');
    setTStorage('');
    setTInitialKm('');
    setTLifespanKm('');
    setTireSetModalOpen(false);
  };

  const openEditTireSet = (set: TireSet) => {
    const stats = tireStatsMap[set.id];
    setEditingTireSet(set);
    setEditTireTotalKm(String(stats?.totalKm ?? set.initialMileageKm ?? 0));
    setEditTireTread(
      set.treadDepthMm !== undefined ? String(set.treadDepthMm) : ''
    );
    setEditTireLifespan(
      String(set.expectedLifespanKm ?? getDefaultTireLifespanKm(set.season))
    );
    setEditTireStorage(set.storageLocation ?? '');
  };

  const handleSaveTireSetCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTireSet) return;
    const stats = tireStatsMap[editingTireSet.id];
    const targetKm = Math.max(0, Number.parseInt(editTireTotalKm || '0', 10) || 0);
    const nextAdjustment = computeTireMileageAdjustment({
      initialKm: stats?.initialKm ?? editingTireSet.initialMileageKm ?? 0,
      trackedKm: stats?.trackedKm ?? 0,
      targetTotalKm: targetKm,
    });
    const nextLifespan = editTireLifespan
      ? Math.max(5000, Number.parseInt(editTireLifespan, 10) || 0)
      : undefined;
    const nextTread = editTireTread
      ? Number.parseFloat(editTireTread)
      : undefined;

    await updateState((prev) => ({
      ...prev,
      tireSets: prev.tireSets.map((s) =>
        s.id === editingTireSet.id
          ? {
              ...s,
              mileageAdjustmentKm: nextAdjustment,
              treadDepthMm:
                nextTread !== undefined && Number.isFinite(nextTread)
                  ? nextTread
                  : undefined,
              expectedLifespanKm: nextLifespan,
              storageLocation: editTireStorage.trim() || undefined,
            }
          : s
      ),
    }));
    setEditingTireSet(null);
    showToast(t('maintenance.tireUpdatedToast'));
  };

  const handleLogTireSwap = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!swapToSetId) return;
    const currentMounted = tireSets.find((s) => s.isMounted);
    const kmNum = swapKm
      ? Number.parseInt(swapKm, 10)
      : activeVehicle.currentMileageKm;
    const cleanDate = swapDate || todayIsoDate();
    const nowIso = new Date().toISOString();

    const change: TireChange = {
      id: createId('tc'),
      vehicleId: activeVehicle.id,
      dateTime: `${cleanDate}T10:00`,
      odometerKm: Math.max(0, kmNum || 0),
      fromSetId:
        currentMounted && currentMounted.id !== swapToSetId
          ? currentMounted.id
          : null,
      toSetId: swapToSetId,
      doneBy: swapDoneBy,
      cost: swapCost ? Number.parseFloat(swapCost) : 0,
      currency,
      checklist: {
        torqueVerified: true,
        pressureChecked: true,
        tpmsReset: true,
        treadInspected: true,
        storageLogged: true,
      },
      retorqueDone: false,
    };

    await updateState((prev) => {
      const nextChanges = [change, ...prev.tireChanges];
      const latestForVehicle = [...nextChanges]
        .filter((c) => c.vehicleId === activeVehicle.id)
        .sort((a, b) => {
          const cmp = b.dateTime.localeCompare(a.dateTime);
          return cmp !== 0 ? cmp : b.odometerKm - a.odometerKm;
        })[0];
      const mountedId = latestForVehicle?.toSetId ?? swapToSetId;

      return {
        ...prev,
        vehicles: prev.vehicles.map((v) =>
          v.id === activeVehicle.id && change.odometerKm > v.currentMileageKm
            ? {
                ...v,
                currentMileageKm: change.odometerKm,
                lastMileageDate: cleanDate,
                updatedAt: nowIso,
              }
            : v
        ),
        tireSets: prev.tireSets.map((s) =>
          s.vehicleId === activeVehicle.id
            ? { ...s, isMounted: s.id === mountedId }
            : s
        ),
        tireChanges: nextChanges,
      };
    });
    setSwapModalOpen(false);
  };

  const handleAddAccessory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aName.trim()) return;
    const nowIso = new Date().toISOString();
    const acc: AccessoryItem = {
      id: createId('acc'),
      vehicleId: activeVehicle.id,
      name: aName.trim(),
      status: aStatus,
      installedAt: aStatus === 'installed' ? todayIsoDate() : undefined,
      cost: aCost ? Number.parseFloat(aCost) : undefined,
      currency,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await updateState((prev) => ({
      ...prev,
      accessories: [acc, ...prev.accessories],
    }));
    setAName('');
    setACost('');
    setAccModalOpen(false);
  };

  return (
    <div className="space-y-5">
      {/* Crisp 4-way Segmented Bar */}
      <div className="grid grid-cols-4 rounded-[6px] border border-white/[0.1] bg-[#0C1018] p-0.5">
        {(['log', 'tires', 'schedules', 'accessories'] as SubTab[]).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setSubTab(st)}
            className={`h-8 rounded-[4px] text-[11px] font-medium transition-colors cursor-pointer ${
              subTab === st
                ? 'bg-white text-[#05070B]'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {t(`maintenance.tabs.${st}`)}
          </button>
        ))}
      </div>

      {/* Log */}
      {subTab === 'log' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] text-slate-500">
                {t('maintenance.totalSpent')}
              </div>
              <div className="font-display text-lg font-semibold tabular-nums">
                {formatMoney(totalSpent, currency, countryCode)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setEKm(String(activeVehicle.currentMileageKm));
                setEntryModalOpen(true);
              }}
              className={`${primaryBtnClass} text-xs`}
            >
              <Plus className="h-3.5 w-3.5" />
              {t('maintenance.addEntry')}
            </button>
          </div>

          {entries.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500 border-y border-white/[0.08]">
              {t('maintenance.emptyLog')}
            </p>
          ) : (
            <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
              {entries.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-start justify-between gap-3 py-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-slate-100 truncate">
                      {entry.title}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      {formatDateDisplay(entry.date, countryCode)} ·{' '}
                      {formatNumber(entry.odometerKm, countryCode)}{' '}
                      {t('common.km')} ·{' '}
                      {t(`maintenance.categories.${entry.category}`)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-display font-semibold tabular-nums">
                      {formatMoney(entry.cost, entry.currency, countryCode)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateState((prev) => ({
                          ...prev,
                          maintenanceEntries: prev.maintenanceEntries.filter(
                            (m) => m.id !== entry.id
                          ),
                        }))
                      }
                      aria-label={t('common.delete')}
                      className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tires */}
      {subTab === 'tires' && (
        <div className="space-y-4">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTireSetModalOpen(true)}
              className={`${primaryBtnClass} flex-1 text-xs`}
            >
              <Plus className="h-3.5 w-3.5" />
              {t('maintenance.addTireSet')}
            </button>
            {tireSets.length >= 1 && (
              <button
                type="button"
                onClick={() => {
                  const other = tireSets.find((s) => !s.isMounted);
                  setSwapToSetId(other?.id ?? tireSets[0]?.id ?? '');
                  setSwapDate(todayIsoDate());
                  setSwapKm(String(activeVehicle.currentMileageKm));
                  setSwapModalOpen(true);
                }}
                className={`${secondaryBtnClass} text-xs`}
              >
                <Disc className="h-3.5 w-3.5 text-emerald-400" />
                {t('maintenance.logTireChange')}
              </button>
            )}
          </div>

          {tireSets.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500 border-y border-white/[0.08]">
              {t('maintenance.emptyTires')}
            </p>
          ) : (
            <div className="space-y-2.5">
              {tireSets.map((set) => {
                const stats = tireStatsMap[set.id];
                const wearPct = stats?.wearPercent ?? 0;
                const wearBarColor =
                  wearPct >= 90
                    ? 'bg-rose-500'
                    : wearPct >= 70
                      ? 'bg-amber-400'
                      : 'bg-[#2F6BFF]';
                const recentStints = (stats?.stints ?? []).slice(-2).reverse();

                return (
                  <div
                    key={set.id}
                    className={`${cardClass} space-y-2.5 ${
                      set.isMounted ? 'border-l-[3px] border-l-emerald-500' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-display text-sm font-semibold truncate">
                            {set.name}
                          </span>
                          {set.isMounted && (
                            <span className="rounded-[4px] bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300 shrink-0">
                              {t('maintenance.mountedBadge')}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-400">
                          {t(`maintenance.seasons.${set.season}`)}
                          {set.tireBrand ? ` · ${set.tireBrand}` : ''}
                          {set.sizeFront ? ` · ${set.sizeFront}` : ''}
                          {set.treadDepthMm !== undefined
                            ? ` · ${set.treadDepthMm} mm`
                            : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => openEditTireSet(set)}
                        aria-label={`${t('maintenance.tireCorrectBtn')} ${set.name}`}
                        className="inline-flex h-7 items-center gap-1 rounded-[4px] border border-white/[0.12] px-2 text-[11px] text-slate-300 hover:bg-white/[0.06] hover:text-white cursor-pointer shrink-0"
                      >
                        <Pencil className="h-3 w-3" />
                        {t('maintenance.tireCorrectBtn')}
                      </button>
                    </div>

                    {/* Tire Mileage & Wear Stats */}
                    {stats && (
                      <div className="space-y-1.5 border-t border-white/[0.08] pt-2.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] text-slate-500">
                              {t('maintenance.tireDrivenLabel')}
                            </span>
                            {stats.isManuallyAdjusted && (
                              <span className="rounded-[3px] border border-white/[0.12] px-1.5 py-0.2 text-[9px] text-slate-400">
                                {t('maintenance.tireAdjustedBadge')}
                              </span>
                            )}
                          </div>
                          <span className="font-display text-sm font-semibold tabular-nums text-white">
                            {formatNumber(stats.totalKm, countryCode)}{' '}
                            <span className="text-[11px] font-normal text-slate-500">
                              {t('common.km')}
                            </span>
                          </span>
                        </div>

                        <div className="h-[3px] w-full bg-white/[0.08]">
                          <div
                            className={`h-full ${wearBarColor}`}
                            style={{ width: `${wearPct}%` }}
                          />
                        </div>

                        <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                          <span>
                            {t('maintenance.tireWearLabel')} : {wearPct} %
                          </span>
                          <span>
                            {t('maintenance.tireRemainingKm', {
                              km: formatNumber(stats.remainingKm, countryCode),
                            })}
                          </span>
                        </div>

                        {recentStints.length > 0 && (
                          <div className="space-y-0.5 pt-1 text-[11px] text-slate-400 tabular-nums">
                            {recentStints.map((stint, idx) => (
                              <div key={`${set.id}-stint-${idx}`}>
                                {stint.isCurrent && stint.startDate
                                  ? t('maintenance.tireCurrentStint', {
                                      date: formatDateDisplay(
                                        stint.startDate,
                                        countryCode
                                      ),
                                      km: formatNumber(
                                        stint.distanceKm,
                                        countryCode
                                      ),
                                    })
                                  : stint.startDate && stint.endDate
                                    ? t('maintenance.tireClosedStint', {
                                        from: formatDateDisplay(
                                          stint.startDate,
                                          countryCode
                                        ),
                                        to: formatDateDisplay(
                                          stint.endDate,
                                          countryCode
                                        ),
                                        km: formatNumber(
                                          stint.distanceKm,
                                          countryCode
                                        ),
                                      })
                                    : null}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {tireChanges.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                {t('maintenance.tireHistoryTitle')}
              </div>
              <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
                {tireChanges.map((tc) => {
                  const targetSet = tireSets.find((s) => s.id === tc.toSetId);
                  return (
                    <div
                      key={tc.id}
                      className="flex items-center justify-between gap-2 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="text-slate-200 font-medium truncate">
                          {targetSet?.name ?? '—'}
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          {formatDateDisplay(
                            tc.dateTime.slice(0, 10),
                            countryCode
                          )}{' '}
                          · {formatNumber(tc.odometerKm, countryCode)}{' '}
                          {t('common.km')}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {!tc.retorqueDone && (
                          <button
                            type="button"
                            onClick={() =>
                              updateState((prev) => ({
                                ...prev,
                                tireChanges: prev.tireChanges.map((item) =>
                                  item.id === tc.id
                                    ? { ...item, retorqueDone: true }
                                    : item
                                ),
                              }))
                            }
                            className="rounded-[4px] bg-amber-500/15 px-2 py-1 text-[11px] font-medium text-amber-300 cursor-pointer"
                          >
                            {t('maintenance.markRetorqueDone')}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            updateState((prev) => ({
                              ...prev,
                              tireChanges: prev.tireChanges.filter(
                                (item) => item.id !== tc.id
                              ),
                            }))
                          }
                          aria-label={t('common.delete')}
                          className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Schedules */}
      {subTab === 'schedules' && (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setSchedModalOpen(true)}
            className={`${primaryBtnClass} w-full text-xs`}
          >
            <Plus className="h-3.5 w-3.5" />
            {t('maintenance.addSchedule')}
          </button>

          {schedules.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500 border-y border-white/[0.08]">
              {t('maintenance.emptySchedules')}
            </p>
          ) : (
            <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
              {schedules.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-2 py-3 text-xs"
                >
                  <div className={s.completedAt ? 'line-through text-slate-500' : ''}>
                    <div className="font-medium">{s.title}</div>
                    <div className="text-[11px] text-slate-500">
                      {s.dueDate
                        ? formatDateDisplay(s.dueDate, countryCode)
                        : ''}
                      {s.dueKm
                        ? ` · ${formatNumber(s.dueKm, countryCode)} ${t('common.km')}`
                        : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {s.dueDate && !s.completedAt && (
                      <button
                        type="button"
                        onClick={() =>
                          downloadIcsReminder({
                            id: `car360-sched-${s.id}`,
                            title: `${activeVehicle.make} ${activeVehicle.model} — ${s.title}`,
                            description: s.title,
                            startLocal: `${s.dueDate}T09:00`,
                            filename: `car360-echeance-${s.id}.ics`,
                          })
                        }
                        aria-label={t('common.exportIcs')}
                        className="rounded-[4px] border border-white/[0.1] p-1.5 text-slate-300 cursor-pointer"
                      >
                        <CalendarPlus className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {!s.completedAt && (
                      <button
                        type="button"
                        onClick={() =>
                          updateState((prev) => ({
                            ...prev,
                            maintenanceSchedules: prev.maintenanceSchedules.map(
                              (item) =>
                                item.id === s.id
                                  ? { ...item, completedAt: todayIsoDate() }
                                  : item
                            ),
                          }))
                        }
                        aria-label={t('maintenance.markDone')}
                        className="rounded-[4px] border border-white/[0.1] p-1.5 text-emerald-400 cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Accessories */}
      {subTab === 'accessories' && (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setAccModalOpen(true)}
            className={`${primaryBtnClass} w-full text-xs`}
          >
            <Plus className="h-3.5 w-3.5" />
            {t('maintenance.addAccessory')}
          </button>

          {accessories.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500 border-y border-white/[0.08]">
              {t('maintenance.emptyAccessories')}
            </p>
          ) : (
            <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
              {accessories.map((acc) => (
                <div
                  key={acc.id}
                  className="flex items-center justify-between gap-2 py-3 text-xs"
                >
                  <div>
                    <div className="font-medium">{acc.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {t(`maintenance.accessoryStatus.${acc.status}`)}
                      {acc.cost !== undefined
                        ? ` · ${formatMoney(acc.cost, acc.currency ?? currency, countryCode)}`
                        : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateState((prev) => ({
                        ...prev,
                        accessories: prev.accessories.filter(
                          (a) => a.id !== acc.id
                        ),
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
        </div>
      )}

      {/* Bottom Sheets */}
      <Modal
        open={entryModalOpen}
        title={t('maintenance.addEntry')}
        onClose={() => setEntryModalOpen(false)}
      >
        <form onSubmit={handleAddEntry} className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <Field label={t('maintenance.form.date')}>
              <input
                type="date"
                required
                value={eDate}
                onChange={(e) => setEDate(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={t('maintenance.form.odometerKm')}>
              <input
                type="number"
                min={0}
                value={eKm}
                onChange={(e) => setEKm(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
          <Field label={t('maintenance.form.category')}>
            <select
              value={eCat}
              onChange={(e) => setECat(e.target.value as MaintenanceCategory)}
              className={selectClass}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t(`maintenance.categories.${c}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={`${t('maintenance.form.title')} *`}>
            <input
              type="text"
              required
              value={eTitle}
              onChange={(e) => setETitle(e.target.value)}
              className={inputClass}
            />
          </Field>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label={`${t('maintenance.form.cost')} (${currency})`}>
              <input
                type="number"
                step="0.01"
                min={0}
                value={eCost}
                onChange={(e) => setECost(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={t('maintenance.form.performedBy')}>
              <input
                type="text"
                value={eBy}
                onChange={(e) => setEBy(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
          <Field label={t('maintenance.form.details')}>
            <textarea
              rows={2}
              value={eDetails}
              onChange={(e) => setEDetails(e.target.value)}
              className={inputClass}
            />
          </Field>
          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setEntryModalOpen(false)}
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

      <Modal
        open={schedModalOpen}
        title={t('maintenance.addSchedule')}
        onClose={() => setSchedModalOpen(false)}
      >
        <form onSubmit={handleAddSchedule} className="space-y-3">
          <Field label={`${t('maintenance.form.title')} *`}>
            <input
              type="text"
              required
              value={sTitle}
              onChange={(e) => setSTitle(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label={t('maintenance.form.category')}>
            <select
              value={sCat}
              onChange={(e) => setSCat(e.target.value as MaintenanceCategory)}
              className={selectClass}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t(`maintenance.categories.${c}`)}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label={t('maintenance.form.dueDate')}>
              <input
                type="date"
                value={sDueDate}
                onChange={(e) => setSDueDate(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={t('maintenance.form.dueKm')}>
              <input
                type="number"
                min={0}
                value={sDueKm}
                onChange={(e) => setSDueKm(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setSchedModalOpen(false)}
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

      <Modal
        open={tireSetModalOpen}
        title={t('maintenance.addTireSet')}
        onClose={() => setTireSetModalOpen(false)}
      >
        <form onSubmit={handleAddTireSet} className="space-y-3">
          <Field label={`${t('maintenance.form.setName')} *`}>
            <input
              type="text"
              required
              value={tName}
              onChange={(e) => setTName(e.target.value)}
              className={inputClass}
            />
          </Field>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label={t('maintenance.form.season')}>
              <select
                value={tSeason}
                onChange={(e) => setTSeason(e.target.value as TireSeason)}
                className={selectClass}
              >
                {(['summer', 'winter', 'allseason'] as TireSeason[]).map((s) => (
                  <option key={s} value={s}>
                    {t(`maintenance.seasons.${s}`)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('maintenance.form.treadDepth')}>
              <input
                type="number"
                step="0.1"
                value={tTread}
                onChange={(e) => setTTread(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label={t('maintenance.form.tireBrand')}>
              <input
                type="text"
                value={tBrand}
                onChange={(e) => setTBrand(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={t('maintenance.form.sizeFront')}>
              <input
                type="text"
                value={tSize}
                onChange={(e) => setTSize(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label={t('maintenance.form.initialTireKm')}>
              <input
                type="number"
                min={0}
                value={tInitialKm}
                onChange={(e) => setTInitialKm(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={t('maintenance.form.expectedLifespanKm')}>
              <input
                type="number"
                min={5000}
                placeholder={String(getDefaultTireLifespanKm(tSeason))}
                value={tLifespanKm}
                onChange={(e) => setTLifespanKm(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
          <Field label={t('maintenance.form.storageLocation')}>
            <input
              type="text"
              value={tStorage}
              onChange={(e) => setTStorage(e.target.value)}
              className={inputClass}
            />
          </Field>
          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setTireSetModalOpen(false)}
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

      <Modal
        open={Boolean(editingTireSet)}
        title={t('maintenance.tireEditTitle')}
        subtitle={editingTireSet?.name}
        onClose={() => setEditingTireSet(null)}
      >
        <form onSubmit={handleSaveTireSetCorrection} className="space-y-3">
          <Field label={t('maintenance.form.correctedTotalKm')}>
            <input
              type="number"
              required
              min={0}
              value={editTireTotalKm}
              onChange={(e) => setEditTireTotalKm(e.target.value)}
              className={inputClass}
            />
          </Field>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label={t('maintenance.form.treadDepth')}>
              <input
                type="number"
                step="0.1"
                min={0}
                max={20}
                value={editTireTread}
                onChange={(e) => setEditTireTread(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={t('maintenance.form.expectedLifespanKm')}>
              <input
                type="number"
                min={5000}
                value={editTireLifespan}
                onChange={(e) => setEditTireLifespan(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
          <Field label={t('maintenance.form.storageLocation')}>
            <input
              type="text"
              value={editTireStorage}
              onChange={(e) => setEditTireStorage(e.target.value)}
              className={inputClass}
            />
          </Field>
          {editingTireSet &&
            (tireStatsMap[editingTireSet.id]?.isManuallyAdjusted ?? false) && (
              <button
                type="button"
                onClick={() => {
                  const s = tireStatsMap[editingTireSet.id];
                  if (s) {
                    setEditTireTotalKm(String(s.initialKm + s.trackedKm));
                  }
                }}
                className="text-[11px] font-medium text-[#60A5FA] hover:underline cursor-pointer"
              >
                {t('maintenance.tireResetAdjustment')}
              </button>
            )}
          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setEditingTireSet(null)}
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

      <Modal
        open={swapModalOpen}
        title={t('maintenance.logTireChange')}
        onClose={() => setSwapModalOpen(false)}
      >
        <form onSubmit={handleLogTireSwap} className="space-y-3">
          <Field label={t('maintenance.form.setName')}>
            <select
              value={swapToSetId}
              onChange={(e) => setSwapToSetId(e.target.value)}
              className={selectClass}
            >
              {tireSets.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({t(`maintenance.seasons.${s.season}`)})
                </option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label={t('maintenance.form.date')}>
              <input
                type="date"
                required
                value={swapDate}
                onChange={(e) => setSwapDate(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={t('maintenance.form.odometerKm')}>
              <input
                type="number"
                required
                min={0}
                value={swapKm}
                onChange={(e) => setSwapKm(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label={`${t('maintenance.form.cost')} (${currency})`}>
              <input
                type="number"
                step="0.01"
                min={0}
                value={swapCost}
                onChange={(e) => setSwapCost(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={t('maintenance.form.performedBy')}>
              <select
                value={swapDoneBy}
                onChange={(e) =>
                  setSwapDoneBy(e.target.value as 'self' | 'garage')
                }
                className={selectClass}
              >
                <option value="self">{t('maintenance.form.doneBySelf')}</option>
                <option value="garage">{t('maintenance.form.doneByGarage')}</option>
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setSwapModalOpen(false)}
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

      <Modal
        open={accModalOpen}
        title={t('maintenance.addAccessory')}
        onClose={() => setAccModalOpen(false)}
      >
        <form onSubmit={handleAddAccessory} className="space-y-3">
          <Field label={`${t('maintenance.form.accessoryName')} *`}>
            <input
              type="text"
              required
              value={aName}
              onChange={(e) => setAName(e.target.value)}
              className={inputClass}
            />
          </Field>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label={t('maintenance.form.status')}>
              <select
                value={aStatus}
                onChange={(e) => setAStatus(e.target.value as AccessoryStatus)}
                className={selectClass}
              >
                {(['installed', 'stored', 'sold'] as AccessoryStatus[]).map(
                  (st) => (
                    <option key={st} value={st}>
                      {t(`maintenance.accessoryStatus.${st}`)}
                    </option>
                  )
                )}
              </select>
            </Field>
            <Field label={`${t('maintenance.form.cost')} (${currency})`}>
              <input
                type="number"
                step="0.01"
                value={aCost}
                onChange={(e) => setACost(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setAccModalOpen(false)}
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
