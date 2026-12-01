import type {
  AmortizationRow,
  FinancingContract,
  MileageEntry,
  Vehicle,
} from '../schemas';
import {
  addMonthsIso,
  diffDaysIso,
  getContractElapsedMonths,
} from '../utils/dates';

export interface CalculatedAmortizationSummary {
  rows: AmortizationRow[];
  totalPayments: number;
  totalInterest: number;
  totalPrincipal: number;
  financedPrincipal: number;
  usedExtractedTable: boolean;
}

export interface MileageProjectionMetrics {
  startKm: number;
  currentKm: number;
  drivenKm: number;
  elapsedDays: number;
  annualizedKmPerYear: number;
  contractAnnualAllowanceKm: number | null;
  proRataAllowedKm: number | null;
  deltaVsAllowanceKm: number | null;
  projectedEndOfContractKm: number | null;
  projectedExcessKm: number | null;
  estimatedExcessFee: number | null;
  currency: string | null;
}

export interface FinancingExitEvaluation {
  exitMonth: number;
  exitDateIso: string;
  remainingBalance: number;
  earlyTerminationFee: number;
  securityDepositCredit: number;
  totalBuyoutCost: number;
  projectedExcessKm: number;
  excessKmPenalty: number;
  totalRestitutionCost: number;
  estimatedMarketValue: number | null;
  netBuyoutAfterResale: number | null;
  recommendedPath: 'buyout' | 'restitution' | 'undetermined';
  currency: string;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Builds or merges a monthly amortization schedule for leasing or auto loans.
 * If the contract already carries extracted/manual schedule rows, those take
 * precedence month-by-month while missing months are computed cleanly.
 */
export function buildAmortizationSchedule(
  contract: FinancingContract
): CalculatedAmortizationSummary {
  const existingByMonth = new Map<number, AmortizationRow>();
  for (const row of contract.amortizationSchedule) {
    existingByMonth.set(row.monthIndex, row);
  }

  if (contract.type === 'cash') {
    return {
      rows: [],
      totalPayments: contract.netVehiclePrice ?? contract.downPayment,
      totalInterest: 0,
      totalPrincipal: contract.netVehiclePrice ?? contract.downPayment,
      financedPrincipal: 0,
      usedExtractedTable: false,
    };
  }

  const durationMonths =
    contract.durationMonths ??
    (contract.amortizationSchedule.length > 0
      ? Math.max(...contract.amortizationSchedule.map((r) => r.monthIndex))
      : 0);

  if (durationMonths <= 0) {
    const sorted = [...contract.amortizationSchedule].sort(
      (a, b) => a.monthIndex - b.monthIndex
    );
    return {
      rows: sorted,
      totalPayments: round2(
        sorted.reduce((sum, r) => sum + (r.monthlyPayment ?? 0), 0)
      ),
      totalInterest: round2(
        sorted.reduce((sum, r) => sum + (r.interestAmount ?? 0), 0)
      ),
      totalPrincipal: round2(
        sorted.reduce((sum, r) => sum + (r.principalAmount ?? 0), 0)
      ),
      financedPrincipal: 0,
      usedExtractedTable: sorted.length > 0,
    };
  }

  const residualTarget =
    contract.type === 'leasing' ? (contract.residualValue ?? 0) : 0;
  const financedPrincipal = Math.max(
    0,
    (contract.netVehiclePrice ?? 0) - contract.downPayment
  );
  const annualRate =
    (contract.nominalRatePct ?? contract.effectiveRatePct ?? 0) / 100;
  const monthlyRate = annualRate / 12;

  let monthlyPayment = contract.monthlyPayment;
  if (monthlyPayment <= 0 && financedPrincipal > 0) {
    if (monthlyRate === 0) {
      monthlyPayment = (financedPrincipal - residualTarget) / durationMonths;
    } else {
      const factor = Math.pow(1 + monthlyRate, durationMonths);
      monthlyPayment =
        ((financedPrincipal - residualTarget / factor) * monthlyRate) /
        (1 - 1 / factor);
    }
  }

  const rows: AmortizationRow[] = [];
  let balance = financedPrincipal;
  let totalPayments = 0;
  let totalInterest = 0;
  let totalPrincipal = 0;
  let usedExtractedTable = false;

  for (let m = 1; m <= durationMonths; m += 1) {
    const dueDate = addMonthsIso(contract.startDate, m);
    const extracted = existingByMonth.get(m);

    if (extracted) {
      usedExtractedTable = true;
      const payment = extracted.monthlyPayment ?? round2(monthlyPayment);
      const interest =
        extracted.interestAmount ??
        (balance > 0 ? round2(balance * monthlyRate) : 0);
      const principal =
        extracted.principalAmount ?? Math.max(0, round2(payment - interest));
      const nextBalance =
        extracted.remainingBalance ??
        Math.max(residualTarget, round2(balance - principal));

      rows.push({
        ...extracted,
        dueDate: extracted.dueDate ?? dueDate,
        monthlyPayment: payment,
        interestAmount: interest,
        principalAmount: principal,
        remainingBalance: nextBalance,
      });

      balance = nextBalance;
      totalPayments += payment;
      totalInterest += interest;
      totalPrincipal += principal;
      continue;
    }

    const interest = round2(balance * monthlyRate);
    let principal = round2(monthlyPayment - interest);
    let payment = round2(monthlyPayment);

    if (m === durationMonths && financedPrincipal > 0) {
      principal = Math.max(0, round2(balance - residualTarget));
      payment = round2(principal + interest);
    }

    const nextBalance = Math.max(residualTarget, round2(balance - principal));
    const feePct = (contract.earlyTerminationFeePct ?? 0) / 100;
    const feeMin = contract.earlyTerminationFeeMin ?? 0;
    const earlyFee =
      m < durationMonths && (feePct > 0 || feeMin > 0)
        ? Math.max(feeMin, round2(nextBalance * feePct))
        : 0;

    rows.push({
      monthIndex: m,
      dueDate,
      monthlyPayment: payment,
      principalAmount: principal,
      interestAmount: interest,
      remainingBalance: nextBalance,
      earlyBuyoutValue: round2(nextBalance + earlyFee),
      source: 'calculated',
    });

    balance = nextBalance;
    totalPayments += payment;
    totalInterest += interest;
    totalPrincipal += principal;
  }

  return {
    rows,
    totalPayments: round2(totalPayments),
    totalInterest: round2(totalInterest),
    totalPrincipal: round2(totalPrincipal),
    financedPrincipal: round2(financedPrincipal),
    usedExtractedTable,
  };
}

/**
 * Computes mileage pace and leasing allowance projection cleanly offline.
 */
export function computeMileageMetrics(params: {
  vehicle: Vehicle;
  mileageHistory: MileageEntry[];
  financingContract?: FinancingContract;
  todayIso: string;
}): MileageProjectionMetrics {
  const { vehicle, mileageHistory, financingContract, todayIso } = params;

  const sortedHistory = [...mileageHistory]
    .filter((e) => e.vehicleId === vehicle.id)
    .sort((a, b) => a.date.localeCompare(b.date));

  const firstEntry = sortedHistory[0];
  const latestEntry = sortedHistory[sortedHistory.length - 1];

  const startKm = firstEntry?.odometerKm ?? vehicle.currentMileageKm;
  const currentKm = Math.max(
    vehicle.currentMileageKm,
    latestEntry?.odometerKm ?? 0
  );
  const startDateIso =
    financingContract?.startDate ??
    firstEntry?.date ??
    vehicle.firstRegistrationDate ??
    todayIso;
  const referenceEndIso = latestEntry?.date ?? todayIso;
  const elapsedDays = Math.max(
    1,
    diffDaysIso(startDateIso, referenceEndIso > todayIso ? referenceEndIso : todayIso)
  );
  const drivenKm = Math.max(0, currentKm - startKm);
  const annualizedKmPerYear = Math.round((drivenKm / elapsedDays) * 365.25);

  const annualAllowance = financingContract?.annualKmAllowance ?? null;
  if (!financingContract || annualAllowance === null || annualAllowance <= 0) {
    return {
      startKm,
      currentKm,
      drivenKm,
      elapsedDays,
      annualizedKmPerYear,
      contractAnnualAllowanceKm: null,
      proRataAllowedKm: null,
      deltaVsAllowanceKm: null,
      projectedEndOfContractKm: null,
      projectedExcessKm: null,
      estimatedExcessFee: null,
      currency: financingContract?.currency ?? null,
    };
  }

  const proRataAllowedKm = Math.round((annualAllowance * elapsedDays) / 365.25);
  const deltaVsAllowanceKm = drivenKm - proRataAllowedKm;

  const durationYears =
    financingContract.durationMonths !== undefined
      ? financingContract.durationMonths / 12
      : financingContract.endDate
        ? Math.max(
            0.08,
            diffDaysIso(financingContract.startDate, financingContract.endDate) /
              365.25
          )
        : 1;

  const totalAllowedContractKm = Math.round(annualAllowance * durationYears);
  const projectedDrivenContractKm = Math.round(
    annualizedKmPerYear * durationYears
  );
  const projectedEndOfContractKm = startKm + projectedDrivenContractKm;
  const projectedExcessKm = Math.max(
    0,
    projectedDrivenContractKm - totalAllowedContractKm
  );
  const estimatedExcessFee =
    financingContract.excessKmFee !== undefined
      ? round2(projectedExcessKm * financingContract.excessKmFee)
      : null;

  return {
    startKm,
    currentKm,
    drivenKm,
    elapsedDays,
    annualizedKmPerYear,
    contractAnnualAllowanceKm: annualAllowance,
    proRataAllowedKm,
    deltaVsAllowanceKm,
    projectedEndOfContractKm,
    projectedExcessKm,
    estimatedExcessFee,
    currency: financingContract.currency,
  };
}

/**
 * Evaluates early buyout vs restitution at a target contract month.
 */
export function evaluateFinancingExit(params: {
  contract: FinancingContract;
  exitMonth: number;
  projectedDrivenKmAtExit: number;
  estimatedMarketValue?: number;
}): FinancingExitEvaluation {
  const {
    contract,
    exitMonth,
    projectedDrivenKmAtExit,
    estimatedMarketValue,
  } = params;

  const schedule = buildAmortizationSchedule(contract);
  const clampedMonth = Math.max(
    1,
    Math.min(exitMonth, schedule.rows.length || exitMonth)
  );
  const row = schedule.rows.find((r) => r.monthIndex === clampedMonth);
  const exitDateIso =
    row?.dueDate ?? addMonthsIso(contract.startDate, clampedMonth);

  const remainingBalance = row?.remainingBalance ?? contract.residualValue ?? 0;
  const isEarly =
    contract.durationMonths !== undefined &&
    clampedMonth < contract.durationMonths;

  let earlyTerminationFee = 0;
  let totalBuyoutCost: number;

  if (row?.earlyBuyoutValue !== undefined) {
    totalBuyoutCost = Math.max(
      0,
      round2(row.earlyBuyoutValue - contract.securityDeposit)
    );
    earlyTerminationFee = Math.max(
      0,
      round2(row.earlyBuyoutValue - remainingBalance)
    );
  } else {
    const feePct = (contract.earlyTerminationFeePct ?? 0) / 100;
    const feeMin = contract.earlyTerminationFeeMin ?? 0;
    earlyTerminationFee =
      isEarly && (feePct > 0 || feeMin > 0)
        ? Math.max(feeMin, round2(remainingBalance * feePct))
        : 0;
    totalBuyoutCost = Math.max(
      0,
      round2(remainingBalance + earlyTerminationFee - contract.securityDeposit)
    );
  }

  const allowedKmAtExit =
    contract.annualKmAllowance !== undefined
      ? Math.round((contract.annualKmAllowance * clampedMonth) / 12)
      : projectedDrivenKmAtExit;
  const projectedExcessKm = Math.max(
    0,
    Math.round(projectedDrivenKmAtExit - allowedKmAtExit)
  );
  const excessKmPenalty = round2(
    projectedExcessKm * (contract.excessKmFee ?? 0)
  );

  // Restitution includes excess km fees plus early termination adjustment if applicable
  const totalRestitutionCost = Math.max(
    0,
    round2(excessKmPenalty + earlyTerminationFee - contract.securityDeposit)
  );

  let netBuyoutAfterResale: number | null = null;
  let recommendedPath: 'buyout' | 'restitution' | 'undetermined' =
    'undetermined';

  if (estimatedMarketValue !== undefined && estimatedMarketValue > 0) {
    netBuyoutAfterResale = round2(totalBuyoutCost - estimatedMarketValue);
    recommendedPath =
      netBuyoutAfterResale <= totalRestitutionCost ? 'buyout' : 'restitution';
  }

  return {
    exitMonth: clampedMonth,
    exitDateIso,
    remainingBalance: round2(remainingBalance),
    earlyTerminationFee: round2(earlyTerminationFee),
    securityDepositCredit: round2(contract.securityDeposit),
    totalBuyoutCost,
    projectedExcessKm,
    excessKmPenalty,
    totalRestitutionCost,
    estimatedMarketValue:
      estimatedMarketValue !== undefined ? round2(estimatedMarketValue) : null,
    netBuyoutAfterResale,
    recommendedPath,
    currency: contract.currency,
  };
}

export { getContractElapsedMonths };
