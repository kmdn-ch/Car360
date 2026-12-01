import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Car,
  Download,
  Lock,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useGarage } from '../../app/GarageProvider';
import { COUNTRY_PROFILES } from '../../domain/presets/countries';
import type { CountryCode, FuelType, Vehicle } from '../../domain/schemas';
import {
  createEncryptedBackup,
  createPlaintextPortabilityExport,
  restoreEncryptedBackup,
  type BackupAttachmentInput,
} from '../../storage';
import {
  Field,
  cardClass,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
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

  // Add vehicle modal
  const [addVehOpen, setAddVehOpen] = useState(false);
  const [vMake, setVMake] = useState('');
  const [vModel, setVModel] = useState('');
  const [vFuel, setVFuel] = useState<FuelType>('petrol');
  const [vPlate, setVPlate] = useState('');
  const [vKm, setVKm] = useState('0');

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
      for (const meta of state.vaultDocuments) {
        const file = await vault.getDocument(meta.id);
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

  const handleExportJson = () => {
    const json = createPlaintextPortabilityExport(state);
    downloadTextFile(
      json,
      `car360-portability-${todayIsoDate()}.json`,
      'application/json;charset=utf-8'
    );
  };

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-lg font-semibold tracking-tight">
          {t('settings.title')}
        </h1>
        <p className="text-xs text-slate-400">{t('settings.subtitle')}</p>
      </header>

      {/* Multi-Vehicle Garage */}
      <section className={`${cardClass} space-y-4`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Car className="h-4 w-4 text-[#60A5FA]" />
            <h2 className="text-sm font-semibold">{t('settings.garageTitle')}</h2>
          </div>
          <button
            type="button"
            onClick={() => setAddVehOpen(true)}
            className={`${secondaryBtnClass} px-3 py-1.5 text-xs`}
          >
            <Plus className="h-3.5 w-3.5" />
            {t('app.addVehicle')}
          </button>
        </div>

        <div className="divide-y divide-white/10">
          {state.vehicles.map((v) => {
            const isActive = activeVehicle?.id === v.id;
            return (
              <div
                key={v.id}
                className="flex items-center justify-between gap-3 py-3 text-xs"
              >
                <div>
                  <div className="font-semibold text-slate-100">
                    {v.nickname || `${v.make} ${v.model}`}
                  </div>
                  <div className="text-slate-400">
                    {v.make} {v.model}
                    {v.plateNumber ? ` · ${v.plateNumber}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {isActive ? (
                    <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
                      {t('settings.activeBadge')}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        updateState((prev) => ({
                          ...prev,
                          settings: {
                            ...prev.settings,
                            activeVehicleId: v.id,
                          },
                        }))
                      }
                      className={`${secondaryBtnClass} px-3 py-1 text-xs`}
                    >
                      {t('settings.switchBtn')}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Preferences */}
      <section className={`${cardClass} space-y-4`}>
        <h2 className="text-sm font-semibold">
          {t('settings.preferencesTitle')}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label={t('settings.countryLabel')}>
            <select
              value={state.settings.countryCode}
              onChange={(e) =>
                handleCountryChange(e.target.value as CountryCode)
              }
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
          <Field label={t('settings.currencyLabel')}>
            <input
              type="text"
              readOnly
              value={state.settings.currency}
              className={`${inputClass} opacity-75`}
            />
          </Field>
        </div>
      </section>

      {/* Encrypted Backup & Portability */}
      <section className={`${cardClass} space-y-4`}>
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <h2 className="text-sm font-semibold">{t('settings.backupTitle')}</h2>
        </div>
        <p className="text-xs text-slate-400">{t('settings.backupSubtitle')}</p>

        <Field label={t('settings.passwordLabel')}>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
          />
        </Field>

        {backupError && (
          <p className="text-xs text-rose-300">{backupError}</p>
        )}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={backupBusy}
            onClick={handleExportEncrypted}
            className={primaryBtnClass}
          >
            <Lock className="h-4 w-4" />
            {t('settings.exportEncryptedBtn')}
          </button>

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
            className={secondaryBtnClass}
          >
            <Upload className="h-4 w-4" />
            {t('settings.importEncryptedBtn')}
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            className={secondaryBtnClass}
          >
            <Download className="h-4 w-4" />
            {t('settings.exportJsonBtn')}
          </button>
        </div>
      </section>

      {/* Irreversible Secure Purge (GDPR Art. 17 / nLPD Art. 32) */}
      <section className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-5 space-y-3">
        <div className="flex items-center gap-2 text-rose-300">
          <AlertTriangle className="h-4 w-4" />
          <h2 className="text-sm font-semibold">{t('settings.purgeTitle')}</h2>
        </div>
        <p className="text-xs text-slate-300">{t('settings.purgeSubtitle')}</p>
        <button
          type="button"
          onClick={() => setPurgeConfirmOpen(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
        >
          <Trash2 className="h-4 w-4" />
          {t('settings.purgeBtn')}
        </button>
      </section>

      {/* Add Vehicle Modal */}
      <Modal
        open={addVehOpen}
        title={t('app.addVehicle')}
        onClose={() => setAddVehOpen(false)}
      >
        <form onSubmit={handleAddVehicle} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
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
          <div className="grid grid-cols-2 gap-3">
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
          <div className="flex justify-end gap-2">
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

      {/* Purge Confirmation Modal */}
      <Modal
        open={purgeConfirmOpen}
        title={t('settings.purgeTitle')}
        onClose={() => setPurgeConfirmOpen(false)}
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-300">
            {t('settings.purgeConfirmText')}
          </p>
          <div className="flex justify-end gap-2">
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
              className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
              {t('common.confirmDelete')}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
