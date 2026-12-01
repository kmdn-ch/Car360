import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Car,
  CheckCircle2,
  FileUp,
  Lock,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useGarage } from '../../app/GarageProvider';
import { COUNTRY_PROFILES, getCountryProfile } from '../../domain/presets/countries';
import type {
  CountryCode,
  FuelType,
  Vehicle,
  VehicleRegistrationExtraction,
} from '../../domain/schemas';
import { applyValidatedExtractionToGarage } from '../../intelligence';
import {
  Field,
  cardClass,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
  selectClass,
} from '../../shared/components/FormPrimitives';
import { createId, todayIsoDate } from '../../shared/utils/format';
import {
  ingestAndAnalyzeFile,
  type IngestedDocumentResult,
} from '../vault/documentIngestion';
import { ExtractionReviewModal } from '../vault/ExtractionReviewModal';

const FUEL_TYPES: FuelType[] = [
  'petrol',
  'diesel',
  'hybrid',
  'phev',
  'ev',
  'lpg',
  'hydrogen',
  'other',
];

export const OnboardingFlow: React.FC = () => {
  const { t } = useTranslation();
  const { state, vault, updateState } = useGarage();

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [countryCode, setCountryCode] = useState<CountryCode>(
    state.settings.countryCode
  );

  const [vehicleId] = useState<string>(() => createId('veh'));
  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [nickname, setNickname] = useState('');
  const [fuelType, setFuelType] = useState<FuelType>('petrol');
  const [plateNumber, setPlateNumber] = useState('');
  const [vin, setVin] = useState('');
  const [mileage, setMileage] = useState('0');
  const [firstRegDate, setFirstRegDate] = useState('');
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);

  const [importedDocsCount, setImportedDocsCount] = useState(0);
  const [reviewItem, setReviewItem] = useState<{
    filename: string;
    result: IngestedDocumentResult;
  } | null>(null);

  const regInputRef = useRef<HTMLInputElement>(null);
  const contractInputRef = useRef<HTMLInputElement>(null);

  const country = getCountryProfile(countryCode);

  const handleRegistrationFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAnalyzing(true);
    setScanMessage(null);
    try {
      const res = await ingestAndAnalyzeFile({
        file,
        vehicleId,
        vault,
        hintKind: 'vehicle_registration',
      });
      await updateState((prev) => ({
        ...prev,
        vaultDocuments: [res.meta, ...prev.vaultDocuments],
      }));
      if (res.envelope?.detectedKind === 'vehicle_registration') {
        const p = res.envelope.payload as VehicleRegistrationExtraction;
        if (p.make.value) setMake(p.make.value);
        if (p.model.value) setModel(p.model.value);
        if (p.plateNumber.value) setPlateNumber(p.plateNumber.value);
        if (p.vin.value) setVin(p.vin.value);
        if (p.fuelType.value) setFuelType(p.fuelType.value);
        if (p.firstRegistrationDate.value) {
          setFirstRegDate(p.firstRegistrationDate.value);
        }
        setScanMessage(
          res.needsOcr
            ? t('onboarding.scanLowText')
            : t('onboarding.scanSuccess')
        );
      } else {
        setScanMessage(t('onboarding.scanLowText'));
      }
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSaveVehicleAndContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!make.trim() || !model.trim()) return;
    const nowIso = new Date().toISOString();
    const kmNum = Math.max(0, Number.parseInt(mileage || '0', 10) || 0);
    const cleanVin = vin.trim().toUpperCase();

    const newVehicle: Vehicle = {
      id: vehicleId,
      nickname: nickname.trim() || undefined,
      make: make.trim(),
      model: model.trim(),
      fuelType,
      plateNumber: plateNumber.trim() || undefined,
      vin: /^[A-HJ-NPR-Z0-9]{17}$/.test(cleanVin) ? cleanVin : undefined,
      firstRegistrationDate: /^\d{4}-\d{2}-\d{2}$/.test(firstRegDate)
        ? firstRegDate
        : undefined,
      currentMileageKm: kmNum,
      lastMileageDate: todayIsoDate(),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await updateState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        countryCode,
        currency: country.defaultCurrency,
        activeVehicleId: vehicleId,
      },
      vehicles: [
        ...prev.vehicles.filter((v) => v.id !== vehicleId),
        newVehicle,
      ],
      mileageHistory: [
        ...prev.mileageHistory.filter((m) => m.vehicleId !== vehicleId),
        {
          id: createId('km'),
          vehicleId,
          date: todayIsoDate(),
          odometerKm: kmNum,
          source: 'onboarding',
        },
      ],
    }));
    setStep(3);
  };

  const handleContractUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAnalyzing(true);
    try {
      const result = await ingestAndAnalyzeFile({
        file,
        vehicleId,
        vault,
      });
      await updateState((prev) => ({
        ...prev,
        vaultDocuments: [result.meta, ...prev.vaultDocuments],
      }));
      if (result.envelope) {
        setReviewItem({ filename: file.name, result });
      }
    } finally {
      setAnalyzing(false);
    }
  };

  const handleCompleteOnboarding = async () => {
    await updateState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        countryCode,
        currency: country.defaultCurrency,
        onboardingCompleted: true,
        activeVehicleId: vehicleId,
      },
    }));
  };

  return (
    <main className="min-h-screen bg-[#0B0F17] text-[#F5F7FA] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-xl space-y-5">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#2563EB]/20 text-[#60A5FA]">
              <Car className="h-5 w-5" />
            </div>
            <div>
              <div className="text-base font-semibold tracking-tight">
                {t('app.name')}
              </div>
              <div className="text-[11px] text-slate-400">
                {t('app.offlineBadge')}
              </div>
            </div>
          </div>
          <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs text-slate-300">
            {t('onboarding.stepLabel', { current: step, total: 4 })}
          </span>
        </header>

        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-[#2563EB] transition-all duration-300"
            style={{ width: `${(step / 4) * 100}%` }}
          />
        </div>

        {step === 1 && (
          <section className={`${cardClass} space-y-5`}>
            <div className="space-y-1.5">
              <h1 className="text-xl font-semibold tracking-tight">
                {t('onboarding.welcomeTitle')}
              </h1>
              <p className="text-sm text-slate-400 leading-relaxed">
                {t('onboarding.welcomeSubtitle')}
              </p>
            </div>

            <Field
              label={t('onboarding.countryTitle')}
              hint={t('onboarding.countryHelp', {
                police: country.policePhone,
                currency: country.defaultCurrency,
              })}
            >
              <select
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value as CountryCode)}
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

            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3.5 text-xs text-slate-300">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
              <span>{t('privacy.localOnlyNotice')}</span>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setStep(2)}
                className={primaryBtnClass}
              >
                {t('common.next')}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </section>
        )}

        {step === 2 && (
          <form
            onSubmit={handleSaveVehicleAndContinue}
            className={`${cardClass} space-y-4`}
          >
            <div className="space-y-1">
              <h1 className="text-lg font-semibold">
                {t('onboarding.vehicleTitle')}
              </h1>
              <p className="text-xs text-slate-400">
                {t('onboarding.vehicleSubtitle', {
                  docTerm: t(country.registrationDocTermKey),
                })}
              </p>
            </div>

            <div>
              <input
                ref={regInputRef}
                type="file"
                accept=".pdf,.txt,image/*"
                onChange={handleRegistrationFile}
                className="hidden"
              />
              <button
                type="button"
                disabled={analyzing}
                onClick={() => regInputRef.current?.click()}
                className={`${secondaryBtnClass} w-full`}
              >
                <FileUp className="h-4 w-4 text-[#60A5FA]" />
                {analyzing
                  ? t('vault.analyzing')
                  : t('onboarding.scanRegistrationBtn', {
                      docTerm: t(country.registrationDocTermKey),
                    })}
              </button>
              {scanMessage && (
                <p className="mt-2 text-xs text-emerald-300">{scanMessage}</p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label={`${t('onboarding.makeLabel')} *`}>
                <input
                  type="text"
                  required
                  placeholder="ex. Audi, Volvo, Toyota..."
                  value={make}
                  onChange={(e) => setMake(e.target.value)}
                  className={inputClass}
                />
              </Field>
              <Field label={`${t('onboarding.modelLabel')} *`}>
                <input
                  type="text"
                  required
                  placeholder="ex. Q4 e-tron, XC60..."
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className={inputClass}
                />
              </Field>
              <Field label={t('onboarding.fuelLabel')}>
                <select
                  value={fuelType}
                  onChange={(e) => setFuelType(e.target.value as FuelType)}
                  className={selectClass}
                >
                  {FUEL_TYPES.map((ft) => (
                    <option key={ft} value={ft}>
                      {t(`fuel.${ft}`)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t('onboarding.mileageLabel')}>
                <input
                  type="number"
                  min={0}
                  value={mileage}
                  onChange={(e) => setMileage(e.target.value)}
                  className={inputClass}
                />
              </Field>
              <Field label={t('onboarding.plateLabel')}>
                <input
                  type="text"
                  placeholder="ex. VD 123456"
                  value={plateNumber}
                  onChange={(e) => setPlateNumber(e.target.value)}
                  className={inputClass}
                />
              </Field>
              <Field label={t('onboarding.firstRegLabel')}>
                <input
                  type="date"
                  value={firstRegDate}
                  onChange={(e) => setFirstRegDate(e.target.value)}
                  className={inputClass}
                />
              </Field>
              <Field label={t('onboarding.vinLabel')}>
                <input
                  type="text"
                  maxLength={17}
                  value={vin}
                  onChange={(e) => setVin(e.target.value.toUpperCase())}
                  className={`${inputClass} font-mono`}
                />
              </Field>
              <Field label={t('onboarding.nicknameLabel')}>
                <input
                  type="text"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  className={inputClass}
                />
              </Field>
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className={secondaryBtnClass}
              >
                <ArrowLeft className="h-4 w-4" />
                {t('common.back')}
              </button>
              <button type="submit" className={primaryBtnClass}>
                {t('common.next')}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </form>
        )}

        {step === 3 && (
          <section className={`${cardClass} space-y-5`}>
            <div className="space-y-1">
              <h1 className="text-lg font-semibold">
                {t('onboarding.docsTitle')}
              </h1>
              <p className="text-xs text-slate-400 leading-relaxed">
                {t('onboarding.docsSubtitle')}
              </p>
            </div>

            <input
              ref={contractInputRef}
              type="file"
              accept=".pdf,.txt,image/*"
              onChange={handleContractUpload}
              className="hidden"
            />
            <button
              type="button"
              disabled={analyzing}
              onClick={() => contractInputRef.current?.click()}
              className="flex w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-white/20 bg-white/[0.02] px-6 py-8 text-center hover:border-[#3B82F6] hover:bg-white/[0.04] transition-colors cursor-pointer"
            >
              <FileUp className="h-7 w-7 text-[#60A5FA]" />
              <span className="text-sm font-medium">
                {analyzing ? t('vault.analyzing') : t('vault.uploadCta')}
              </span>
              <span className="text-xs text-slate-400 max-w-sm">
                {t('vault.uploadHint')}
              </span>
            </button>

            {importedDocsCount > 0 && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  {t('onboarding.docsImportedCount', {
                    count: importedDocsCount,
                  })}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className={secondaryBtnClass}
              >
                <ArrowLeft className="h-4 w-4" />
                {t('common.back')}
              </button>
              <button
                type="button"
                onClick={() => setStep(4)}
                className={primaryBtnClass}
              >
                {importedDocsCount > 0 ? t('common.next') : t('common.skip')}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </section>
        )}

        {step === 4 && (
          <section className={`${cardClass} space-y-5`}>
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                <Lock className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-lg font-semibold">
                  {t('onboarding.readyTitle')}
                </h1>
                <p className="text-xs text-slate-400">
                  {t('onboarding.readySubtitle')}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-black/20 p-4 space-y-2 text-xs">
              <div className="flex items-center gap-1.5 font-medium text-slate-200">
                <Sparkles className="h-3.5 w-3.5 text-[#60A5FA]" />
                {t('onboarding.aiModeTitle')}
              </div>
              <p className="text-emerald-300 font-medium">
                {t('onboarding.aiModeRules')}
              </p>
              <p className="text-slate-400">{t('onboarding.aiModeSlmNote')}</p>
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => setStep(3)}
                className={secondaryBtnClass}
              >
                <ArrowLeft className="h-4 w-4" />
                {t('common.back')}
              </button>
              <button
                type="button"
                onClick={handleCompleteOnboarding}
                className={primaryBtnClass}
              >
                {t('onboarding.openGarage')}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </section>
        )}
      </div>

      <ExtractionReviewModal
        open={Boolean(reviewItem)}
        filename={reviewItem?.filename ?? ''}
        envelope={reviewItem?.result.envelope ?? null}
        needsOcr={reviewItem?.result.needsOcr ?? false}
        onStoreOnly={() => setReviewItem(null)}
        onConfirm={async (editedEnvelope) => {
          await updateState(
            (prev) =>
              applyValidatedExtractionToGarage({
                state: prev,
                vehicleId,
                envelope: editedEnvelope,
              }).nextState
          );
          setImportedDocsCount((c) => c + 1);
          setReviewItem(null);
        }}
      />
    </main>
  );
};
