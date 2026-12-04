import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  ChevronDown,
  FileUp,
  Lock,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useGarage } from '../../app/GarageProvider';
import {
  COUNTRY_PROFILES,
  getCountryProfile,
} from '../../domain/presets/countries';
import { getInsurerPresetsForCountry } from '../../domain/presets/insurers';
import { getLenderPresetsForCountry } from '../../domain/presets/lenders';
import {
  getModelsForMake,
  getVehicleMakePresets,
} from '../../domain/presets/vehicles';
import type {
  CountryCode,
  FuelType,
  Vehicle,
  VehicleRegistrationExtraction,
} from '../../domain/schemas';
import {
  DocumentSecurityError,
  applyValidatedExtractionToGarage,
} from '../../intelligence';
import { BrandBadge } from '../../shared/components/BrandBadge';
import { RegistrationNomenclatureGuide } from '../../shared/components/RegistrationNomenclatureGuide';
import {
  Field,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
  selectClass,
} from '../../shared/components/FormPrimitives';
import { createId, todayIsoDate } from '../../shared/utils/format';
import {
  DOCUMENT_IMPORT_ACCEPT,
  getSecurityRejectionI18nKey,
  ingestAndAnalyzeFile,
  reanalyzeExtractedText,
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
  const [vehicleType, setVehicleType] = useState('');
  const [nickname, setNickname] = useState('');
  const [fuelType, setFuelType] = useState<FuelType>('petrol');
  const [plateNumber, setPlateNumber] = useState('');
  const [vin, setVin] = useState('');
  const [mileage, setMileage] = useState('0');
  const [firstRegDate, setFirstRegDate] = useState('');
  const [lastInspectionDate, setLastInspectionDate] = useState('');
  const [year, setYear] = useState('');
  const [color, setColor] = useState('');
  const [registrationSerial, setRegistrationSerial] = useState('');
  const [powerKw, setPowerKw] = useState('');
  const [displacementCc, setDisplacementCc] = useState('');
  const [grossWeightKg, setGrossWeightKg] = useState('');
  const [seatsCount, setSeatsCount] = useState('');
  const [registrationDocId, setRegistrationDocId] = useState<string | null>(
    null
  );
  const [showOptional, setShowOptional] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const [scanMessageTone, setScanMessageTone] = useState<
    'success' | 'warning' | 'error'
  >('success');
  const [scanStage, setScanStage] = useState<string | null>(null);
  const [scanRawText, setScanRawText] = useState<string | null>(null);
  const [uploadSecurityError, setUploadSecurityError] = useState<string | null>(
    null
  );
  const [analyzing, setAnalyzing] = useState(false);

  const [importedDocsCount, setImportedDocsCount] = useState(0);
  const [reviewItem, setReviewItem] = useState<{
    filename: string;
    result: IngestedDocumentResult;
  } | null>(null);

  const regInputRef = useRef<HTMLInputElement>(null);
  const regCameraInputRef = useRef<HTMLInputElement>(null);
  const contractInputRef = useRef<HTMLInputElement>(null);

  const country = getCountryProfile(countryCode);
  const preloadedInsurersCount = getInsurerPresetsForCountry(countryCode).length;
  const preloadedLendersCount = getLenderPresetsForCountry(countryCode).length;
  const vehicleMakePresets = getVehicleMakePresets();
  const suggestedModels = getModelsForMake(make);

  const formatStageLabel = (stage: string | null): string => {
    if (!stage) return t('vault.analyzing');
    if (stage === 'pdf') return t('vault.stagePdf');
    if (stage.startsWith('ocr:')) {
      return t('vault.stageOcr', { step: stage.slice(4) });
    }
    if (stage === 'rules') return t('vault.stageRules');
    return t('vault.analyzing');
  };

  const handleRegistrationFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAnalyzing(true);
    setScanStage('pdf');
    setScanMessage(null);
    setScanRawText(null);
    try {
      const res = await ingestAndAnalyzeFile({
        file,
        vehicleId,
        vault,
        hintKind: 'vehicle_registration',
        countryCode,
        onProgress: (stage) => setScanStage(stage),
      });
      setRegistrationDocId(res.meta.id);
      const rawOcr =
        res.ocrResult?.pages
          .map((pg) => pg.rawText.trim())
          .filter(Boolean)
          .join('\n\n') ?? '';
      setScanRawText(rawOcr);
      await updateState((prev) => ({
        ...prev,
        vaultDocuments: [res.meta, ...prev.vaultDocuments],
      }));
      if (res.envelope?.detectedKind === 'vehicle_registration') {
        const p = res.envelope.payload as VehicleRegistrationExtraction;
        let filledCount = 0;
        let hasTechnicalField = false;

        if (p.make.value) {
          setMake(p.make.value);
          filledCount += 1;
        }
        if (p.model.value) {
          setModel(p.model.value);
          filledCount += 1;
        }
        if (p.vehicleType.value) {
          setVehicleType(p.vehicleType.value);
          filledCount += 1;
          hasTechnicalField = true;
        }
        if (p.plateNumber.value) {
          setPlateNumber(p.plateNumber.value);
          filledCount += 1;
        }
        if (p.vin.value) {
          setVin(p.vin.value);
          filledCount += 1;
          hasTechnicalField = true;
        }
        if (p.fuelType.value) {
          setFuelType(p.fuelType.value);
          filledCount += 1;
          hasTechnicalField = true;
        }
        if (p.firstRegistrationDate.value) {
          setFirstRegDate(p.firstRegistrationDate.value);
          const yr = p.firstRegistrationDate.value.slice(0, 4);
          if (/^\d{4}$/.test(yr)) setYear(yr);
          filledCount += 1;
          hasTechnicalField = true;
        }
        if (p.lastInspectionDate.value) {
          setLastInspectionDate(p.lastInspectionDate.value);
          filledCount += 1;
          hasTechnicalField = true;
        }
        if (p.color.value) {
          setColor(p.color.value);
          filledCount += 1;
          hasTechnicalField = true;
        }
        if (p.registrationSerial.value) {
          setRegistrationSerial(p.registrationSerial.value);
          filledCount += 1;
          hasTechnicalField = true;
        }
        if (p.powerKw.value !== null) {
          setPowerKw(String(p.powerKw.value));
          filledCount += 1;
          hasTechnicalField = true;
        }
        if (p.displacementCc.value !== null) {
          setDisplacementCc(String(p.displacementCc.value));
          filledCount += 1;
          hasTechnicalField = true;
        }
        if (p.grossWeightKg.value !== null) {
          setGrossWeightKg(String(p.grossWeightKg.value));
          filledCount += 1;
          hasTechnicalField = true;
        }
        if (p.seatsCount.value !== null) {
          setSeatsCount(String(p.seatsCount.value));
          filledCount += 1;
          hasTechnicalField = true;
        }

        if (hasTechnicalField) {
          setShowOptional(true);
        }

        if (filledCount > 0) {
          setScanMessageTone('success');
          setScanMessage(
            t('onboarding.scanSuccessFields', { count: filledCount })
          );
        } else {
          setScanMessageTone('warning');
          setScanMessage(t('onboarding.scanLowText'));
        }
      } else {
        setScanMessageTone('warning');
        setScanMessage(t('onboarding.scanLowText'));
      }
    } catch (err) {
      if (err instanceof DocumentSecurityError) {
        setScanMessageTone('error');
        setScanMessage(t(getSecurityRejectionI18nKey(err.reasonCode)));
      }
    } finally {
      setAnalyzing(false);
      setScanStage(null);
    }
  };

  const handleSaveVehicleAndContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!make.trim() || !model.trim()) return;
    const nowIso = new Date().toISOString();
    const kmNum = Math.max(0, Number.parseInt(mileage || '0', 10) || 0);
    const cleanVin = vin.trim().toUpperCase();
    const parsedYear = year.trim() ? Number.parseInt(year.trim(), 10) : undefined;
    const parsedPowerKw = powerKw.trim()
      ? Number.parseFloat(powerKw.trim().replace(',', '.'))
      : undefined;
    const parsedDispCc = displacementCc.trim()
      ? Number.parseInt(displacementCc.trim(), 10)
      : undefined;
    const parsedGrossWeight = grossWeightKg.trim()
      ? Number.parseInt(grossWeightKg.trim(), 10)
      : undefined;
    const parsedSeats = seatsCount.trim()
      ? Number.parseInt(seatsCount.trim(), 10)
      : undefined;

    const newVehicle: Vehicle = {
      id: vehicleId,
      nickname: nickname.trim() || undefined,
      make: make.trim(),
      model: model.trim(),
      vehicleType: vehicleType.trim() || undefined,
      year:
        parsedYear !== undefined &&
        Number.isFinite(parsedYear) &&
        parsedYear >= 1900 &&
        parsedYear <= 2100
          ? parsedYear
          : undefined,
      color: color.trim() || undefined,
      fuelType,
      plateNumber: plateNumber.trim() || undefined,
      vin: /^[A-HJ-NPR-Z0-9]{17}$/.test(cleanVin) ? cleanVin : undefined,
      registrationSerial: registrationSerial.trim() || undefined,
      firstRegistrationDate: /^\d{4}-\d{2}-\d{2}$/.test(firstRegDate)
        ? firstRegDate
        : undefined,
      lastInspectionDate: /^\d{4}-\d{2}-\d{2}$/.test(lastInspectionDate)
        ? lastInspectionDate
        : undefined,
      powerKw:
        parsedPowerKw !== undefined &&
        Number.isFinite(parsedPowerKw) &&
        parsedPowerKw >= 0
          ? parsedPowerKw
          : undefined,
      displacementCc:
        parsedDispCc !== undefined &&
        Number.isFinite(parsedDispCc) &&
        parsedDispCc >= 0
          ? parsedDispCc
          : undefined,
      grossWeightKg:
        parsedGrossWeight !== undefined &&
        Number.isFinite(parsedGrossWeight) &&
        parsedGrossWeight >= 0
          ? parsedGrossWeight
          : undefined,
      seatsCount:
        parsedSeats !== undefined &&
        Number.isFinite(parsedSeats) &&
        parsedSeats >= 1 &&
        parsedSeats <= 99
          ? parsedSeats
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
      vaultDocuments: registrationDocId
        ? prev.vaultDocuments.map((doc) =>
            doc.id === registrationDocId
              ? {
                  ...doc,
                  kind: 'vehicle_registration' as const,
                  extractionStatus: 'validated' as const,
                  linkedEntityIds: doc.linkedEntityIds.includes(vehicleId)
                    ? doc.linkedEntityIds
                    : [...doc.linkedEntityIds, vehicleId],
                  updatedAt: nowIso,
                }
              : doc
          )
        : prev.vaultDocuments,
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
    setUploadSecurityError(null);
    try {
      const result = await ingestAndAnalyzeFile({
        file,
        vehicleId,
        vault,
        countryCode,
        knownPlateNumber: plateNumber.trim() || undefined,
      });
      await updateState((prev) => ({
        ...prev,
        vaultDocuments: [result.meta, ...prev.vaultDocuments],
      }));
      if (result.envelope) {
        setReviewItem({ filename: file.name, result });
      }
    } catch (err) {
      if (err instanceof DocumentSecurityError) {
        setUploadSecurityError(t(getSecurityRejectionI18nKey(err.reasonCode)));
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
    <div className="min-h-dvh w-full bg-[#05070B] flex justify-center">
      <div className="flex min-h-dvh w-full max-w-[430px] flex-col bg-[#080B12] text-[#F3F5F8] sm:border-x sm:border-white/[0.08]">
        {/* Top slim progress hairline */}
        <div className="safe-top">
          <div className="h-[2px] w-full bg-white/[0.08]">
            <div
              className="h-full bg-[#2F6BFF] transition-all duration-300"
              style={{ width: `${(step / 4) * 100}%` }}
            />
          </div>
          <header className="flex h-12 items-center justify-between px-4 border-b border-white/[0.07]">
            <div className="flex items-center gap-2">
              {step > 1 && (
                <button
                  type="button"
                  onClick={() => setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4) : 1))}
                  aria-label={t('common.back')}
                  className="-ml-1.5 rounded-[4px] p-1.5 text-slate-400 hover:text-white cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
              )}
              <span className="font-display text-sm font-semibold tracking-tight">
                {t('app.name')}
              </span>
            </div>
            <span className="font-mono text-[11px] text-slate-500">
              {step}/4
            </span>
          </header>
        </div>

        {/* Step 1: Country & Privacy */}
        {step === 1 && (
          <div className="flex flex-1 flex-col justify-between p-5 safe-bottom">
            <div className="space-y-7 pt-4">
              <div className="space-y-2">
                <h1 className="font-display text-2xl font-semibold tracking-tight">
                  {t('onboarding.welcomeTitle')}
                </h1>
                <p className="text-sm text-slate-400 leading-relaxed">
                  {t('onboarding.welcomeSubtitle')}
                </p>
              </div>

              <Field
                label={t('onboarding.countryTitle')}
                hint={
                  preloadedInsurersCount > 0 || preloadedLendersCount > 0
                    ? t('onboarding.countryHelpWithInsurers', {
                        police: country.policePhone,
                        currency: country.defaultCurrency,
                        insurers: preloadedInsurersCount,
                        lenders: preloadedLendersCount,
                      })
                    : t('onboarding.countryHelp', {
                        police: country.policePhone,
                        currency: country.defaultCurrency,
                      })
                }
              >
                <select
                  value={countryCode}
                  onChange={(e) =>
                    setCountryCode(e.target.value as CountryCode)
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
            </div>

            <div className="space-y-4 pt-6">
              <div className="flex items-start gap-2 border-l-2 border-emerald-500/70 pl-3 text-[11px] text-slate-400 leading-relaxed">
                <Lock className="h-3.5 w-3.5 shrink-0 text-emerald-400 mt-0.5" />
                <span>{t('privacy.localOnlyNotice')}</span>
              </div>

              <button
                type="button"
                onClick={() => setStep(2)}
                className={`${primaryBtnClass} w-full`}
              >
                {t('common.next')}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* Step 2: Register Vehicle */}
        {step === 2 && (
          <form
            onSubmit={handleSaveVehicleAndContinue}
            className="flex flex-1 flex-col justify-between p-5 safe-bottom"
          >
            <div className="space-y-5 pt-2">
              <h1 className="font-display text-xl font-semibold tracking-tight">
                {t('onboarding.vehicleTitle')}
              </h1>

              <div className="space-y-2">
                <div className="text-[11px] font-medium text-slate-400">
                  {t('onboarding.scanRegistrationTitle', {
                    docTerm: t(country.registrationDocTermKey),
                  })}
                </div>
                <input
                  ref={regCameraInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  onChange={handleRegistrationFile}
                  className="hidden"
                />
                <input
                  ref={regInputRef}
                  type="file"
                  accept={DOCUMENT_IMPORT_ACCEPT}
                  onChange={handleRegistrationFile}
                  className="hidden"
                />
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={analyzing}
                    onClick={() => regCameraInputRef.current?.click()}
                    className={`${secondaryBtnClass} w-full text-xs`}
                  >
                    <Camera className="h-3.5 w-3.5 shrink-0 text-[#2F6BFF]" />
                    <span className="truncate">
                      {t('onboarding.scanRegistrationPhotoBtn')}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={analyzing}
                    onClick={() => regInputRef.current?.click()}
                    className={`${secondaryBtnClass} w-full text-xs`}
                  >
                    <FileUp className="h-3.5 w-3.5 shrink-0 text-[#2F6BFF]" />
                    <span className="truncate">
                      {t('onboarding.scanRegistrationFileBtn')}
                    </span>
                  </button>
                </div>
                {analyzing && (
                  <p
                    role="status"
                    className="rounded-[4px] border border-[#2F6BFF]/35 bg-[#2F6BFF]/10 px-2.5 py-1.5 text-[11px] text-blue-200"
                  >
                    {formatStageLabel(scanStage)}
                  </p>
                )}
                {scanMessage && (
                  <p
                    role={scanMessageTone === 'error' ? 'alert' : 'status'}
                    className={`text-xs ${
                      scanMessageTone === 'error'
                        ? 'text-rose-400'
                        : scanMessageTone === 'warning'
                          ? 'text-amber-300'
                          : 'text-emerald-400'
                    }`}
                  >
                    {scanMessage}
                  </p>
                )}
                {scanRawText !== null && (
                  <details className="rounded-[4px] border border-white/[0.08] bg-[#0A0E16] px-2.5 py-1.5 text-xs">
                    <summary className="cursor-pointer select-none text-[11px] font-medium text-slate-400">
                      {t('vault.review.rawTextToggle')}
                    </summary>
                    <pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap break-words font-mono text-[10px] leading-relaxed text-slate-300">
                      {scanRawText || t('vault.review.rawTextEmpty')}
                    </pre>
                  </details>
                )}
                <RegistrationNomenclatureGuide countryCode={countryCode} />
              </div>

              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <Field label={`${t('onboarding.makeLabel')} *`}>
                    <div className="flex items-center gap-2">
                      <BrandBadge kind="vehicle" name={make} size="sm" />
                      <input
                        type="text"
                        required
                        list="onboarding-vehicle-makes"
                        value={make}
                        onChange={(e) => setMake(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <datalist id="onboarding-vehicle-makes">
                      {vehicleMakePresets.map((item) => (
                        <option key={item.make} value={item.make} />
                      ))}
                    </datalist>
                  </Field>
                  <Field label={`${t('onboarding.modelLabel')} *`}>
                    <input
                      type="text"
                      required
                      list="onboarding-vehicle-models"
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      className={inputClass}
                    />
                    <datalist id="onboarding-vehicle-models">
                      {suggestedModels.map((m) => (
                        <option key={m} value={m} />
                      ))}
                    </datalist>
                  </Field>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <Field label={t('onboarding.plateLabel')}>
                    <input
                      type="text"
                      value={plateNumber}
                      onChange={(e) => setPlateNumber(e.target.value)}
                      className={inputClass}
                    />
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
                </div>

                <button
                  type="button"
                  onClick={() => setShowOptional((v) => !v)}
                  className="flex items-center gap-1.5 pt-1 text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${
                      showOptional ? 'rotate-180' : ''
                    }`}
                  />
                  {t('common.moreOptions')}
                </button>

                {showOptional && (
                  <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-white/[0.07]">
                    <Field label={t('vehicle.typeLabel')}>
                      <input
                        type="text"
                        maxLength={120}
                        value={vehicleType}
                        onChange={(e) => setVehicleType(e.target.value)}
                        className={inputClass}
                      />
                    </Field>
                    <Field label={t('onboarding.fuelLabel')}>
                      <select
                        value={fuelType}
                        onChange={(e) =>
                          setFuelType(e.target.value as FuelType)
                        }
                        className={selectClass}
                      >
                        {FUEL_TYPES.map((ft) => (
                          <option key={ft} value={ft}>
                            {t(`fuel.${ft}`)}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label={t('onboarding.firstRegLabel')}>
                      <input
                        type="date"
                        value={firstRegDate}
                        onChange={(e) => {
                          setFirstRegDate(e.target.value);
                          if (!year && /^\d{4}/.test(e.target.value)) {
                            setYear(e.target.value.slice(0, 4));
                          }
                        }}
                        className={inputClass}
                      />
                    </Field>
                    <Field label={t('vehicle.inspectionDateLabel')}>
                      <input
                        type="date"
                        value={lastInspectionDate}
                        onChange={(e) => setLastInspectionDate(e.target.value)}
                        className={inputClass}
                      />
                    </Field>
                    <Field label={t('vehicle.colorLabel')}>
                      <input
                        type="text"
                        maxLength={80}
                        value={color}
                        onChange={(e) => setColor(e.target.value)}
                        className={inputClass}
                      />
                    </Field>
                    <Field label={t('vehicle.yearLabel')}>
                      <input
                        type="number"
                        min={1900}
                        max={2100}
                        value={year}
                        onChange={(e) => setYear(e.target.value)}
                        className={inputClass}
                      />
                    </Field>
                    <div className="col-span-2">
                      <Field label={t('onboarding.vinLabel')}>
                        <input
                          type="text"
                          maxLength={17}
                          value={vin}
                          onChange={(e) =>
                            setVin(e.target.value.toUpperCase())
                          }
                          className={`${inputClass} font-mono uppercase`}
                        />
                      </Field>
                    </div>
                    <Field label={t('vehicle.displacementCcLabel')}>
                      <input
                        type="number"
                        min={0}
                        value={displacementCc}
                        onChange={(e) => setDisplacementCc(e.target.value)}
                        className={inputClass}
                      />
                    </Field>
                    <Field label={t('vehicle.powerKwLabel')}>
                      <input
                        type="number"
                        min={0}
                        step="0.1"
                        value={powerKw}
                        onChange={(e) => setPowerKw(e.target.value)}
                        className={inputClass}
                      />
                    </Field>
                    <Field label={t('vehicle.grossWeightLabel')}>
                      <input
                        type="number"
                        min={0}
                        value={grossWeightKg}
                        onChange={(e) => setGrossWeightKg(e.target.value)}
                        className={inputClass}
                      />
                    </Field>
                    <Field label={t('vehicle.seatsLabel')}>
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={seatsCount}
                        onChange={(e) => setSeatsCount(e.target.value)}
                        className={inputClass}
                      />
                    </Field>
                    <Field label={t('vehicle.registrationSerialLabel')}>
                      <input
                        type="text"
                        maxLength={64}
                        value={registrationSerial}
                        onChange={(e) => setRegistrationSerial(e.target.value)}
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
                )}
              </div>
            </div>

            <div className="pt-6">
              <button type="submit" className={`${primaryBtnClass} w-full`}>
                {t('common.next')}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </form>
        )}

        {/* Step 3: Initial Contract Import */}
        {step === 3 && (
          <div className="flex flex-1 flex-col justify-between p-5 safe-bottom">
            <div className="space-y-5 pt-2">
              <div className="space-y-1.5">
                <h1 className="font-display text-xl font-semibold tracking-tight">
                  {t('onboarding.docsTitle')}
                </h1>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {t('onboarding.docsSubtitle')}
                </p>
              </div>

              <input
                ref={contractInputRef}
                type="file"
                accept={DOCUMENT_IMPORT_ACCEPT}
                onChange={handleContractUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={analyzing}
                onClick={() => contractInputRef.current?.click()}
                className="flex w-full flex-col items-center justify-center gap-2 rounded-[6px] border border-dashed border-white/[0.18] bg-[#0C1018] px-4 py-10 text-center active:bg-white/[0.04] transition-colors cursor-pointer"
              >
                <FileUp className="h-6 w-6 text-[#2F6BFF]" />
                <span className="text-sm font-medium">
                  {analyzing ? t('vault.analyzing') : t('vault.uploadCta')}
                </span>
              </button>

              {uploadSecurityError && (
                <div
                  role="alert"
                  className="rounded-[4px] border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
                >
                  {uploadSecurityError}
                </div>
              )}

              {importedDocsCount > 0 && (
                <div className="flex items-center gap-2 border-l-2 border-emerald-500 pl-3 text-xs text-emerald-300">
                  <Check className="h-4 w-4 shrink-0" />
                  <span>
                    {t('onboarding.docsImportedCount', {
                      count: importedDocsCount,
                    })}
                  </span>
                </div>
              )}
            </div>

            <div className="pt-6">
              <button
                type="button"
                onClick={() => setStep(4)}
                className={`${primaryBtnClass} w-full`}
              >
                {importedDocsCount > 0 ? t('common.next') : t('common.skip')}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* Step 4: Ready */}
        {step === 4 && (
          <div className="flex flex-1 flex-col justify-between p-5 safe-bottom">
            <div className="space-y-6 pt-6">
              <div className="space-y-2">
                <h1 className="font-display text-2xl font-semibold tracking-tight">
                  {t('onboarding.readyTitle')}
                </h1>
                <p className="text-sm text-slate-400 leading-relaxed">
                  {t('onboarding.readySubtitle')}
                </p>
              </div>

              <div className="divide-y divide-white/[0.08] border-y border-white/[0.08] text-xs">
                <div className="py-3 flex items-center justify-between">
                  <span className="text-slate-400">
                    {t('onboarding.aiModeTitle')}
                  </span>
                  <span className="font-medium text-emerald-400">Local</span>
                </div>
                <div className="py-3 text-slate-400 leading-relaxed">
                  {t('onboarding.aiModeRules')}
                </div>
              </div>
            </div>

            <div className="pt-6">
              <button
                type="button"
                onClick={handleCompleteOnboarding}
                className={`${primaryBtnClass} w-full`}
              >
                {t('onboarding.openGarage')}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      <ExtractionReviewModal
        open={Boolean(reviewItem)}
        filename={reviewItem?.filename ?? ''}
        envelope={reviewItem?.result.envelope ?? null}
        ocrResult={reviewItem?.result.ocrResult ?? null}
        needsOcr={reviewItem?.result.needsOcr ?? false}
        countryCode={countryCode}
        onChangeKind={async (kind) => {
          if (!reviewItem?.result.ocrResult) return;
          const nextEnvelope = await reanalyzeExtractedText({
            documentId: reviewItem.result.meta.id,
            ocrResult: reviewItem.result.ocrResult,
            kind,
            countryCode,
            filename: reviewItem.filename,
          });
          setReviewItem((curr) =>
            curr
              ? {
                  ...curr,
                  result: {
                    ...curr.result,
                    meta: { ...curr.result.meta, kind },
                    envelope: nextEnvelope,
                  },
                }
              : null
          );
        }}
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
    </div>
  );
};
