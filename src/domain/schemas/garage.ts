import { z } from 'zod';
import {
  CountryCodeSchema,
  CurrencyCodeSchema,
  IdSchema,
  LocaleCodeSchema,
} from './common';
import { FinancingContractSchema } from './financing';
import { InsurancePolicySchema, WarrantySchema } from './insurance';
import {
  AccessoryItemSchema,
  MaintenanceEntrySchema,
  MaintenanceScheduleSchema,
  PlannedTireChangeSchema,
  TireChangeSchema,
  TireSetSchema,
} from './maintenance';
import { VaultDocumentMetaSchema } from './vault';
import { MileageEntrySchema, VehicleSchema } from './vehicle';

export const GARAGE_SCHEMA_VERSION = 1 as const;

export const ThemeModeSchema = z.enum(['dark', 'light', 'system']);
export type ThemeMode = z.infer<typeof ThemeModeSchema>;

export const AiExecutionModeSchema = z.enum([
  'rules_only',
  'os_native',
  'local_slm',
]);
export type AiExecutionMode = z.infer<typeof AiExecutionModeSchema>;

export const GarageSettingsSchema = z.object({
  locale: LocaleCodeSchema.default('fr'),
  countryCode: CountryCodeSchema.default('CH'),
  currency: CurrencyCodeSchema.default('CHF'),
  theme: ThemeModeSchema.default('dark'),
  aiMode: AiExecutionModeSchema.default('rules_only'),
  biometricLockEnabled: z.boolean().default(false),
  onboardingCompleted: z.boolean().default(false),
  activeVehicleId: IdSchema.nullable().default(null),
});
export type GarageSettings = z.infer<typeof GarageSettingsSchema>;

export const GarageStateSchema = z.object({
  schemaVersion: z.literal(GARAGE_SCHEMA_VERSION),
  settings: GarageSettingsSchema,
  vehicles: z.array(VehicleSchema).default([]),
  mileageHistory: z.array(MileageEntrySchema).default([]),
  insurancePolicies: z.array(InsurancePolicySchema).default([]),
  warranties: z.array(WarrantySchema).default([]),
  financingContracts: z.array(FinancingContractSchema).default([]),
  maintenanceEntries: z.array(MaintenanceEntrySchema).default([]),
  maintenanceSchedules: z.array(MaintenanceScheduleSchema).default([]),
  accessories: z.array(AccessoryItemSchema).default([]),
  tireSets: z.array(TireSetSchema).default([]),
  tireChanges: z.array(TireChangeSchema).default([]),
  plannedTireChanges: z.array(PlannedTireChangeSchema).default([]),
  vaultDocuments: z.array(VaultDocumentMetaSchema).default([]),
});
export type GarageState = z.infer<typeof GarageStateSchema>;

export function createEmptyGarageState(
  settingsOverrides?: Partial<GarageSettings>
): GarageState {
  return GarageStateSchema.parse({
    schemaVersion: GARAGE_SCHEMA_VERSION,
    settings: {
      locale: 'fr',
      countryCode: 'CH',
      currency: 'CHF',
      theme: 'dark',
      aiMode: 'rules_only',
      biometricLockEnabled: false,
      onboardingCompleted: false,
      activeVehicleId: null,
      ...settingsOverrides,
    },
    vehicles: [],
    mileageHistory: [],
    insurancePolicies: [],
    warranties: [],
    financingContracts: [],
    maintenanceEntries: [],
    maintenanceSchedules: [],
    accessories: [],
    tireSets: [],
    tireChanges: [],
    plannedTireChanges: [],
    vaultDocuments: [],
  });
}
