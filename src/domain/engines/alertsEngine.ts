import type {
  FinancingContract,
  InsurancePolicy,
  MaintenanceSchedule,
  MileageEntry,
  PlannedTireChange,
  TireChange,
  TireSet,
  Vehicle,
  Warranty,
} from '../schemas';
import { addDaysIso, diffDaysIso } from '../utils/dates';
import type { IcsEventInput } from '../utils/ics';
import { computeMileageMetrics } from './financingEngine';

export type AlertSeverity = 'urgent' | 'warning' | 'info';
export type AlertDomain =
  | 'insurance'
  | 'warranty'
  | 'financing'
  | 'maintenance'
  | 'tires'
  | 'mileage';

export interface VehicleAlert {
  id: string;
  vehicleId: string;
  severity: AlertSeverity;
  domain: AlertDomain;
  titleKey: string;
  subtitleKey: string;
  params: Record<string, string | number>;
  dueDateIso?: string;
  icsEvent?: IcsEventInput;
}

const SEVERITY_ORDER: Record<AlertSeverity, number> = {
  urgent: 0,
  warning: 1,
  info: 2,
};

/**
 * Pure, deterministic alerts engine covering insurance cancellation windows,
 * warranty expiration, leasing mileage overrun, maintenance schedules, and tires.
 */
