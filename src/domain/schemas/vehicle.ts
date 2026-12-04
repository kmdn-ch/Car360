import { z } from 'zod';
import {
  IdSchema,
  IsoDateSchema,
  IsoDateTimeSchema,
  VIN_REGEX,
} from './common';

export const FuelTypeSchema = z.enum([
  'petrol',
  'diesel',
  'hybrid',
  'phev',
  'ev',
  'lpg',
  'hydrogen',
  'other',
]);
export type FuelType = z.infer<typeof FuelTypeSchema>;

export const VehicleSchema = z.object({
  id: IdSchema,
  nickname: z.string().max(80).optional(),
  make: z.string().min(1).max(80),
  model: z.string().min(1).max(120),
  vehicleType: z.string().max(120).optional(),
  trim: z.string().max(120).optional(),
  year: z.number().int().min(1900).max(2100).optional(),
  color: z.string().max(80).optional(),
  fuelType: FuelTypeSchema,
  plateNumber: z.string().max(32).optional(),
  vin: z
    .string()
    .regex(VIN_REGEX, 'Expected 17-character VIN')
    .optional()
    .or(z.literal('')),
  registrationSerial: z.string().max(64).optional(),
  firstRegistrationDate: IsoDateSchema.optional(),
  lastInspectionDate: IsoDateSchema.optional(),
  currentMileageKm: z.number().int().min(0).max(5_000_000).default(0),
  lastMileageDate: IsoDateSchema.optional(),
  listPrice: z.number().min(0).optional(),
  accessoriesValue: z.number().min(0).optional(),
  powerKw: z.number().min(0).optional(),
  displacementCc: z.number().int().min(0).optional(),
  grossWeightKg: z.number().int().min(0).max(50_000).optional(),
  seatsCount: z.number().int().min(1).max(99).optional(),
  oilSpec: z.string().max(160).optional(),
  tirePressureNote: z.string().max(240).optional(),
  photoDocId: IdSchema.optional(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type Vehicle = z.infer<typeof VehicleSchema>;

export const MileageSourceSchema = z.enum([
  'manual',
  'onboarding',
  'maintenance',
  'tire_change',
  'extracted',
]);
export type MileageSource = z.infer<typeof MileageSourceSchema>;

export const MileageEntrySchema = z.object({
  id: IdSchema,
  vehicleId: IdSchema,
  date: IsoDateSchema,
  odometerKm: z.number().int().min(0).max(5_000_000),
  source: MileageSourceSchema,
  note: z.string().max(240).optional(),
});
export type MileageEntry = z.infer<typeof MileageEntrySchema>;
