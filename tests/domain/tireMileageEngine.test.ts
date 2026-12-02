import { describe, expect, it } from 'vitest';
import {
  computeTireMileageAdjustment,
  computeTireSetWearStats,
  ensureMountedTireBaseline,
} from '../../src/domain/engines';
import type { TireChange, TireSet } from '../../src/domain/schemas';

const baseChecklist = {
  torqueVerified: true,
  pressureChecked: true,
  tpmsReset: true,
  treadInspected: true,
  storageLogged: true,
};

describe('TireMileageEngine (kilométrage & statistiques d’usure par jeu de pneus)', () => {
  it('computes exact winter stint (01.02.2027 -> 01.06.2027) and live summer stint', () => {
    const tireSets: TireSet[] = [
      {
        id: 'set-winter',
        vehicleId: 'veh-1',
        name: 'Hiver 18"',
        season: 'winter',
        isMounted: false,
      },
      {
        id: 'set-summer',
        vehicleId: 'veh-1',
        name: 'Été 19"',
        season: 'summer',
        isMounted: true,
      },
    ];

    const tireChanges: TireChange[] = [
      {
        id: 'tc-1',
        vehicleId: 'veh-1',
        dateTime: '2027-02-01T10:00',
        odometerKm: 30_000,
        fromSetId: 'set-summer',
        toSetId: 'set-winter',
        doneBy: 'self',
        cost: 0,
        currency: 'CHF',
        checklist: baseChecklist,
        retorqueDone: true,
      },
      {
        id: 'tc-2',
        vehicleId: 'veh-1',
        dateTime: '2027-06-01T10:00',
        odometerKm: 36_400,
        fromSetId: 'set-winter',
        toSetId: 'set-summer',
        doneBy: 'garage',
        cost: 80,
        currency: 'CHF',
        checklist: baseChecklist,
        retorqueDone: true,
      },
    ];

    const stats = computeTireSetWearStats({
      tireSets,
      tireChanges,
      currentVehicleMileageKm: 41_200,
    });

    expect(stats['set-winter']?.trackedKm).toBe(6_400);
    expect(stats['set-winter']?.totalKm).toBe(6_400);
    expect(stats['set-winter']?.wearPercent).toBe(16); // 6400 / 40000
    expect(stats['set-winter']?.remainingKm).toBe(33_600);
    expect(stats['set-winter']?.stints).toHaveLength(1);
    expect(stats['set-winter']?.stints[0]).toMatchObject({
      startDate: '2027-02-01',
      endDate: '2027-06-01',
      distanceKm: 6_400,
      isCurrent: false,
    });

    expect(stats['set-summer']?.trackedKm).toBe(4_800);
    expect(stats['set-summer']?.totalKm).toBe(4_800);
    expect(stats['set-summer']?.wearPercent).toBe(11); // Math.round(4800 / 45000 * 100)
    expect(stats['set-summer']?.stints[0]).toMatchObject({
      startDate: '2027-06-01',
      endDate: null,
      distanceKm: 4_800,
      isCurrent: true,
    });
  });

  it('supports manual mileage correction while preserving future automatic accumulation', () => {
    const initialAdjustment = computeTireMileageAdjustment({
      initialKm: 0,
      trackedKm: 6_400,
      targetTotalKm: 10_000,
    });
    expect(initialAdjustment).toBe(3_600);

    const tireSets: TireSet[] = [
      {
        id: 'set-winter',
        vehicleId: 'veh-1',
        name: 'Hiver 18"',
        season: 'winter',
        isMounted: true,
        mileageAdjustmentKm: initialAdjustment,
        expectedLifespanKm: 40_000,
      },
      {
        id: 'set-summer',
        vehicleId: 'veh-1',
        name: 'Été 19"',
        season: 'summer',
        isMounted: false,
      },
    ];

    const tireChanges: TireChange[] = [
      {
        id: 'tc-1',
        vehicleId: 'veh-1',
        dateTime: '2027-02-01T10:00',
        odometerKm: 30_000,
        fromSetId: null,
        toSetId: 'set-winter',
        doneBy: 'self',
        cost: 0,
        currency: 'CHF',
        checklist: baseChecklist,
        retorqueDone: true,
      },
      {
        id: 'tc-2',
        vehicleId: 'veh-1',
        dateTime: '2027-06-01T10:00',
        odometerKm: 36_400,
        fromSetId: 'set-winter',
        toSetId: 'set-summer',
        doneBy: 'self',
        cost: 0,
        currency: 'CHF',
        checklist: baseChecklist,
        retorqueDone: true,
      },
      {
        id: 'tc-3',
        vehicleId: 'veh-1',
        dateTime: '2027-11-01T10:00',
        odometerKm: 45_000,
        fromSetId: 'set-summer',
        toSetId: 'set-winter',
        doneBy: 'self',
        cost: 0,
        currency: 'CHF',
        checklist: baseChecklist,
        retorqueDone: true,
      },
    ];

    // Another 2 500 km driven on winter tires (45 000 -> 47 500)
    const stats = computeTireSetWearStats({
      tireSets,
      tireChanges,
      currentVehicleMileageKm: 47_500,
    });

    expect(stats['set-winter']?.trackedKm).toBe(8_900); // 6 400 + 2 500
    expect(stats['set-winter']?.totalKm).toBe(12_500); // 10 000 corrected + 2 500 new
    expect(stats['set-winter']?.isManuallyAdjusted).toBe(true);
    expect(stats['set-summer']?.totalKm).toBe(8_600); // 45 000 - 36 400
  });

  it('accounts for initialMileageKm and clamps wearPercent at 100%', () => {
    const tireSets: TireSet[] = [
      {
        id: 'set-used',
        vehicleId: 'veh-1',
        name: '4 Saisons',
        season: 'allseason',
        isMounted: true,
        initialMileageKm: 35_000,
        mountedAtOdometerKm: 10_000,
        expectedLifespanKm: 40_000,
      },
    ];

    const stats = computeTireSetWearStats({
      tireSets,
      tireChanges: [],
      currentVehicleMileageKm: 20_000,
    });

    expect(stats['set-used']?.trackedKm).toBe(10_000);
    expect(stats['set-used']?.totalKm).toBe(45_000);
    expect(stats['set-used']?.wearPercent).toBe(100);
    expect(stats['set-used']?.remainingKm).toBe(0);
  });

  it('syncs mounted tire mileage 1:1 with vehicle odometer (+100 km and manual +1500 km adjustment)', () => {
    const legacyTireSets: TireSet[] = [
      {
        id: 'set-mounted',
        vehicleId: 'veh-1',
        name: 'Hiver 18"',
        season: 'winter',
        isMounted: true,
        // Deliberately no mountedAtOdometerKm (legacy set before any swap)
      },
    ];

    // Step 1: Vehicle starts at 20 000 km and drives +100 km -> 20 100 km
    const anchored = ensureMountedTireBaseline({
      tireSets: legacyTireSets,
      tireChanges: [],
      vehicleId: 'veh-1',
      previousVehicleMileageKm: 20_000,
    });
    const after100 = computeTireSetWearStats({
      tireSets: anchored,
      tireChanges: [],
      currentVehicleMileageKm: 20_100,
    });
    expect(after100['set-mounted']?.totalKm).toBe(100);

    // Step 2: User manually adjusts vehicle odometer by +1 500 km -> 21 600 km
    const afterManual1500 = computeTireSetWearStats({
      tireSets: anchored,
      tireChanges: [],
      currentVehicleMileageKm: 21_600,
    });
    expect(afterManual1500['set-mounted']?.totalKm).toBe(1_600);
  });
});