export function computeVehicleAlerts(params: {
  vehicle: Vehicle;
  mileageHistory: MileageEntry[];
  policies: InsurancePolicy[];
  warranties: Warranty[];
  financingContracts: FinancingContract[];
  maintenanceSchedules: MaintenanceSchedule[];
  tireSets: TireSet[];
  tireChanges: TireChange[];
  plannedTireChanges: PlannedTireChange[];
  todayIso: string;
}): VehicleAlert[] {
  const {
    vehicle,
    mileageHistory,
    policies,
    warranties,
    financingContracts,
    maintenanceSchedules,
    tireSets,
    tireChanges,
    plannedTireChanges,
    todayIso,
  } = params;

  const alerts: VehicleAlert[] = [];
  const vehicleLabel = vehicle.nickname || `${vehicle.make} ${vehicle.model}`;

  // 1. Insurance renewal / cancellation notice windows
  for (const policy of policies) {
    if (policy.vehicleId !== vehicle.id || !policy.endDate) continue;
    const noticeDays = policy.cancellationNoticeDays ?? 30;
    const cancelDeadlineIso = addDaysIso(policy.endDate, -noticeDays);
    const daysToDeadline = diffDaysIso(todayIso, cancelDeadlineIso);

    if (daysToDeadline >= 0 && daysToDeadline <= 45) {
      alerts.push({
        id: `alert-ins-cancel-${policy.id}`,
        vehicleId: vehicle.id,
        severity: daysToDeadline <= 14 ? 'urgent' : 'warning',
        domain: 'insurance',
        titleKey: 'alerts.insurance.cancellationDeadline.title',
        subtitleKey: 'alerts.insurance.cancellationDeadline.subtitle',
        params: {
          insurer: policy.insurerName,
          days: daysToDeadline,
          deadlineDate: cancelDeadlineIso,
          endDate: policy.endDate,
        },
        dueDateIso: cancelDeadlineIso,
        icsEvent: {
          id: `car360-ins-cancel-${policy.id}`,
          title: `${vehicleLabel} — Préavis assurance ${policy.insurerName}`,
          description: `Dernier jour pour résilier avant échéance du ${policy.endDate} (préavis ${noticeDays} j).`,
          startLocal: `${cancelDeadlineIso}T09:00`,
          filename: `car360-resiliation-${policy.id}.ics`,
        },
      });
    }
  }

  // 2. Warranties expiring by date or mileage
  for (const warranty of warranties) {
    if (warranty.vehicleId !== vehicle.id) continue;
    const daysRemaining = diffDaysIso(todayIso, warranty.endDate);
    const kmRemaining =
      warranty.maxKm !== undefined
        ? warranty.maxKm - vehicle.currentMileageKm
        : null;

    const dateAlert = daysRemaining >= 0 && daysRemaining <= 60;
    const kmAlert = kmRemaining !== null && kmRemaining >= 0 && kmRemaining <= 2000;

    if (dateAlert || kmAlert) {
      alerts.push({
        id: `alert-warranty-${warranty.id}`,
        vehicleId: vehicle.id,
        severity:
          daysRemaining <= 15 || (kmRemaining !== null && kmRemaining <= 500)
            ? 'urgent'
            : 'warning',
        domain: 'warranty',
        titleKey: 'alerts.warranty.expiring.title',
        subtitleKey: 'alerts.warranty.expiring.subtitle',
        params: {
          title: warranty.title,
          days: Math.max(0, daysRemaining),
          endDate: warranty.endDate,
          kmRemaining: kmRemaining ?? -1,
        },
        dueDateIso: warranty.endDate,
      });
    }
  }

  // 3. Financing / Leasing mileage overrun & contract end notice
  for (const contract of financingContracts) {
    if (contract.vehicleId !== vehicle.id) continue;

    if (contract.type === 'leasing' && contract.annualKmAllowance) {
      const metrics = computeMileageMetrics({
        vehicle,
        mileageHistory,
        financingContract: contract,
        todayIso,
      });
      if (
        metrics.projectedExcessKm !== null &&
        metrics.projectedExcessKm > 0 &&
        metrics.annualizedKmPerYear > contract.annualKmAllowance * 1.05
      ) {
        alerts.push({
          id: `alert-mileage-overrun-${contract.id}`,
          vehicleId: vehicle.id,
          severity:
            metrics.annualizedKmPerYear > contract.annualKmAllowance * 1.15
              ? 'urgent'
              : 'warning',
          domain: 'mileage',
          titleKey: 'alerts.mileage.overPace.title',
          subtitleKey: 'alerts.mileage.overPace.subtitle',
          params: {
            annualizedKm: metrics.annualizedKmPerYear,
            allowanceKm: contract.annualKmAllowance,
            projectedExcessKm: metrics.projectedExcessKm,
            estimatedFee: metrics.estimatedExcessFee ?? 0,
            currency: contract.currency,
          },
        });
      }
    }

    if (contract.endDate) {
      const noticeDays = contract.earlyTerminationNoticeDays ?? 30;
      const noticeIso = addDaysIso(contract.endDate, -noticeDays);
      const daysToNotice = diffDaysIso(todayIso, noticeIso);
      if (daysToNotice >= 0 && daysToNotice <= 60) {
        alerts.push({
          id: `alert-financing-end-${contract.id}`,
          vehicleId: vehicle.id,
          severity: daysToNotice <= 14 ? 'urgent' : 'warning',
          domain: 'financing',
          titleKey: 'alerts.financing.endApproaching.title',
          subtitleKey: 'alerts.financing.endApproaching.subtitle',
          params: {
            lender: contract.lenderName ?? contract.type,
            days: daysToNotice,
            endDate: contract.endDate,
          },
          dueDateIso: noticeIso,
        });
      }
    }
  }

  // 4. Maintenance schedules (date or km due / overdue)
  for (const sched of maintenanceSchedules) {
    if (sched.vehicleId !== vehicle.id || sched.completedAt) continue;

    const daysUntilDue =
      sched.dueDate !== undefined ? diffDaysIso(todayIso, sched.dueDate) : null;
    const kmUntilDue =
      sched.dueKm !== undefined
        ? sched.dueKm - vehicle.currentMileageKm
        : null;

    const isOverdue =
      (daysUntilDue !== null && daysUntilDue < 0) ||
      (kmUntilDue !== null && kmUntilDue < 0);
    const isSoon =
      (daysUntilDue !== null && daysUntilDue <= 30) ||
      (kmUntilDue !== null && kmUntilDue <= 1500);

    if (isOverdue || isSoon) {
      alerts.push({
        id: `alert-maint-${sched.id}`,
        vehicleId: vehicle.id,
        severity: isOverdue ? 'urgent' : 'warning',
        domain: 'maintenance',
        titleKey: isOverdue
          ? 'alerts.maintenance.overdue.title'
          : 'alerts.maintenance.upcoming.title',
        subtitleKey: isOverdue
          ? 'alerts.maintenance.overdue.subtitle'
          : 'alerts.maintenance.upcoming.subtitle',
        params: {
          title: sched.title,
          days: daysUntilDue ?? 0,
          kmRemaining: kmUntilDue ?? 0,
          dueDate: sched.dueDate ?? '',
          dueKm: sched.dueKm ?? 0,
        },
        dueDateIso: sched.dueDate,
        icsEvent: sched.dueDate
          ? {
              id: `car360-maint-${sched.id}`,
              title: `${vehicleLabel} — ${sched.title}`,
              description: sched.notes ?? `Échéance entretien : ${sched.title}`,
              startLocal: `${sched.dueDate}T09:00`,
              filename: `car360-entretien-${sched.id}.ics`,
            }
          : undefined,
      });
    }
  }

  // 5. Tires: pending bolt retorque after recent wheel swap + planned swap
  const recentUnretorqued = [...tireChanges]
    .filter((c) => c.vehicleId === vehicle.id && !c.retorqueDone)
    .sort((a, b) => b.dateTime.localeCompare(a.dateTime))[0];

  if (recentUnretorqued) {
    const kmSinceChange = Math.max(
      0,
      vehicle.currentMileageKm - recentUnretorqued.odometerKm
    );
    alerts.push({
      id: `alert-tire-retorque-${recentUnretorqued.id}`,
      vehicleId: vehicle.id,
      severity: kmSinceChange >= 50 ? 'urgent' : 'info',
      domain: 'tires',
      titleKey: 'alerts.tires.retorque.title',
      subtitleKey: 'alerts.tires.retorque.subtitle',
      params: {
        kmSinceChange,
        changeKm: recentUnretorqued.odometerKm,
      },
    });
  }

  const mountedSet = tireSets.find(
    (s) => s.vehicleId === vehicle.id && s.isMounted
  );
  if (mountedSet && mountedSet.treadDepthMm !== undefined) {
    const minRecommended = mountedSet.season === 'winter' ? 4.0 : 3.0;
    if (mountedSet.treadDepthMm < minRecommended) {
      alerts.push({
        id: `alert-tire-tread-${mountedSet.id}`,
        vehicleId: vehicle.id,
        severity: mountedSet.treadDepthMm <= 1.8 ? 'urgent' : 'warning',
        domain: 'tires',
        titleKey: 'alerts.tires.lowTread.title',
        subtitleKey: 'alerts.tires.lowTread.subtitle',
        params: {
          setName: mountedSet.name,
          treadDepthMm: mountedSet.treadDepthMm,
          minRecommended,
        },
      });
    }
  }

  for (const planned of plannedTireChanges) {
    if (planned.vehicleId !== vehicle.id) continue;
    const plannedDateIso = planned.dateTime.slice(0, 10);
    const daysToSwap = diffDaysIso(todayIso, plannedDateIso);
    if (daysToSwap >= 0 && daysToSwap <= 14) {
      alerts.push({
        id: `alert-tire-planned-${planned.toSetId}`,
        vehicleId: vehicle.id,
        severity: 'info',
        domain: 'tires',
        titleKey: 'alerts.tires.plannedSwap.title',
        subtitleKey: 'alerts.tires.plannedSwap.subtitle',
        params: {
          days: daysToSwap,
          dateTime: planned.dateTime,
        },
        dueDateIso: plannedDateIso,
        icsEvent: {
          id: `car360-tire-swap-${planned.toSetId}`,
          title: `${vehicleLabel} — Changement de roues`,
          description: planned.note ?? 'Changement de roues planifié dans Car360.',
          startLocal: planned.dateTime,
          filename: `car360-pneus-${plannedDateIso}.ics`,
        },
      });
    }
  }

  alerts.sort((a, b) => {
    const sevDiff = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
    if (sevDiff !== 0) return sevDiff;
    return (a.dueDateIso ?? '9999-12-31').localeCompare(
      b.dueDateIso ?? '9999-12-31'
    );
  });

  return alerts;
}
