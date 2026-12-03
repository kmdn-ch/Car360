import React, { useEffect, useRef, useState } from 'react';
import { Download, Lock, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useGarage } from '../../app/GarageProvider';
import { VehicleEditModal } from '../vehicles/VehicleEditModal';
import { COUNTRY_PROFILES } from '../../domain/presets/countries';
import type { CountryCode, FuelType, Vehicle } from '../../domain/schemas';
import {
  LOCAL_MODEL_CATALOG,
  sharedWllamaRuntime,
  type InstalledModelRecord,
  type LocalModelSpec,
  type ModelDownloadProgress,
} from '../../intelligence';
import {
  createEncryptedBackup,
  createPlaintextPortabilityExport,
  restoreEncryptedBackup,
  type BackupAttachmentInput,
} from '../../storage';
import {
  Field,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
  sectionTitleClass,
  selectClass,
} from '../../shared/components/FormPrimitives';
import { Modal } from '../../shared/components/Modal';
import { downloadTextFile, readFileAsBytes } from '../../shared/utils/files';
import { createId, todayIsoDate } from '../../shared/utils/format';

export const SettingsView: React.FC = () => {
  const { t } = useTranslation();
  const {
    state,
    activeVehicle,
    vault,
    modelManager,
    enableAppLock,
    disableAppLock,
    updateState,
    replaceState,
    purgeAll,
    showToast,
  } = useGarage();

  const restoreInputRef = useRef<HTMLInputElement>(null);
  const modelFileInputRef = useRef<HTMLInputElement>(null);

  const [password, setPassword] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [purgeConfirmOpen, setPurgeConfirmOpen] = useState(false);

  // App lock state
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pinDraft, setPinDraft] = useState('');

  // Local AI model state
  const [installedModels, setInstalledModels] = useState<
    InstalledModelRecord[]
  >([]);
  const [sideloadTargetId, setSideloadTargetId] =
    useState<string>('qwen-2.5-0.5b-q4');
  const [downloadingModelId, setDownloadingModelId] = useState<string | null>(
    null
  );
  const [downloadProgress, setDownloadProgress] =
    useState<ModelDownloadProgress | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  // Add / Edit vehicle modals
  const [addVehOpen, setAddVehOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [vMake, setVMake] = useState('');
  const [vModel, setVModel] = useState('');
  const [vFuel, setVFuel] = useState<FuelType>('petrol');
  const [vPlate, setVPlate] = useState('');
  const [vKm, setVKm] = useState('0');

  useEffect(() => {
    void modelManager.listInstalledModels().then(setInstalledModels);
  }, [modelManager]);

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

  const handleSideloadModelFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const spec = LOCAL_MODEL_CATALOG.find((m) => m.id === sideloadTargetId);
    const bytes = await readFileAsBytes(file);
    await modelManager.installModelBytes({
      modelId: sideloadTargetId,
      name: spec?.name ?? file.name,
      bytes,
      source: 'offline_sideload',
    });
    const list = await modelManager.listInstalledModels();
    setInstalledModels(list);
    await updateState((prev) => ({
      ...prev,
      settings: { ...prev.settings, aiMode: 'local_slm' },
    }));
    showToast(t('settings.aiInstalled'));
  };

  const handleDownloadModel = async (spec: LocalModelSpec) => {
    setAiError(null);
    setDownloadingModelId(spec.id);
    setDownloadProgress({ loadedBytes: 0, totalBytes: 1, percent: 0 });
    try {
      await modelManager.downloadAndInstallModel({
        spec,
        onProgress: setDownloadProgress,
      });
      const list = await modelManager.listInstalledModels();
      setInstalledModels(list);
      await updateState((prev) => ({
        ...prev,
        settings: { ...prev.settings, aiMode: 'local_slm' },
      }));
      showToast(t('settings.aiInstalled'));
    } catch {
      setAiError(t('settings.aiDownloadError'));
    } finally {
      setDownloadingModelId(null);
      setDownloadProgress(null);
    }
  };

  const handleUninstallModel = async (modelId: string) => {
    await sharedWllamaRuntime.unload();
    await modelManager.uninstallModel(modelId);
    const list = await modelManager.listInstalledModels();
    setInstalledModels(list);
    if (list.length === 0) {
      await updateState((prev) => ({
        ...prev,
        settings: { ...prev.settings, aiMode: 'rules_only' },
      }));
    }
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
                <div className="min-w-0">
                  <div className="font-medium truncate">
                    {v.nickname || `${v.make} ${v.model}`}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {v.make} {v.model}
                    {v.plateNumber ? ` · ${v.plateNumber}` : ''}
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

      {/* Local AI Models (Opt-in On-Device) */}
      <section className="space-y-2.5 pt-4 border-t border-white/[0.08]">
        <div className="flex items-center justify-between">
          <h2 className={sectionTitleClass}>{t('settings.aiTitle')}</h2>
          <span className="text-[11px] text-slate-400">
            {state.settings.aiMode === 'local_slm'
              ? t('settings.aiModeSlm')
              : t('settings.aiModeRules')}
          </span>
        </div>

        <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
          {LOCAL_MODEL_CATALOG.filter((m) => m.runtime !== 'os_native').map(
            (spec) => {
              const installed = installedModels.find((m) => m.id === spec.id);
              return (
                <div
                  key={spec.id}
                  className="flex items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-medium truncate">{spec.name}</div>
                    <div className="text-[11px] text-slate-500">
                      ~{spec.estimatedSizeMb} Mo · {spec.license} ·{' '}
                      <span
                        className={
                          installed ? 'text-emerald-400' : 'text-slate-500'
                        }
                      >
                        {installed
                          ? t('settings.aiInstalled')
                          : t('settings.aiNotInstalled')}
                      </span>
                    </div>
                  </div>
                  {installed ? (
                    <button
                      type="button"
                      onClick={() => void handleUninstallModel(spec.id)}
                      className="rounded-[4px] border border-white/[0.12] px-2.5 py-1 text-[11px] text-rose-300 cursor-pointer shrink-0"
                    >
                      {t('settings.aiRemoveBtn')}
                    </button>
                  ) : downloadingModelId === spec.id && downloadProgress ? (
                    <span className="text-[11px] text-[#60A5FA] tabular-nums shrink-0">
                      {t('settings.aiDownloading', {
                        pct: downloadProgress.percent,
                      })}
                    </span>
                  ) : (
                    <div className="flex items-center gap-1.5 shrink-0">
                      {spec.downloadUrl && (
                        <button
                          type="button"
                          disabled={Boolean(downloadingModelId)}
                          onClick={() => void handleDownloadModel(spec)}
                          className="rounded-[4px] bg-[#2F6BFF] px-2.5 py-1 text-[11px] font-medium text-white disabled:opacity-50 cursor-pointer"
                        >
                          {t('settings.aiDownloadBtn')}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={Boolean(downloadingModelId)}
                        onClick={() => {
                          setSideloadTargetId(spec.id);
                          modelFileInputRef.current?.click();
                        }}
                        className="rounded-[4px] border border-white/[0.12] px-2 py-1 text-[11px] text-slate-200 disabled:opacity-50 cursor-pointer"
                      >
                        {t('settings.aiSideloadShort')}
                      </button>
                    </div>
                  )}
                </div>
              );
            }
          )}
        </div>

        {downloadProgress && downloadingModelId && (
          <div className="h-[3px] w-full bg-white/[0.08]">
            <div
              className="h-full bg-[#2F6BFF] transition-all"
              style={{ width: `${downloadProgress.percent}%` }}
            />
          </div>
        )}
        {aiError && <p className="text-xs text-rose-400">{aiError}</p>}

        <input
          ref={modelFileInputRef}
          type="file"
          accept=".gguf,.task,.litertlm,.bin"
          onChange={handleSideloadModelFile}
          className="hidden"
        />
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
                value={vMake}
                onChange={(e) => setVMake(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label={`${t('onboarding.modelLabel')} *`}>
              <input
                type="text"
                required
                value={vModel}
                onChange={(e) => setVModel(e.target.value)}
                className={inputClass}
              />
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
