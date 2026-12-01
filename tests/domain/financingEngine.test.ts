import { describe, expect, it } from 'vitest';
import {
  buildAmortizationSchedule,
  computeMileageMetrics,
  evaluateFinancingExit,
} from '../../src/domain/engines/financingEngine';
import type {
  FinancingContract,
  MileageEntry,
  Vehicle,
} from '../../src/domain/schemas';

const NOW = '2026-12-01T10:00:00.000Z';

const BASE_VEHICLE: Vehicle = {
  id: 'veh-1',
  make: 'AlpinDemo',
  model: 'Tourer 200',
  fuelType: 'hybrid',
  currentMileageKm: 35000,
  createdAt: NOW,
  updatedAt: NOW,
};

function makeLeasingContract(
  overrides?: Partial<FinancingContract>
): FinancingContract {
  return {
    id: 'fin-1',
    vehicleId: 'veh-1',
    type: 'leasing',
    lenderName: 'Leasing Exemple SA',
    currency: 'CHF',
    startDate: '2026-01-01',
    endDate: '2029-12-31',
    durationMonths: 48,
    netVehiclePrice: 48000,
    downPayment: 4000,
    securityDeposit: 500,
    monthlyPayment: 0, // let engine compute exact payment
    nominalRatePct: 4.2,
    residualValue: 18000,
    annualKmAllowance: 20000,
    excessKmFee: 0.35,
    earlyTerminationFeePct: 2,
    earlyTerminationFeeMin: 400,
    earlyTerminationNoticeDays: 30,
    includedOptions: [],
    amortizationSchedule: [],
    documentIds: [],
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

describe('Financing & Amortization Engine', () => {
  it('calculates accurate leasing amortization reaching residualValue at final month', () => {
    const contract = makeLeasingContract();
    const summary = buildAmortizationSchedule(contract);

    expect(summary.rows).toHaveLength(48);
    expect(summary.usedExtractedTable).toBe(false);
    expect(summary.financedPrincipal).toBe(44000);
    expect(summary.rows[47]?.remainingBalance).toBeCloseTo(18000, 1);
    expect(summary.totalInterest).toBeGreaterThan(0);
  });

  it('calculates accurate 0% auto loan amortization down to zero', () => {
    const loan = makeLeasingContract({
      type: 'loan',
      netVehiclePrice: 24000,
      downPayment: 0,
      residualValue: undefined,
      durationMonths: 24,
      nominalRatePct: 0,
      monthlyPayment: 1000,
    });
    const summary = buildAmortizationSchedule(loan);

    expect(summary.rows).toHaveLength(24);
    expect(summary.totalInterest).toBe(0);
    expect(summary.rows[23]?.remainingBalance).toBe(0);
  });

  it('preserves extracted buyout rows when present in the contract', () => {
    const contract = makeLeasingContract({
      amortizationSchedule: [
        {
          monthIndex: 24,
          remainingBalance: 30800,
          earlyBuyoutValue: 31416,
          source: 'extracted',
        },
      ],
    });
    const summary = buildAmortizationSchedule(contract);
    const m24 = summary.rows.find((r) => r.monthIndex === 24);

    expect(summary.usedExtractedTable).toBe(true);
    expect(m24?.source).toBe('extracted');
    expect(m24?.earlyBuyoutValue).toBe(31416);
  });

  it('projects mileage overrun and evaluates early buyout vs restitution', () => {
    const contract = makeLeasingContract({
      amortizationSchedule: [
        {
          monthIndex: 36,
          remainingBalance: 24100,
          earlyBuyoutValue: 24582,
          source: 'extracted',
        },
      ],
    });

    const history: MileageEntry[] = [
      {
        id: 'm-1',
        vehicleId: 'veh-1',
        date: '2026-01-01',
        odometerKm: 10000,
        source: 'onboarding',
      },
      {
        id: 'm-2',
        vehicleId: 'veh-1',
        date: '2026-12-01',
        odometerKm: 35000,
        source: 'manual',
      },
    ];

    const metrics = computeMileageMetrics({
      vehicle: BASE_VEHICLE,
      mileageHistory: history,
      financingContract: contract,
      todayIso: '2026-12-01',
    });

    expect(metrics.drivenKm).toBe(25000);
    expect(metrics.annualizedKmPerYear).toBeGreaterThan(25000);
    expect(metrics.projectedExcessKm).toBeGreaterThan(0);
    expect(metrics.estimatedExcessFee).toBeGreaterThan(0);

    // At month 36 with 80'000 driven km (allowed = 60'000 => 20'000 excess = CHF 7'000 penalty)
    // Buyout cost = 24582 - 500 deposit = 24082; if market resale = 23000 => net buyout = 1082 < restitution ~6982
    const exitEval = evaluateFinancingExit({
      contract,
      exitMonth: 36,
      projectedDrivenKmAtExit: 80000,
      estimatedMarketValue: 23000,
    });

    expect(exitEval.totalBuyoutCost).toBe(24082);
    expect(exitEval.projectedExcessKm).toBe(20000);
    expect(exitEval.excessKmPenalty).toBe(7000);
    expect(exitEval.recommendedPath).toBe('buyout');
  });
});
