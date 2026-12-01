import { describe, expect, it } from 'vitest';
import { getCountryProfile } from '../../src/domain/presets/countries';
import {
  GarageStateSchema,
  VehicleSchema,
  createEmptyGarageState,
} from '../../src/domain/schemas';

describe('Domain schemas & country presets', () => {
  it('creates a clean empty multi-vehicle garage state by default', () => {
    const empty = createEmptyGarageState();
    expect(empty.schemaVersion).toBe(1);
    expect(empty.vehicles).toHaveLength(0);
    expect(empty.settings.countryCode).toBe('CH');
    expect(empty.settings.currency).toBe('CHF');
    expect(empty.settings.locale).toBe('fr');
    expect(empty.settings.onboardingCompleted).toBe(false);
  });

  it('validates multi-vehicle state with financing amortization rows and multi-policies', () => {
    const now = '2026-12-01T10:00:00.000Z';
    const parsed = GarageStateSchema.parse({
      schemaVersion: 1,
      settings: {
        locale: 'fr',
        countryCode: 'CH',
        currency: 'CHF',
        theme: 'dark',
        aiMode: 'rules_only',
        biometricLockEnabled: false,
        onboardingCompleted: true,
        activeVehicleId: 'veh-1',
      },
      vehicles: [
        {
          id: 'veh-1',
          make: 'AlpinDemo',
          model: 'Tourer 200',
          fuelType: 'hybrid',
          plateNumber: 'XX 000001',
          vin: 'TEST0000000000001',
          currentMileageKm: 24500,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'veh-2',
          make: 'CityDemo',
          model: 'Compact E',
          fuelType: 'ev',
          plateNumber: 'XX 000002',
          vin: 'TEST0000000000002',
          currentMileageKm: 8200,
          createdAt: now,
          updatedAt: now,
        },
      ],
      financingContracts: [
        {
          id: 'fin-1',
          vehicleId: 'veh-1',
          type: 'leasing',
          lenderName: 'Leasing Exemple SA',
          currency: 'CHF',
          startDate: '2026-01-01',
          endDate: '2029-12-31',
          durationMonths: 48,
          monthlyPayment: 540,
          annualKmAllowance: 20000,
          residualValue: 18500,
          damageNotificationThreshold: 1000,
          amortizationSchedule: [
            {
              monthIndex: 1,
              remainingBalance: 34500,
              earlyBuyoutValue: 35200,
              source: 'extracted',
            },
            {
              monthIndex: 12,
              remainingBalance: 29800,
              earlyBuyoutValue: 30400,
              source: 'extracted',
            },
          ],
          createdAt: now,
          updatedAt: now,
        },
      ],
    });

    expect(parsed.vehicles).toHaveLength(2);
    expect(parsed.financingContracts[0]?.amortizationSchedule).toHaveLength(2);
  });

  it('rejects malformed VIN and invalid ISO dates', () => {
    const now = '2026-12-01T10:00:00.000Z';
    const badVin = VehicleSchema.safeParse({
      id: 'veh-bad',
      make: 'Demo',
      model: 'X',
      fuelType: 'petrol',
      vin: 'INVALID-VIN',
      createdAt: now,
      updatedAt: now,
    });
    expect(badVin.success).toBe(false);

    const badDate = VehicleSchema.safeParse({
      id: 'veh-bad-date',
      make: 'Demo',
      model: 'X',
      fuelType: 'petrol',
      firstRegistrationDate: '15.03.2025',
      createdAt: now,
      updatedAt: now,
    });
    expect(badDate.success).toBe(false);
  });

  it('provides accurate emergency numbers per country profile', () => {
    expect(getCountryProfile('CH').policePhone).toBe('117');
    expect(getCountryProfile('CH').medicalPhone).toBe('144');
    expect(getCountryProfile('FR').policePhone).toBe('17');
    expect(getCountryProfile('DE').policePhone).toBe('110');
    expect(getCountryProfile('EU_OTHER').policePhone).toBe('112');
  });
});
