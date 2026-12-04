import React, { useEffect, useRef, useState } from 'react';
import { Camera, ChevronDown, ChevronUp, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useGarage } from '../../app/GarageProvider';
import { ensureMountedTireBaseline } from '../../domain/engines';
import {
  getModelsForMake,
  getVehicleMakePresets,
} from '../../domain/presets/vehicles';
import {
  VehicleSchema,
  VIN_REGEX,
  type FuelType,
  type Vehicle,
} from '../../domain/schemas';
import {
  Field,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
  selectClass,
} from '../../shared/components/FormPrimitives';
import { Modal } from '../../shared/components/Modal';
import { createId, todayIsoDate } from '../../shared/utils/format';
import {
  VEHICLE_PHOTO_ACCEPT,
  useVehiclePhotoActions,
  useVehiclePhotoUrl,
} from './vehiclePhoto';

interface VehicleEditModalProps {
  vehicle: Vehicle | null;
  onClose: () => void;
}

const FUEL_OPTIONS: FuelType[] = [
  'petrol',
  'diesel',
  'hybrid',
  'phev',
  'ev',
  'lpg',
  'hydrogen',
  'other',
];

function parseOptionalInt(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function parseOptionalNumber(raw: string): number | undefined {
  const trimmed = raw.trim().replace(',', '.');
  if (!trimmed) return undefined;
  const parsed = Number.parseFloat(trimmed);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export const VehicleEditModal: React.FC<VehicleEditModalProps> = ({
  vehicle,
  onClose,
}) => {
  const { t } = useTranslation();
  const { state, vault, updateState, showToast } = useGarage();

  const [nickname, setNickname] = useState('');
  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [plateNumber, setPlateNumber] = useState('');
  const [fuelType, setFuelType] = useState<FuelType>('petrol');
  const [mileageKm, setMileageKm] = useState('0');

  const [showTechnical, setShowTechnical] = useState(false);
  const [vehicleType, setVehicleType] = useState('');
  const [trim, setTrim] = useState('');
  const [year, setYear] = useState('');
  const [color, setColor] = useState('');
  const [firstRegistrationDate, setFirstRegistrationDate] = useState('');
  const [lastInspectionDate, setLastInspectionDate] = useState('');
  const [vin, setVin] = useState('');
  const [registrationSerial, setRegistrationSerial] = useState('');
  const [powerKw, setPowerKw] = useState('');
  const [displacementCc, setDisplacementCc] = useState('');
  const [grossWeightKg, setGrossWeightKg] = useState('');
  const [seatsCount, setSeatsCount] = useState('');
  const [oilSpec, setOilSpec] = useState('');
  const [tirePressureNote, setTirePressureNote] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const liveVehicle = vehicle
    ? (state.vehicles.find((v) => v.id === vehicle.id) ?? vehicle)
    : null;
  const photoUrl = useVehiclePhotoUrl(liveVehicle?.photoDocId);
  const { uploadVehiclePhoto, removeVehiclePhoto } = useVehiclePhotoActions();

  useEffect(() => {
    if (!vehicle) return;
    setNickname(vehicle.nickname ?? '');
    setMake(vehicle.make);
    setModel(vehicle.model);
    setPlateNumber(vehicle.plateNumber ?? '');
    setFuelType(vehicle.fuelType);
    setMileageKm(String(vehicle.currentMileageKm));

    setVehicleType(vehicle.vehicleType ?? '');
    setTrim(vehicle.trim ?? '');
    setYear(vehicle.year !== undefined ? String(vehicle.year) : '');
    setColor(vehicle.color ?? '');
    setFirstRegistrationDate(vehicle.firstRegistrationDate ?? '');
    setLastInspectionDate(vehicle.lastInspectionDate ?? '');
    setVin(vehicle.vin ?? '');
    setRegistrationSerial(vehicle.registrationSerial ?? '');
    setPowerKw(vehicle.powerKw !== undefined ? String(vehicle.powerKw) : '');
    setDisplacementCc(
      vehicle.displacementCc !== undefined ? String(vehicle.displacementCc) : ''
    );
    setGrossWeightKg(
      vehicle.grossWeightKg !== undefined ? String(vehicle.grossWeightKg) : ''
    );
    setSeatsCount(
      vehicle.seatsCount !== undefined ? String(vehicle.seatsCount) : ''
    );
    setOilSpec(vehicle.oilSpec ?? '');
    setTirePressureNote(vehicle.tirePressureNote ?? '');

    setShowTechnical(false);
    setError(null);
    setConfirmDelete(false);
  }, [vehicle]);

  if (!vehicle) return null;

  const canDelete = state.vehicles.length > 1;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const normalizedVin = vin.trim().toUpperCase();
    if (normalizedVin && !VIN_REGEX.test(normalizedVin)) {
      setShowTechnical(true);
      setError(t('vehicle.invalidVinError'));
      return;
    }

    const parsedKm = Math.max(0, Number.parseInt(mileageKm || '0', 10) || 0);
    const nowIso = new Date().toISOString();
    const today = todayIsoDate();
    const mileageChanged = parsedKm !== vehicle.currentMileageKm;

    const candidate: Vehicle = {
      ...(liveVehicle ?? vehicle),
      nickname: nickname.trim() || undefined,
      make: make.trim(),
      model: model.trim(),
      vehicleType: vehicleType.trim() || undefined,
      trim: trim.trim() || undefined,
      year: parseOptionalInt(year),
      color: color.trim() || undefined,
      fuelType,
      plateNumber: plateNumber.trim() || undefined,
      vin: normalizedVin || undefined,
      registrationSerial: registrationSerial.trim() || undefined,
      firstRegistrationDate: firstRegistrationDate.trim() || undefined,
      lastInspectionDate: lastInspectionDate.trim() || undefined,
      currentMileageKm: parsedKm,
      lastMileageDate: mileageChanged ? today : vehicle.lastMileageDate,
      powerKw: parseOptionalNumber(powerKw),
      displacementCc: parseOptionalInt(displacementCc),
      grossWeightKg: parseOptionalInt(grossWeightKg),
      seatsCount: parseOptionalInt(seatsCount),
      oilSpec: oilSpec.trim() || undefined,
      tirePressureNote: tirePressureNote.trim() || undefined,
      updatedAt: nowIso,
    };

    const parsed = VehicleSchema.safeParse(candidate);
    if (!parsed.success) {
      setError(t('vehicle.validationError'));
      return;
    }

    await updateState((prev) => ({
      ...prev,
      tireSets: mileageChanged
        ? ensureMountedTireBaseline({
            tireSets: prev.tireSets,
            tireChanges: prev.tireChanges,
            vehicleId: vehicle.id,
            previousVehicleMileageKm: vehicle.currentMileageKm,
          })
        : prev.tireSets,
      vehicles: prev.vehicles.map((v) =>
        v.id === vehicle.id ? parsed.data : v
      ),
      mileageHistory: mileageChanged
        ? [
            ...prev.mileageHistory,
            {
              id: createId('km'),
              vehicleId: vehicle.id,
              date: today,
              odometerKm: parsedKm,
              source: 'manual',
            },
          ]
        : prev.mileageHistory,
    }));

    showToast(t('vehicle.updatedToast'));
    onClose();
  };

  const handleDelete = async () => {
    if (!canDelete) return;
    const docsToDelete = state.vaultDocuments.filter(
      (d) => d.vehicleId === vehicle.id
    );
    for (const doc of docsToDelete) {
      await vault.deleteDocument(doc.id);
    }
    const activePhotoId = liveVehicle?.photoDocId ?? vehicle.photoDocId;
    if (activePhotoId) {
      await vault.deleteDocument(activePhotoId).catch(() => undefined);
    }

    const remaining = state.vehicles.filter((v) => v.id !== vehicle.id);
    const nextActiveId =
      state.settings.activeVehicleId === vehicle.id
        ? (remaining[0]?.id ?? null)
        : state.settings.activeVehicleId;

    await updateState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        activeVehicleId: nextActiveId,
      },
      vehicles: prev.vehicles.filter((v) => v.id !== vehicle.id),
      mileageHistory: prev.mileageHistory.filter(
        (m) => m.vehicleId !== vehicle.id
      ),
      insurancePolicies: prev.insurancePolicies.filter(
        (p) => p.vehicleId !== vehicle.id
      ),
      warranties: prev.warranties.filter((w) => w.vehicleId !== vehicle.id),
      financingContracts: prev.financingContracts.filter(
        (c) => c.vehicleId !== vehicle.id
      ),
      maintenanceEntries: prev.maintenanceEntries.filter(
        (m) => m.vehicleId !== vehicle.id
      ),
      maintenanceSchedules: prev.maintenanceSchedules.filter(
        (s) => s.vehicleId !== vehicle.id
      ),
      tireSets: prev.tireSets.filter((s) => s.vehicleId !== vehicle.id),
      tireChanges: prev.tireChanges.filter((c) => c.vehicleId !== vehicle.id),
      plannedTireChanges: prev.plannedTireChanges.filter(
        (p) => p.vehicleId !== vehicle.id
      ),
      accessories: prev.accessories.filter((a) => a.vehicleId !== vehicle.id),
      vaultDocuments: prev.vaultDocuments.filter(
        (d) => d.vehicleId !== vehicle.id
      ),
    }));

    showToast(t('vehicle.deletedToast'));
    onClose();
  };

  const handleModalPhotoSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !liveVehicle) return;
    setError(null);
    const result = await uploadVehiclePhoto(liveVehicle, file);
    if (!result.ok) {
      setError(
        result.reason === 'too_large'
          ? t('vehicle.photoTooLarge')
          : t('vehicle.photoInvalidFormat')
      );
      return;
    }
    showToast(t('vehicle.photoUpdatedToast'));
  };

  return (
    <Modal open={Boolean(vehicle)} title={t('vehicle.editTitle')} onClose={onClose}>
      <form onSubmit={handleSave} className="space-y-3">
        {/* Vehicle Photo Row */}
        <div className="flex items-center gap-3 rounded-[6px] border border-white/[0.09] bg-[#0C1018] p-2.5">
          <input
            ref={photoInputRef}
            type="file"
            accept={VEHICLE_PHOTO_ACCEPT}
            aria-label={t('vehicle.photoLabel')}
            onChange={handleModalPhotoSelected}
            className="hidden"
          />
          {photoUrl ? (
            <img
              src={photoUrl}
              alt={nickname || `${make} ${model}`}
              className="h-14 w-20 shrink-0 rounded-[4px] object-cover border border-white/[0.1]"
            />
          ) : (
            <div className="flex h-14 w-20 shrink-0 items-center justify-center rounded-[4px] border border-dashed border-white/[0.14] bg-[#121826]">
              <Camera className="h-4 w-4 text-slate-500" />
            </div>
          )}
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="text-[11px] text-slate-400">
              {t('vehicle.photoHint')}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                className="rounded-[4px] border border-white/[0.14] bg-[#121826] px-2.5 py-1 text-[11px] font-medium text-slate-100 cursor-pointer"
              >
                {photoUrl
                  ? t('vehicle.photoChangeBtn')
                  : t('vehicle.photoAddBtn')}
              </button>
              {photoUrl && liveVehicle && (
                <button
                  type="button"
                  onClick={async () => {
                    await removeVehiclePhoto(liveVehicle);
                    showToast(t('vehicle.photoRemovedToast'));
                  }}
                  className="rounded-[4px] border border-rose-500/35 px-2.5 py-1 text-[11px] font-medium text-rose-300 cursor-pointer"
                >
                  {t('vehicle.photoRemoveBtn')}
                </button>
              )}
            </div>
          </div>
        </div>

        <Field label={t('onboarding.nicknameLabel')}>
          <input
            type="text"
            maxLength={80}
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            className={inputClass}
          />
        </Field>

        <div className="grid grid-cols-2 gap-2.5">
          <Field label={`${t('onboarding.makeLabel')} *`}>
            <input
              type="text"
              required
              list="edit-vehicle-makes"
              maxLength={80}
              value={make}
              onChange={(e) => setMake(e.target.value)}
              className={inputClass}
            />
            <datalist id="edit-vehicle-makes">
              {getVehicleMakePresets().map((item) => (
                <option key={item.make} value={item.make} />
              ))}
            </datalist>
          </Field>
          <Field label={`${t('onboarding.modelLabel')} *`}>
            <input
              type="text"
              required
              list="edit-vehicle-models"
              maxLength={120}
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className={inputClass}
            />
            <datalist id="edit-vehicle-models">
              {getModelsForMake(make).map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <Field label={t('onboarding.plateLabel')}>
            <input
              type="text"
              maxLength={32}
              value={plateNumber}
              onChange={(e) => setPlateNumber(e.target.value)}
              className={`${inputClass} font-mono uppercase`}
            />
          </Field>
          <Field label={t('onboarding.fuelLabel')}>
            <select
              value={fuelType}
              onChange={(e) => setFuelType(e.target.value as FuelType)}
              className={selectClass}
            >
              {FUEL_OPTIONS.map((f) => (
                <option key={f} value={f}>
                  {t(`fuel.${f}`)}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <Field label={t('onboarding.mileageLabel')}>
          <input
            type="number"
            min={0}
            max={5000000}
            value={mileageKm}
            onChange={(e) => setMileageKm(e.target.value)}
            className={inputClass}
          />
        </Field>

        {/* Collapsible Technical Details */}
        <div className="border-t border-white/[0.08] pt-2.5">
          <button
            type="button"
            onClick={() => setShowTechnical((v) => !v)}
            className="flex w-full items-center justify-between py-1 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
          >
            <span>{t('vehicle.technicalSection')}</span>
            {showTechnical ? (
              <ChevronUp className="h-4 w-4 text-slate-500" />
            ) : (
              <ChevronDown className="h-4 w-4 text-slate-500" />
            )}
          </button>

          {showTechnical && (
            <div className="mt-2.5 space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <Field label={t('vehicle.typeLabel')}>
                  <input
                    type="text"
                    maxLength={120}
                    value={vehicleType}
                    onChange={(e) => setVehicleType(e.target.value)}
                    className={inputClass}
                  />
                </Field>
                <Field label={t('vehicle.trimLabel')}>
                  <input
                    type="text"
                    maxLength={120}
                    value={trim}
                    onChange={(e) => setTrim(e.target.value)}
                    className={inputClass}
                  />
                </Field>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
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
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <Field label={t('onboarding.firstRegLabel')}>
                  <input
                    type="date"
                    value={firstRegistrationDate}
                    onChange={(e) => setFirstRegistrationDate(e.target.value)}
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
              </div>

              <Field label={t('onboarding.vinLabel')}>
                <input
                  type="text"
                  maxLength={17}
                  value={vin}
                  onChange={(e) => setVin(e.target.value.toUpperCase())}
                  className={`${inputClass} font-mono uppercase`}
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

              <div className="grid grid-cols-2 gap-2.5">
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
              </div>

              <div className="grid grid-cols-2 gap-2.5">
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
              </div>

              <Field label={t('vehicle.oilSpecLabel')}>
                <input
                  type="text"
                  maxLength={160}
                  value={oilSpec}
                  onChange={(e) => setOilSpec(e.target.value)}
                  className={inputClass}
                />
              </Field>

              <Field label={t('vehicle.tirePressureLabel')}>
                <input
                  type="text"
                  maxLength={240}
                  value={tirePressureNote}
                  onChange={(e) => setTirePressureNote(e.target.value)}
                  className={inputClass}
                />
              </Field>
            </div>
          )}
        </div>

        {error && <p className="text-xs text-rose-400">{error}</p>}

        <div className="grid grid-cols-2 gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className={secondaryBtnClass}
          >
            {t('common.cancel')}
          </button>
          <button type="submit" className={primaryBtnClass}>
            {t('common.save')}
          </button>
        </div>

        {canDelete && (
          <div className="border-t border-white/[0.08] pt-3">
            {confirmDelete ? (
              <button
                type="button"
                onClick={() => void handleDelete()}
                className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-[6px] bg-rose-600 px-3 text-xs font-semibold text-white cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {t('vehicle.deleteConfirmBtn')}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-[6px] border border-rose-500/35 bg-rose-500/10 px-3 text-xs font-medium text-rose-300 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {t('vehicle.deleteBtn')}
              </button>
            )}
          </div>
        )}
      </form>
    </Modal>
  );
};
