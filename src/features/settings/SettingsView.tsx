import React, { useMemo, useRef, useState } from 'react';
import { Download, Lock, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useGarage } from '../../app/GarageProvider';
import { VehicleEditModal } from '../vehicles/VehicleEditModal';
import { COUNTRY_PROFILES } from '../../domain/presets/countries';
import { getInsurerPresetsForCountry } from '../../domain/presets/insurers';
import { getLenderPresetsForCountry } from '../../domain/presets/lenders';
import {
  getModelsForMake,
  getVehicleMakePresets,
} from '../../domain/presets/vehicles';
import type { CountryCode, FuelType, Vehicle } from '../../domain/schemas';
import {
  createEncryptedBackup,
  createPlaintextPortabilityExport,
  restoreEncryptedBackup,
  type BackupAttachmentInput,
} from '../../storage';
import { BrandBadge } from '../../shared/components/BrandBadge';
import {
  Field,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
  sectionTitleClass,
  selectClass,
} from '../../shared/components/FormPrimitives';
import { Modal } from '../../shared/components/Modal';
import { downloadTextFile } from '../../shared/utils/files';
import { createId, todayIsoDate } from '../../shared/utils/format';

export const SettingsView: React.FC = () => {
  const { t } = useTranslation();
  const {
    state,
    activeVehicle,
    vault,
    enableAppLock,
    disableAppLock,
    updateState,
    replaceState,
    purgeAll,
    showToast,
  } = useGarage();

  const restoreInputRef = useRef<HTMLInputElement>(null);

  const [password, setPassword] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [purgeConfirmOpen, setPurgeConfirmOpen] = useState(false);

  // App lock state
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pinDraft, setPinDraft] = useState('');

  // Add / Edit vehicle modals
  const [addVehOpen, setAddVehOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [vMake, setVMake] = useState('');
  const [vModel, setVModel] = useState('');
  const [vFuel, setVFuel] = useState<FuelType>('petrol');
  const [vPlate, setVPlate] = useState('');
  const [vKm, setVKm] = useState('0');

  const countryCode = state.settings.countryCode;
  const preloadedInsurersCount = useMemo(
    () => getInsurerPresetsForCountry(countryCode).length,
    [countryCode]
  );
  const preloadedLendersCount = useMemo(
    () => getLenderPresetsForCountry(countryCode).length,
    [countryCode]
  );
  const vehicleMakePresets = useMemo(() => getVehicleMakePresets(), []);
  const suggestedModels = useMemo(() => getModelsForMake(vMake), [vMake]);

  const handleCountryChange = async (code: CountryCode) => {
    const profile = COUNTRY_PROFILES[code];
    await updateState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        countryCode: code,
        currency: profile.defaultCurrency,
      },
    }));
  };

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vMake.trim() || !vModel.trim()) return;
    const nowIso = new Date().toISOString();
    const id = createId('veh');
    const kmNum = Math.max(0, Number.parseInt(vKm || '0', 10) || 0);
    const vehicle: Vehicle = {
      id,
      make: vMake.trim(),
      model: vModel.trim(),
      fuelType: vFuel,
      plateNumber: vPlate.trim() || undefined,
      currentMileageKm: kmNum,
      lastMileageDate: todayIsoDate(),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await updateState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        activeVehicleId: id,
      },
      vehicles: [...prev.vehicles, vehicle],
      mileageHistory: [
        ...prev.mileageHistory,
        {
          id: createId('km'),
          vehicleId: id,
          date: todayIsoDate(),
          odometerKm: kmNum,
          source: 'onboarding',
        },
      ],
    }));

    setVMake('');
    setVModel('');
    setVPlate('');
    setVKm('0');
    setAddVehOpen(false);
  };

  const handleExportEncrypted = async () => {
    setBackupError(null);
    if (password.length < 8) {
      setBackupError(t('settings.passwordLabel'));
      return;
    }
    setBackupBusy(true);
    try {
      const attachments: BackupAttachmentInput[] = [];
      const seenIds = new Set<string>();
      const vaultIdsToExport = [
        ...state.vaultDocuments.map((d) => d.id),
        ...state.vehicles
          .map((v) => v.photoDocId)
          .filter((id): id is string => Boolean(id)),
      ];
      for (const docId of vaultIdsToExport) {
        if (seenIds.has(docId)) continue;
        seenIds.add(docId);
        const file = await vault.getDocument(docId);
        if (file) {
          attachments.push({
            id: file.id,
            mimeType: file.mimeType,
            sha256: file.sha256,
            bytes: file.bytes,
          });
        }
      }
      const archive = await createEncryptedBackup(state, attachments, password);
      downloadTextFile(
        archive,
        `car360-backup-${todayIsoDate()}.car360backup`,
        'application/json;charset=utf-8'
      );
      showToast(t('settings.backupSuccess'));
    } catch {
      setBackupError(t('settings.restoreError'));
    } finally {
      setBackupBusy(false);
    }
  };

  const handleRestoreEncrypted = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBackupError(null);
    if (password.length < 8) {
      setBackupError(t('settings.passwordLabel'));
      return;
    }
    setBackupBusy(true);
    try {
      const rawText = await file.text();
      const restored = await restoreEncryptedBackup(rawText, password);
      await vault.clearVault();
      for (const att of restored.attachments) {
        await vault.putDocument(att.id, att.bytes, att.mimeType);
      }
      await replaceState(restored.state);
      showToast(t('settings.restoreSuccess'));
    } catch {
      setBackupError(t('settings.restoreError'));
    } finally {
      setBackupBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Multi-Vehicle Garage */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className={sectionTitleClass}>{t('settings.garageTitle')}</h2>
          <button
            type="button"
            onClick={() => setAddVehOpen(true)}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#60A5FA] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            {t('app.addVehicle')}
          </button>
        </div>

        <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
          {state.vehicles.map((v) => {
            const isActive = activeVehicle?.id === v.id;
            return (
              <div
                key={v.id}
                className="flex items-center justify-between gap-2 py-3 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <BrandBadge kind="vehicle" name={v.make} size="sm" />
                  <div className="min-w-0">
                    <div className="font-medium truncate">
                      {v.nickname || `${v.make} ${v.model}`}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {v.make} {v.model}
                      {v.plateNumber ? ` · ${v.plateNumber}` : ''}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {isActive ? (
                    <span className="text-[11px] font-medium text-emerald-400">
                      {t('settings.activeBadge')}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        updateState((prev) => ({
                          ...prev,
                          settings: { ...prev.settings, activeVehicleId: v.id },
                        }))
                      }
                      className="rounded-[4px] border border-white/[0.12] px-2.5 py-1 text-[11px] text-slate-200 cursor-pointer"
                    >
                      {t('settings.switchBtn')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setEditingVehicle(v)}
                    aria-label={`${t('vehicle.editBtn')} ${v.nickname || `${v.make} ${v.model}`}`}
                    className="flex h-7 w-7 items-center justify-center rounded-[4px] border border-white/[0.12] text-slate-300 hover:bg-white/[0.06] hover:text-white cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Country */}
      <section className="space-y-2.5">
        <h2 className={sectionTitleClass}>{t('settings.preferencesTitle')}</h2>
        <Field label={t('settings.countryLabel')}>
          <select
            value={state.settings.countryCode}
            onChange={(e) => handleCountryChange(e.target.value as CountryCode)}
            className={selectClass}
          >
            {Object.keys(COUNTRY_PROFILES).map((code) => (
              <option key={code} value={code}>
                {t(`country.names.${code}`)} (
                {COUNTRY_PROFILES[code as CountryCode].defaultCurrency})
              </option>
            ))}
          </select>
        </Field>
      </section>

      {/* Preloaded Offline Country Directories & OCR Engine */}
      <section className="space-y-2.5 pt-4 border-t border-white/[0.08]">
        <div className="flex items-center justify-between">
          <h2 className={sectionTitleClass}>{t('settings.presetsTitle')}</h2>
          <span className="text-[11px] font-medium text-emerald-400">
            {t('settings.presetsOfflineBadge')}
          </span>
        </div>

        <div className="divide-y divide-white/[0.08] border-y border-white/[0.08] text-xs">
          <div className="flex items-center justify-between py-2.5">
            <span className="text-slate-400">
              {t('settings.presetsInsurers', {
                country: t(`country.names.${countryCode}`),
              })}
            </span>
            <span className="font-mono font-semibold text-slate-100">
              {preloadedInsurersCount}
            </span>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <span className="text-slate-400">
              {t('settings.presetsLenders', {
                country: t(`country.names.${countryCode}`),
              })}
            </span>
            <span className="font-mono font-semibold text-slate-100">
              {preloadedLendersCount}
            </span>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <span className="text-slate-400">
              {t('settings.presetsVehicles')}
            </span>
            <span className="font-mono font-semibold text-slate-100">
              {vehicleMakePresets.length}
            </span>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <span className="text-slate-400">
              {t('settings.presetsEngineLabel')}
            </span>
            <span className="text-[11px] text-slate-200">
              {t('settings.presetsEngineValue')}
            </span>
          </div>
        </div>
      </section>

      {/* Local Privacy Lock */}
      <section className="space-y-2.5 pt-4 border-t border-white/[0.08]">
        <div className="flex items-center justify-between">
          <h2 className={sectionTitleClass}>{t('settings.lockTitle')}</h2>
          <span
            className={`text-[11px] ${
              state.settings.biometricLockEnabled
                ? 'text-emerald-400'
                : 'text-slate-500'
            }`}
          >
            {state.settings.biometricLockEnabled
              ? t('settings.lockActive')
              : t('settings.lockInactive')}
          </span>
        </div>

        {state.settings.biometricLockEnabled ? (
          <button
            type="button"
            onClick={() => void disableAppLock()}
            className={`${secondaryBtnClass} w-full text-xs`}
          >
            {t('settings.lockDisableBtn')}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setPinDraft('');
              setPinModalOpen(true);
            }}
            className={`${secondaryBtnClass} w-full text-xs`}
          >
            <Lock className="h-3.5 w-3.5 text-[#2F6BFF]" />
            {t('settings.lockEnableBtn')}
          </button>
        )}
      </section>

      {/* Encrypted Backup */}
      <section className="space-y-3 pt-4 border-t border-white/[0.08]">
        <h2 className={sectionTitleClass}>{t('settings.backupTitle')}</h2>

        <Field label={t('settings.passwordLabel')}>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
          />
        </Field>

        {backupError && <p className="text-xs text-rose-400">{backupError}</p>}

        <div className="space-y-2">
          <button
            type="button"
            disabled={backupBusy}
            onClick={handleExportEncrypted}
            className={`${primaryBtnClass} w-full text-xs`}
          >
            <Lock className="h-3.5 w-3.5" />
            {t('settings.exportEncryptedBtn')}
          </button>

          <div className="grid grid-cols-2 gap-2">
            <input
              ref={restoreInputRef}
              type="file"
              accept=".car360backup,.json"
              onChange={handleRestoreEncrypted}
              className="hidden"
            />
            <button
              type="button"
              disabled={backupBusy}
              onClick={() => restoreInputRef.current?.click()}
              className={`${secondaryBtnClass} text-xs`}
            >
              <Upload className="h-3.5 w-3.5" />
              {t('settings.importEncryptedBtn')}
            </button>

            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  createPlaintextPortabilityExport(state),
                  `car360-portability-${todayIsoDate()}.json`,
                  'application/json;charset=utf-8'
                )
              }
              className={`${secondaryBtnClass} text-xs`}
            >
              <Download className="h-3.5 w-3.5" />
              JSON
            </button>
          </div>
        </div>
      </section>

      {/* Secure Purge */}
      <section className="space-y-3 pt-4 border-t border-white/[0.08]">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-rose-400">
          {t('settings.purgeTitle')}
        </h2>
        <button
          type="button"
          onClick={() => setPurgeConfirmOpen(true)}
          className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-[6px] border border-rose-500/40 bg-rose-500/10 px-4 text-xs font-semibold text-rose-300 active:bg-rose-500/20 cursor-pointer"
        >
          <Trash2 className="h-4 w-4" />
          {t('settings.purgeBtn')}
        </button>
      </section>

      {/* PIN Modal */}
      <Modal
        open={pinModalOpen}
        title={t('settings.lockEnableBtn')}
        onClose={() => setPinModalOpen(false)}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!/^\d{4,8}$/.test(pinDraft)) return;
            await enableAppLock(pinDraft);
            setPinModalOpen(false);
            showToast(t('settings.lockActive'));
          }}
          className="space-y-4"
        >
          <Field label={t('settings.lockPinLabel')}>
            <input
              type="password"
              inputMode="numeric"
              pattern="[0-9]{4,8}"
              minLength={4}
              maxLength={8}
              required
              value={pinDraft}
              onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, ''))}
              className={`${inputClass} font-mono tracking-[0.25em] text-center`}
            />
          </Field>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setPinModalOpen(false)}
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

      {/* Add Vehicle Modal */}
      <Modal
        open={addVehOpen}
        title={t('app.addVehicle')}
        onClose={() => setAddVehOpen(false)}
      >
        <form onSubmit={handleAddVehicle} className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <Field label={`${t('onboarding.makeLabel')} *`}>
              <input
                type="text"
                required
                list="settings-vehicle-makes"
                value={vMake}
                onChange={(e) => setVMake(e.target.value)}
                className={inputClass}
              />
              <datalist id="settings-vehicle-makes">
                {vehicleMakePresets.map((item) => (
                  <option key={item.make} value={item.make} />
                ))}
              </datalist>
            </Field>
            <Field label={`${t('onboarding.modelLabel')} *`}>
              <input
                type="text"
                required
                list="settings-vehicle-models"
                value={vModel}
                onChange={(e) => setVModel(e.target.value)}
                className={inputClass}
              />
              <datalist id="settings-vehicle-models">
                {suggestedModels.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label={t('onboarding.fuelLabel')}>
              <select
                value={vFuel}
                onChange={(e) => setVFuel(e.target.value as FuelType)}
                className={selectClass}
              >
                {(['petrol', 'diesel', 'hybrid', 'phev', 'ev', 'other'] as FuelType[]).map(
                  (f) => (
                    <option key={f} value={f}>
                      {t(`fuel.${f}`)}
                    </option>
                  )
                )}
              </select>
            </Field>
            <Field label={t('onboarding.mileageLabel')}>
              <input
                type="number"
                min={0}
                value={vKm}
                onChange={(e) => setVKm(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
          <Field label={t('onboarding.plateLabel')}>
            <input
              type="text"
              value={vPlate}
              onChange={(e) => setVPlate(e.target.value)}
              className={inputClass}
            />
          </Field>
          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setAddVehOpen(false)}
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

      {/* Edit Vehicle Modal */}
      <VehicleEditModal
        vehicle={editingVehicle}
        onClose={() => setEditingVehicle(null)}
      />

      {/* Purge Confirmation Modal */}
      <Modal
        open={purgeConfirmOpen}
        title={t('settings.purgeTitle')}
        onClose={() => setPurgeConfirmOpen(false)}
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-300 leading-relaxed">
            {t('settings.purgeConfirmText')}
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setPurgeConfirmOpen(false)}
              className={secondaryBtnClass}
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={async () => {
                setPurgeConfirmOpen(false);
                await purgeAll();
              }}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-[6px] bg-rose-600 px-4 text-xs font-semibold text-white cursor-pointer"
            >
              {t('common.confirmDelete')}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
