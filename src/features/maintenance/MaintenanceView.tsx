import React, { useMemo, useState } from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  Disc,
  Package,
  Plus,
  Trash2,
  Wrench,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useGarage } from '../../app/GarageProvider';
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

  // Modals
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [schedModalOpen, setSchedModalOpen] = useState(false);
  const [tireSetModalOpen, setTireSetModalOpen] = useState(false);
  const [swapModalOpen, setSwapModalOpen] = useState(false);
  const [accModalOpen, setAccModalOpen] = useState(false);

  // Entry form
  const [eDate, setEDate] = useState(todayIsoDate());
  const [eKm, setEKm] = useState('');
  const [eCat, setECat] = useState<MaintenanceCategory>('oil');
  const [eTitle, setETitle] = useState('');
  const [eCost, setECost] = useState('');
  const [eBy, setEBy] = useState('');
  const [eDetails, setEDetails] = useState('');

  // Schedule form
  const [sTitle, setSTitle] = useState('');
  const [sCat, setSCat] = useState<MaintenanceCategory>('service');
  const [sDueDate, setSDueDate] = useState('');
  const [sDueKm, setSDueKm] = useState('');

  // Tire set form
  const [tName, setTName] = useState('');
  const [tSeason, setTSeason] = useState<TireSeason>('winter');
  const [tBrand, setTBrand] = useState('');
  const [tSize, setTSize] = useState('');
  const [tTread, setTTread] = useState('');
  const [tStorage, setTStorage] = useState('');

  // Tire swap form
  const [swapToSetId, setSwapToSetId] = useState('');
  const [swapKm, setSwapKm] = useState('');
  const [swapDoneBy, setSwapDoneBy] = useState<'self' | 'garage'>('self');
  const [swapCost, setSwapCost] = useState('0');

  // Accessory form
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
    setTireSetModalOpen(false);
  };

  const handleLogTireSwap = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!swapToSetId) return;
    const currentMounted = tireSets.find((s) => s.isMounted);
    const kmNum = swapKm
      ? Number.parseInt(swapKm, 10)
      : activeVehicle.currentMileageKm;

    const change: TireChange = {
      id: createId('tc'),
      vehicleId: activeVehicle.id,
      dateTime: `${todayIsoDate()}T10:00`,
      odometerKm: Math.max(0, kmNum || 0),
      fromSetId: currentMounted?.id ?? null,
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

    await updateState((prev) => ({
      ...prev,
      tireSets: prev.tireSets.map((s) =>
        s.vehicleId === activeVehicle.id
          ? { ...s, isMounted: s.id === swapToSetId }
          : s
      ),
      tireChanges: [change, ...prev.tireChanges],
    }));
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
      <header className="space-y-1">
        <h1 className="text-lg font-semibold tracking-tight">
          {t('maintenance.title')}
        </h1>
        <p className="text-xs text-slate-400">{t('maintenance.subtitle')}</p>
      </header>

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-2">
        {(['log', 'schedules', 'tires', 'accessories'] as SubTab[]).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setSubTab(st)}
            className={`rounded-xl px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
              subTab === st
                ? 'bg-[#2563EB] text-white'
                : 'border border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.07]'
            }`}
          >
            {t(`maintenance.tabs.${st}`)}
          </button>
        ))}
      </div>

      {/* Sub-tab 1: Expense Log */}
      {subTab === 'log' && (
        <section className={`${cardClass} space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs text-slate-400">
                {t('maintenance.totalSpent')}
              </div>
              <div className="text-lg font-semibold tabular-nums">
                {formatMoney(totalSpent, currency, countryCode)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setEKm(String(activeVehicle.currentMileageKm));
                setEntryModalOpen(true);
              }}
              className={primaryBtnClass}
            >
              <Plus className="h-4 w-4" />
              {t('maintenance.addEntry')}
            </button>
          </div>

          {entries.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">
              {t('maintenance.emptyLog')}
            </p>
          ) : (
            <div className="divide-y divide-white/10">
              {entries.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-start justify-between gap-3 py-3 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Wrench className="h-3.5 w-3.5 text-[#60A5FA]" />
                      <span className="font-semibold text-slate-100">
                        {entry.title}
                      </span>
                      <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] text-slate-300">
                        {t(`maintenance.categories.${entry.category}`)}
                      </span>
                    </div>
                    <div className="text-slate-400">
                      {formatDateDisplay(entry.date, countryCode)} ·{' '}
                      {formatNumber(entry.odometerKm, countryCode)}{' '}
                      {t('common.km')}
                      {entry.performedBy ? ` · ${entry.performedBy}` : ''}
                    </div>
                    {entry.details && (
                      <p className="text-slate-400 whitespace-pre-line">
                        {entry.details}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-semibold tabular-nums">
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
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Sub-tab 2: Schedules */}
      {subTab === 'schedules' && (
        <section className={`${cardClass} space-y-4`}>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setSchedModalOpen(true)}
              className={primaryBtnClass}
            >
              <Plus className="h-4 w-4" />
              {t('maintenance.addSchedule')}
            </button>
          </div>
          {schedules.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">
              {t('maintenance.emptySchedules')}
            </p>
          ) : (
            <div className="divide-y divide-white/10">
              {schedules.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs"
                >
                  <div className={s.completedAt ? 'line-through text-slate-500' : ''}>
                    <div className="font-medium">{s.title}</div>
                    <div className="text-slate-400">
                      {s.dueDate
                        ? formatDateDisplay(s.dueDate, countryCode)
                        : ''}
                      {s.dueKm
                        ? ` · ${formatNumber(s.dueKm, countryCode)} ${t('common.km')}`
                        : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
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
                        className={`${secondaryBtnClass} px-2.5 py-1.5 text-xs`}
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
                        className={`${secondaryBtnClass} px-2.5 py-1.5 text-xs`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                        {t('maintenance.markDone')}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Sub-tab 3: Tires */}
      {subTab === 'tires' && (
        <section className={`${cardClass} space-y-4`}>
          <div className="flex flex-wrap justify-end gap-2">
            {tireSets.length >= 2 && (
              <button
                type="button"
                onClick={() => {
                  const other = tireSets.find((s) => !s.isMounted);
                  setSwapToSetId(other?.id ?? tireSets[0]?.id ?? '');
                  setSwapKm(String(activeVehicle.currentMileageKm));
                  setSwapModalOpen(true);
                }}
                className={secondaryBtnClass}
              >
                <Disc className="h-4 w-4 text-emerald-400" />
                {t('maintenance.logTireChange')}
              </button>
            )}
            <button
              type="button"
              onClick={() => setTireSetModalOpen(true)}
              className={primaryBtnClass}
            >
              <Plus className="h-4 w-4" />
              {t('maintenance.addTireSet')}
            </button>
          </div>

          {tireSets.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">
              {t('maintenance.emptyTires')}
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {tireSets.map((set) => (
                <div
                  key={set.id}
                  className={`rounded-xl border p-3.5 text-xs space-y-1.5 ${
                    set.isMounted
                      ? 'border-emerald-500/40 bg-emerald-500/10'
                      : 'border-white/10 bg-white/[0.02]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm">{set.name}</span>
                    {set.isMounted && (
                      <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                        {t('maintenance.mountedBadge')}
                      </span>
                    )}
                  </div>
                  <div className="text-slate-300">
                    {t(`maintenance.seasons.${set.season}`)}
                    {set.tireBrand ? ` · ${set.tireBrand}` : ''}
                    {set.sizeFront ? ` · ${set.sizeFront}` : ''}
                  </div>
                  <div className="text-slate-400">
                    {set.treadDepthMm !== undefined
                      ? `${set.treadDepthMm} mm`
                      : ''}
                    {set.storageLocation ? ` · ${set.storageLocation}` : ''}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tireChanges.length > 0 && (
            <div className="pt-3 border-t border-white/10 space-y-2">
              {tireChanges.map((tc) => (
                <div
                  key={tc.id}
                  className="flex items-center justify-between text-xs rounded-xl bg-white/[0.02] px-3 py-2"
                >
                  <span>
                    {formatDateDisplay(tc.dateTime.slice(0, 10), countryCode)} ·{' '}
                    {formatNumber(tc.odometerKm, countryCode)} {t('common.km')}
                  </span>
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
                      className="rounded-lg bg-amber-500/20 px-2.5 py-1 text-[11px] font-medium text-amber-300 hover:bg-amber-500/30 cursor-pointer"
                    >
                      {t('maintenance.markRetorqueDone')}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Sub-tab 4: Accessories */}
      {subTab === 'accessories' && (
        <section className={`${cardClass} space-y-4`}>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setAccModalOpen(true)}
              className={primaryBtnClass}
            >
              <Plus className="h-4 w-4" />
              {t('maintenance.addAccessory')}
            </button>
          </div>

          {accessories.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">
              {t('maintenance.emptyAccessories')}
            </p>
          ) : (
            <div className="divide-y divide-white/10">
              {accessories.map((acc) => (
                <div
                  key={acc.id}
                  className="flex items-center justify-between gap-3 py-3 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <Package className="h-4 w-4 text-[#60A5FA]" />
                    <div>
                      <div className="font-medium">{acc.name}</div>
                      <div className="text-slate-400">
                        {t(`maintenance.accessoryStatus.${acc.status}`)}
                        {acc.cost !== undefined
                          ? ` · ${formatMoney(acc.cost, acc.currency ?? currency, countryCode)}`
                          : ''}
                      </div>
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
                    className="rounded-lg p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Modals */}
      <Modal
        open={entryModalOpen}
        title={t('maintenance.addEntry')}
        onClose={() => setEntryModalOpen(false)}
      >
        <form onSubmit={handleAddEntry} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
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
              placeholder="ex. Appoint huile 1L, Service 60'000 km..."
              value={eTitle}
              onChange={(e) => setETitle(e.target.value)}
              className={inputClass}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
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
          <div className="flex justify-end gap-2">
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
        <form onSubmit={handleAddSchedule} className="space-y-3.5">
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
          <div className="grid grid-cols-2 gap-3">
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
          <div className="flex justify-end gap-2">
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
        <form onSubmit={handleAddTireSet} className="space-y-3.5">
          <Field label={`${t('maintenance.form.setName')} *`}>
            <input
              type="text"
              required
              value={tName}
              onChange={(e) => setTName(e.target.value)}
              className={inputClass}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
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
          <div className="grid grid-cols-2 gap-3">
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
                placeholder="ex. 235/55 R19"
                value={tSize}
                onChange={(e) => setTSize(e.target.value)}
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
          <div className="flex justify-end gap-2">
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
        open={swapModalOpen}
        title={t('maintenance.logTireChange')}
        onClose={() => setSwapModalOpen(false)}
      >
        <form onSubmit={handleLogTireSwap} className="space-y-3.5">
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
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('maintenance.form.odometerKm')}>
              <input
                type="number"
                value={swapKm}
                onChange={(e) => setSwapKm(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={`${t('maintenance.form.cost')} (${currency})`}>
              <input
                type="number"
                step="0.01"
                value={swapCost}
                onChange={(e) => setSwapCost(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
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
          <div className="flex justify-end gap-2">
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
        <form onSubmit={handleAddAccessory} className="space-y-3.5">
          <Field label={`${t('maintenance.form.accessoryName')} *`}>
            <input
              type="text"
              required
              value={aName}
              onChange={(e) => setAName(e.target.value)}
              className={inputClass}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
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
          <div className="flex justify-end gap-2">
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
