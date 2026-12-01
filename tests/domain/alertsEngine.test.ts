import { describe, expect, it } from 'vitest';
import { computeVehicleAlerts } from '../../src/domain/engines/alertsEngine';
import type {
  FinancingContract,
  InsurancePolicy,
  MaintenanceSchedule,
  MileageEntry,
  TireChange,
  TireSet,
  Vehicle,
  Warranty,
} from '../../src/domain/schemas';
import { buildIcsContent } from '../../src/domain/utils/ics';

const NOW = '2026-12-01T10:00:00.000Z';

describe('Alerts Engine & offline ICS generator', () => {
  it('computes prioritized alerts across insurance, warranty, mileage, maintenance, and tires', () => {
    const vehicle: Vehicle = {
      id: 'veh-1',
      nickname: 'Familiale Demo',
      make: 'AlpinDemo',
      model: 'Tourer 200',
      fuelType: 'hybrid',
      currentMileageKm: 59000,
      createdAt: NOW,
      updatedAt: NOW,
    };

    const policies: InsurancePolicy[] = [
      {
        id: 'pol-1',
        vehicleId: 'veh-1',
        insurerName: 'Assurance AlpinDemo',
        policyRole: 'primary_auto',
        excludedCountries: [],
        currency: 'CHF',
        startDate: '2026-01-01',
        endDate: '2027-01-10', // With 30d notice => deadline 2026-12-11 (10 days away => urgent)
        autoRenew: true,
        cancellationNoticeDays: 30,
        coverages: [],
        exclusions: [],
        documentIds: [],
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];

    const warranties: Warranty[] = [
      {
        id: 'war-1',
        vehicleId: 'veh-1',
        title: 'Garantie Constructeur',
        provider: 'AlpinDemo',
        category: 'manufacturer',
        startDate: '2024-01-01',
        endDate: '2027-06-01',
        maxKm: 60000, // 1000 km remaining => warning
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];

    const financingContracts: FinancingContract[] = [
      {
        id: 'fin-1',
        vehicleId: 'veh-1',
        type: 'leasing',
        lenderName: 'Leasing Demo',
        currency: 'CHF',
        startDate: '2026-01-01',
        endDate: '2029-12-31',
        durationMonths: 48,
        downPayment: 0,
        securityDeposit: 0,
        monthlyPayment: 550,
        annualKmAllowance: 20000,
        excessKmFee: 0.35,
        includedOptions: [],
        amortizationSchedule: [],
        documentIds: [],
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];

    const mileageHistory: MileageEntry[] = [
      {
        id: 'km-0',
        vehicleId: 'veh-1',
        date: '2026-01-01',
        odometerKm: 32000,
        source: 'onboarding',
      },
      {
        id: 'km-1',
        vehicleId: 'veh-1',
        date: '2026-12-01',
        odometerKm: 59000,
        source: 'manual',
      },
    ];

    const schedules: MaintenanceSchedule[] = [
      {
        id: 'sch-1',
        vehicleId: 'veh-1',
        title: 'Expertise (MFK)',
        category: 'inspection',
        dueDate: '2026-11-25', // overdue => urgent
      },
    ];

    const tireSets: TireSet[] = [
      {
        id: 'set-w',
        vehicleId: 'veh-1',
        name: 'Jeu Hiver 18"',
        season: 'winter',
        treadDepthMm: 3.2, // below 4.0mm winter recommendation
        isMounted: true,
      },
    ];

    const tireChanges: TireChange[] = [
      {
        id: 'tc-1',
        vehicleId: 'veh-1',
        dateTime: '2026-11-20T10:00',
        odometerKm: 58900, // 100km driven without retorque => urgent
        fromSetId: null,
        toSetId: 'set-w',
        doneBy: 'self',
        cost: 0,
        currency: 'CHF',
        checklist: {
          torqueVerified: true,
          pressureChecked: true,
          tpmsReset: true,
          treadInspected: true,
          storageLogged: true,
        },
        retorqueDone: false,
      },
    ];

    const alerts = computeVehicleAlerts({
      vehicle,
      mileageHistory,
      policies,
      warranties,
      financingContracts,
      maintenanceSchedules: schedules,
      tireSets,
      tireChanges,
      plannedTireChanges: [],
      todayIso: '2026-12-01',
    });

    const domains = alerts.map((a) => a.domain);
    expect(domains).toContain('insurance');
    expect(domains).toContain('warranty');
    expect(domains).toContain('mileage');
    expect(domains).toContain('maintenance');
    expect(domains).toContain('tires');

    // Urgent alerts always come first
    expect(alerts[0]?.severity).toBe('urgent');

    // Insurance alert carries valid offline .ics payload
    const insAlert = alerts.find((a) => a.domain === 'insurance');
    expect(insAlert?.icsEvent).toBeDefined();
    if (insAlert?.icsEvent) {
      const ics = buildIcsContent(insAlert.icsEvent, new Date(NOW));
      expect(ics).toContain('BEGIN:VCALENDAR');
      expect(ics).toContain('BEGIN:VEVENT');
      expect(ics).toContain('DTSTART:20261211T090000');
      expect(ics).toContain('END:VCALENDAR');
    }
  });
});
