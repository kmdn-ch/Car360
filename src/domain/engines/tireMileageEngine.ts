import type { TireChange, TireSeason, TireSet } from '../schemas';

export const DEFAULT_TIRE_LIFESPAN_KM: Record<TireSeason, number> = {
  summer: 45_000,
  winter: 40_000,
  allseason: 45_000,
};

export interface TireMountedStint {
  startDate: string | null;
  endDate: string | null;
  startKm: number;
  endKm: number;
  distanceKm: number;
  isCurrent: boolean;
}

export interface TireSetWearStats {
  tireSetId: string;
  initialKm: number;
  trackedKm: number;
  adjustmentKm: number;
  totalKm: number;
  expectedLifespanKm: number;
  remainingKm: number;
  wearPercent: number;
  isManuallyAdjusted: boolean;
  stints: TireMountedStint[];
}

export function getDefaultTireLifespanKm(season: TireSeason): number {
  return DEFAULT_TIRE_LIFESPAN_KM[season];
}

/**
 * Computes the adjustment offset needed so that a tire set's displayed total
 * equals `targetTotalKm` while preserving automatic accumulation for future km.
 */
export function computeTireMileageAdjustment(params: {
  initialKm: number;
  trackedKm: number;
  targetTotalKm: number;
}): number {
  const safeTarget = Math.max(0, Math.round(params.targetTotalKm));
  return safeTarget - (params.initialKm + params.trackedKm);
}

/**
 * Deterministic tire mileage & wear calculator for all tire sets of a vehicle.
 * Reconstructs every mounted period chronologically from `tireChanges` and adds
 * live distance for the currently mounted set up to `currentVehicleMileageKm`.
 */
export function computeTireSetWearStats(params: {
  tireSets: TireSet[];
  tireChanges: TireChange[];
  currentVehicleMileageKm: number;
}): Record<string, TireSetWearStats> {
  const { tireSets, tireChanges, currentVehicleMileageKm } = params;

  const stintsBySet = new Map<string, TireMountedStint[]>();
  for (const set of tireSets) {
    stintsBySet.set(set.id, []);
  }

  const sortedChanges = [...tireChanges].sort((a, b) => {
    const cmp = a.dateTime.localeCompare(b.dateTime);
    if (cmp !== 0) return cmp;
    return a.odometerKm - b.odometerKm;
  });

  if (sortedChanges.length > 0) {
    // 1. Optional pre-first-swap stint if the previously mounted set had a recorded starting odometer
    const firstSwap = sortedChanges[0];
    if (firstSwap && firstSwap.fromSetId) {
      const prevSet = tireSets.find((s) => s.id === firstSwap.fromSetId);
      if (
        prevSet &&
        prevSet.mountedAtOdometerKm !== undefined &&
        firstSwap.odometerKm >= prevSet.mountedAtOdometerKm
      ) {
        stintsBySet.get(prevSet.id)?.push({
          startDate: null,
          endDate: firstSwap.dateTime.slice(0, 10),
          startKm: prevSet.mountedAtOdometerKm,
          endKm: firstSwap.odometerKm,
          distanceKm: firstSwap.odometerKm - prevSet.mountedAtOdometerKm,
          isCurrent: false,
        });
      }
    }

    // 2. Closed stints between consecutive tire swaps
    for (let i = 0; i < sortedChanges.length; i += 1) {
      const currentSwap = sortedChanges[i];
      if (!currentSwap) continue;
      const nextSwap = sortedChanges[i + 1];
      const bucket = stintsBySet.get(currentSwap.toSetId);
      if (!bucket) continue;

      if (nextSwap) {
        const dist = Math.max(0, nextSwap.odometerKm - currentSwap.odometerKm);
        bucket.push({
          startDate: currentSwap.dateTime.slice(0, 10),
          endDate: nextSwap.dateTime.slice(0, 10),
          startKm: currentSwap.odometerKm,
          endKm: nextSwap.odometerKm,
          distanceKm: dist,
          isCurrent: false,
        });
      } else {
        // Active stint from the last swap up to the current vehicle odometer
        const endKm = Math.max(currentVehicleMileageKm, currentSwap.odometerKm);
        const dist = Math.max(0, endKm - currentSwap.odometerKm);
        bucket.push({
          startDate: currentSwap.dateTime.slice(0, 10),
          endDate: null,
          startKm: currentSwap.odometerKm,
          endKm,
          distanceKm: dist,
          isCurrent: true,
        });
      }
    }
  } else {
    // No swaps logged yet: track distance for the initially mounted set if mountedAtOdometerKm is set
    const mounted = tireSets.find((s) => s.isMounted);
    if (mounted && mounted.mountedAtOdometerKm !== undefined) {
      const endKm = Math.max(
        currentVehicleMileageKm,
        mounted.mountedAtOdometerKm
      );
      stintsBySet.get(mounted.id)?.push({
        startDate: null,
        endDate: null,
        startKm: mounted.mountedAtOdometerKm,
        endKm,
        distanceKm: Math.max(0, endKm - mounted.mountedAtOdometerKm),
        isCurrent: true,
      });
    }
  }

  const results: Record<string, TireSetWearStats> = {};
  for (const set of tireSets) {
    const stints = stintsBySet.get(set.id) ?? [];
    const trackedKm = stints.reduce((sum, s) => sum + s.distanceKm, 0);
    const initialKm = set.initialMileageKm ?? 0;
    const adjustmentKm = set.mileageAdjustmentKm ?? 0;
    const totalKm = Math.max(0, initialKm + trackedKm + adjustmentKm);
    const expectedLifespanKm =
      set.expectedLifespanKm ?? getDefaultTireLifespanKm(set.season);
    const wearPercent = Math.min(
      100,
      Math.round((totalKm / expectedLifespanKm) * 100)
    );
    const remainingKm = Math.max(0, expectedLifespanKm - totalKm);

    results[set.id] = {
      tireSetId: set.id,
      initialKm,
      trackedKm,
      adjustmentKm,
      totalKm,
      expectedLifespanKm,
      remainingKm,
      wearPercent,
      isManuallyAdjusted: adjustmentKm !== 0,
      stints,
    };
  }

  return results;
}
