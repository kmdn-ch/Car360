import { z } from 'zod';
import {
  CurrencyCodeSchema,
  IdSchema,
  IsoDateSchema,
  IsoDateTimeSchema,
} from './common';

export const MaintenanceCategorySchema = z.enum([
  'oil',
  'service',
  'brakes',
  'tires',
  'inspection',
  'repair',
  'accessory',
  'wash_care',
  'other',
]);
export type MaintenanceCategory = z.infer<typeof MaintenanceCategorySchema>;

export const MaintenanceEntrySchema = z.object({
  id: IdSchema,
  vehicleId: IdSchema,
  date: IsoDateSchema,
  odometerKm: z.number().int().min(0).max(5_000_000),
  category: MaintenanceCategorySchema,
  title: z.string().min(1).max(160),
  details: z.string().max(1000).optional(),
  cost: z.number().min(0).default(0),
  currency: CurrencyCodeSchema,
  performedBy: z.string().max(120).optional(),
  receiptDocId: IdSchema.optional(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type MaintenanceEntry = z.infer<typeof MaintenanceEntrySchema>;

export const MaintenanceScheduleSchema = z.object({
  id: IdSchema,
  vehicleId: IdSchema,
  title: z.string().min(1).max(160),
  category: MaintenanceCategorySchema,
  dueDate: IsoDateSchema.optional(),
  dueKm: z.number().int().min(0).optional(),
  intervalMonths: z.number().int().min(1).max(120).optional(),
  intervalKm: z.number().int().min(100).max(500_000).optional(),
  completedAt: IsoDateSchema.optional(),
  notes: z.string().max(400).optional(),
});
export type MaintenanceSchedule = z.infer<typeof MaintenanceScheduleSchema>;

export const AccessoryStatusSchema = z.enum(['installed', 'stored', 'sold']);
export type AccessoryStatus = z.infer<typeof AccessoryStatusSchema>;

export const AccessoryItemSchema = z.object({
  id: IdSchema,
  vehicleId: IdSchema,
  name: z.string().min(1).max(160),
  category: z.string().max(80).optional(),
  status: AccessoryStatusSchema.default('installed'),
  installedAt: IsoDateSchema.optional(),
  removedAt: IsoDateSchema.optional(),
  cost: z.number().min(0).optional(),
  currency: CurrencyCodeSchema.optional(),
  notes: z.string().max(500).optional(),
  documentId: IdSchema.optional(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type AccessoryItem = z.infer<typeof AccessoryItemSchema>;

export const TireSeasonSchema = z.enum(['summer', 'winter', 'allseason']);
export type TireSeason = z.infer<typeof TireSeasonSchema>;

export const TireSetSchema = z.object({
  id: IdSchema,
  vehicleId: IdSchema,
  name: z.string().min(1).max(120),
  season: TireSeasonSchema,
  rimDescription: z.string().max(160).optional(),
  sizeFront: z.string().max(40).optional(),
  sizeRear: z.string().max(40).optional(),
  tireBrand: z.string().max(80).optional(),
  tireModel: z.string().max(80).optional(),
  dot: z.string().max(20).optional(),
  treadDepthMm: z.number().min(0).max(20).optional(),
  storageLocation: z.string().max(160).optional(),
  boltTorqueNm: z.number().min(50).max(300).optional(),
  isMounted: z.boolean().default(false),
  initialMileageKm: z.number().int().min(0).max(5_000_000).optional(),
  mileageAdjustmentKm: z.number().int().min(-5_000_000).max(5_000_000).optional(),
  mountedAtOdometerKm: z.number().int().min(0).max(5_000_000).optional(),
  expectedLifespanKm: z.number().int().min(5_000).max(200_000).optional(),
  notes: z.string().max(400).optional(),
});
export type TireSet = z.infer<typeof TireSetSchema>;

export const TireChangeChecklistSchema = z.object({
  torqueVerified: z.boolean().default(false),
  pressureChecked: z.boolean().default(false),
  tpmsReset: z.boolean().default(false),
  treadInspected: z.boolean().default(false),
  storageLogged: z.boolean().default(false),
});
export type TireChangeChecklist = z.infer<typeof TireChangeChecklistSchema>;

export const TireChangeSchema = z.object({
  id: IdSchema,
  vehicleId: IdSchema,
  dateTime: IsoDateTimeSchema,
  odometerKm: z.number().int().min(0).max(5_000_000),
  fromSetId: IdSchema.nullable(),
  toSetId: IdSchema,
  doneBy: z.enum(['self', 'garage']),
  cost: z.number().min(0).default(0),
  currency: CurrencyCodeSchema,
  checklist: TireChangeChecklistSchema,
  retorqueDone: z.boolean().default(false),
  notes: z.string().max(400).optional(),
});
export type TireChange = z.infer<typeof TireChangeSchema>;

export const PlannedTireChangeSchema = z.object({
  vehicleId: IdSchema,
  dateTime: IsoDateTimeSchema,
  toSetId: IdSchema,
  doneBy: z.enum(['self', 'garage']),
  note: z.string().max(400).optional(),
});
export type PlannedTireChange = z.infer<typeof PlannedTireChangeSchema>;
