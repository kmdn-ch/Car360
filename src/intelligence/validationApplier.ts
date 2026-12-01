import {
  GarageStateSchema,
  type FinancingContract,
  type FinancingContractExtraction,
  type GarageState,
  type InsurancePolicy,
  type InsurancePolicyExtraction,
  type MaintenanceEntry,
  type MaintenanceInvoiceExtraction,
  type Vehicle,
  type VehicleRegistrationExtraction,
  type Warranty,
  type WarrantyExtraction,
} from '../domain/schemas';
import type { AnyExtractionEnvelope } from './types';

function createDeterministicEntityId(prefix: string, docId: string): string {
  return `${prefix}-${docId}`;
}

function markDocumentValidated(
  state: GarageState,
  documentId: string,
  entityId: string,
  nowIso: string
): GarageState['vaultDocuments'] {
  return state.vaultDocuments.map((doc) => {
    if (doc.id !== documentId) return doc;
    const linkedEntityIds = doc.linkedEntityIds.includes(entityId)
      ? doc.linkedEntityIds
      : [...doc.linkedEntityIds, entityId];
    return {
      ...doc,
      extractionStatus: 'validated' as const,
      linkedEntityIds,
      updatedAt: nowIso,
    };
  });
}

function applyVehicleRegistration(
  state: GarageState,
  vehicleId: string,
  documentId: string,
  payload: VehicleRegistrationExtraction,
  nowIso: string
): { state: GarageState; createdOrUpdatedEntityId: string } {
  const existing = state.vehicles.find((v) => v.id === vehicleId);

  const updatedVehicle: Vehicle = existing
    ? {
        ...existing,
        make: payload.make.value ?? existing.make,
        model: payload.model.value ?? existing.model,
        vin: payload.vin.value ?? existing.vin,
        plateNumber: payload.plateNumber.value ?? existing.plateNumber,
        firstRegistrationDate:
          payload.firstRegistrationDate.value ?? existing.firstRegistrationDate,
        registrationSerial:
          payload.registrationSerial.value ?? existing.registrationSerial,
        color: payload.color.value ?? existing.color,
        fuelType: payload.fuelType.value ?? existing.fuelType,
        powerKw: payload.powerKw.value ?? existing.powerKw,
        displacementCc: payload.displacementCc.value ?? existing.displacementCc,
        updatedAt: nowIso,
      }
    : {
        id: vehicleId,
        make: payload.make.value ?? 'Unknown',
        model: payload.model.value ?? 'Unknown',
        fuelType: payload.fuelType.value ?? 'other',
        vin: payload.vin.value ?? undefined,
        plateNumber: payload.plateNumber.value ?? undefined,
        firstRegistrationDate: payload.firstRegistrationDate.value ?? undefined,
        registrationSerial: payload.registrationSerial.value ?? undefined,
        color: payload.color.value ?? undefined,
        powerKw: payload.powerKw.value ?? undefined,
        displacementCc: payload.displacementCc.value ?? undefined,
        currentMileageKm: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

  const vehicles = existing
    ? state.vehicles.map((v) => (v.id === vehicleId ? updatedVehicle : v))
    : [...state.vehicles, updatedVehicle];

  return {
    createdOrUpdatedEntityId: vehicleId,
    state: {
      ...state,
      settings: {
        ...state.settings,
        activeVehicleId: state.settings.activeVehicleId ?? vehicleId,
      },
      vehicles,
      vaultDocuments: markDocumentValidated(
        state,
        documentId,
        vehicleId,
        nowIso
      ),
    },
  };
}

function applyInsurancePolicy(
  state: GarageState,
  vehicleId: string,
  documentId: string,
  payload: InsurancePolicyExtraction,
  nowIso: string
): { state: GarageState; createdOrUpdatedEntityId: string } {
  const policyId = createDeterministicEntityId('pol', documentId);
  const todayIso = nowIso.slice(0, 10);

  const policy: InsurancePolicy = {
    id: policyId,
    vehicleId,
    insurerName: payload.insurerName.value ?? 'Assureur',
    policyNumber: payload.policyNumber.value ?? undefined,
    policyRole: payload.policyRole.value ?? 'primary_auto',
    greenCardCode: payload.greenCardCode.value ?? undefined,
    excludedCountries: [],
    currency: payload.currency.value ?? state.settings.currency,
    startDate: payload.startDate.value ?? todayIso,
    endDate: payload.endDate.value ?? undefined,
    autoRenew: true,
    cancellationNoticeDays: payload.cancellationNoticeDays.value ?? undefined,
    annualPremium: payload.annualPremium.value ?? undefined,
    monthlyPremium: payload.monthlyPremium.value ?? undefined,
    paymentInterval: payload.paymentInterval.value ?? undefined,
    emergencyPhoneLocal: payload.emergencyPhoneLocal.value ?? undefined,
    emergencyPhoneAbroad: payload.emergencyPhoneAbroad.value ?? undefined,
    claimsPhone: payload.emergencyPhoneLocal.value ?? undefined,
    claimsEmail: payload.claimsEmail.value ?? undefined,
    cgaVersion: payload.cgaVersion.value ?? undefined,
    coverages: payload.coverages.map((c, idx) => ({
      id: `${policyId}-cov-${idx + 1}`,
      category: c.category,
      label: c.label,
      isCovered: c.isCovered,
      deductibleAmount: c.deductibleAmount,
      limitPerEvent: c.limitPerEvent,
      limitPerYear: c.limitPerYear,
      bonusProtected: c.bonusProtected,
      affectsBonus: null,
      policeReportRequired: c.policeReportRequired,
      preApprovalRequired: null,
      notes: c.notes,
      sourceDocumentId: documentId,
      sourceQuote: c.provenance?.quote,
    })),
    exclusions: (payload.exclusions.value ?? []).map((label, idx) => ({
      id: `${policyId}-exc-${idx + 1}`,
      label,
      sourceDocumentId: documentId,
    })),
    documentIds: [documentId],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const policies = [
    ...state.insurancePolicies.filter((p) => p.id !== policyId),
    policy,
  ];

  return {
    createdOrUpdatedEntityId: policyId,
    state: {
      ...state,
      insurancePolicies: policies,
      vaultDocuments: markDocumentValidated(
        state,
        documentId,
        policyId,
        nowIso
      ),
    },
  };
}

function applyFinancingContract(
  state: GarageState,
  vehicleId: string,
  documentId: string,
  payload: FinancingContractExtraction,
  nowIso: string
): { state: GarageState; createdOrUpdatedEntityId: string } {
  const contractId = createDeterministicEntityId('fin', documentId);
  const todayIso = nowIso.slice(0, 10);

  const contract: FinancingContract = {
    id: contractId,
    vehicleId,
    type: payload.financingType.value ?? 'leasing',
    lenderName: payload.lenderName.value ?? undefined,
    contractNumber: payload.contractNumber.value ?? undefined,
    lenderPhone: payload.lenderPhone.value ?? undefined,
    lenderEmail: payload.lenderEmail.value ?? undefined,
    dealerName: payload.dealerName.value ?? undefined,
    currency: payload.currency.value ?? state.settings.currency,
    signatureDate: payload.signatureDate.value ?? undefined,
    startDate: payload.startDate.value ?? todayIso,
    endDate: payload.endDate.value ?? undefined,
    durationMonths: payload.durationMonths.value ?? undefined,
    netVehiclePrice: payload.netVehiclePrice.value ?? undefined,
    downPayment: payload.downPayment.value ?? 0,
    securityDeposit: payload.securityDeposit.value ?? 0,
    monthlyPayment: payload.monthlyPayment.value ?? 0,
    nominalRatePct: payload.nominalRatePct.value ?? undefined,
    effectiveRatePct: payload.effectiveRatePct.value ?? undefined,
    residualValue: payload.residualValue.value ?? undefined,
    annualKmAllowance: payload.annualKmAllowance.value ?? undefined,
    excessKmFee: payload.excessKmFee.value ?? undefined,
    earlyTerminationNoticeDays:
      payload.earlyTerminationNoticeDays.value ?? undefined,
    damageNotificationThreshold:
      payload.damageNotificationThreshold.value ?? undefined,
    includedOptions: payload.includedOptions.value ?? [],
    amortizationSchedule: payload.amortizationSchedule.rows.map((r) => ({
      ...r,
      source: 'extracted' as const,
    })),
    documentIds: [documentId],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const financingContracts = [
    ...state.financingContracts.filter((c) => c.id !== contractId),
    contract,
  ];

  return {
    createdOrUpdatedEntityId: contractId,
    state: {
      ...state,
      financingContracts,
      vaultDocuments: markDocumentValidated(
        state,
        documentId,
        contractId,
        nowIso
      ),
    },
  };
}

function applyWarrantyCertificate(
  state: GarageState,
  vehicleId: string,
  documentId: string,
  payload: WarrantyExtraction,
  nowIso: string
): { state: GarageState; createdOrUpdatedEntityId: string } {
  const warrantyId = createDeterministicEntityId('war', documentId);
  const todayIso = nowIso.slice(0, 10);

  const warranty: Warranty = {
    id: warrantyId,
    vehicleId,
    title: payload.title.value ?? 'Garantie',
    provider: payload.provider.value ?? 'Prestataire',
    category: payload.category.value ?? 'other',
    startDate: payload.startDate.value ?? todayIso,
    endDate: payload.endDate.value ?? todayIso,
    maxKm: payload.maxKm.value ?? undefined,
    coverageSummary: payload.coverageSummary.value ?? undefined,
    documentId,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const warranties = [
    ...state.warranties.filter((w) => w.id !== warrantyId),
    warranty,
  ];

  return {
    createdOrUpdatedEntityId: warrantyId,
    state: {
      ...state,
      warranties,
      vaultDocuments: markDocumentValidated(
        state,
        documentId,
        warrantyId,
        nowIso
      ),
    },
  };
}

function applyMaintenanceInvoice(
  state: GarageState,
  vehicleId: string,
  documentId: string,
  payload: MaintenanceInvoiceExtraction,
  nowIso: string
): { state: GarageState; createdOrUpdatedEntityId: string } {
  const entryId = createDeterministicEntityId('mnt', documentId);
  const todayIso = nowIso.slice(0, 10);
  const targetVehicle = state.vehicles.find((v) => v.id === vehicleId);
  const invoiceKm =
    payload.odometerKm.value ?? targetVehicle?.currentMileageKm ?? 0;

  const entry: MaintenanceEntry = {
    id: entryId,
    vehicleId,
    date: payload.date.value ?? todayIso,
    odometerKm: invoiceKm,
    category: payload.category.value ?? 'service',
    title: payload.title.value ?? 'Entretien',
    details: payload.lineItems.value?.join('\n'),
    cost: payload.totalAmount.value ?? 0,
    currency: payload.currency.value ?? state.settings.currency,
    performedBy: payload.providerName.value ?? undefined,
    receiptDocId: documentId,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const vehicles = state.vehicles.map((v) => {
    if (v.id !== vehicleId) return v;
    if (invoiceKm <= v.currentMileageKm) return v;
    return {
      ...v,
      currentMileageKm: invoiceKm,
      lastMileageDate: entry.date,
      updatedAt: nowIso,
    };
  });

  const maintenanceEntries = [
    ...state.maintenanceEntries.filter((m) => m.id !== entryId),
    entry,
  ];

  return {
    createdOrUpdatedEntityId: entryId,
    state: {
      ...state,
      vehicles,
      maintenanceEntries,
      vaultDocuments: markDocumentValidated(
        state,
        documentId,
        entryId,
        nowIso
      ),
    },
  };
}

/**
 * Stage 3 Human-in-the-loop commit bridge:
 * Applies a human-reviewed ExtractionEnvelope into GarageState immutably
 * and validates the entire resulting GarageState with Zod before persistence.
 */
export function applyValidatedExtractionToGarage(params: {
  state: GarageState;
  vehicleId: string;
  envelope: AnyExtractionEnvelope;
  nowIso?: string;
}): { nextState: GarageState; entityId: string } {
  const {
    state,
    vehicleId,
    envelope,
    nowIso = new Date().toISOString(),
  } = params;

  let result: { state: GarageState; createdOrUpdatedEntityId: string };

  switch (envelope.detectedKind) {
    case 'vehicle_registration':
      result = applyVehicleRegistration(
        state,
        vehicleId,
        envelope.documentId,
        envelope.payload as VehicleRegistrationExtraction,
        nowIso
      );
      break;
    case 'insurance_policy':
      result = applyInsurancePolicy(
        state,
        vehicleId,
        envelope.documentId,
        envelope.payload as InsurancePolicyExtraction,
        nowIso
      );
      break;
    case 'financing_contract':
      result = applyFinancingContract(
        state,
        vehicleId,
        envelope.documentId,
        envelope.payload as FinancingContractExtraction,
        nowIso
      );
      break;
    case 'warranty_certificate':
      result = applyWarrantyCertificate(
        state,
        vehicleId,
        envelope.documentId,
        envelope.payload as WarrantyExtraction,
        nowIso
      );
      break;
    case 'maintenance_invoice':
    case 'other':
      result = applyMaintenanceInvoice(
        state,
        vehicleId,
        envelope.documentId,
        envelope.payload as MaintenanceInvoiceExtraction,
        nowIso
      );
      break;
  }

  return {
    nextState: GarageStateSchema.parse(result.state),
    entityId: result.createdOrUpdatedEntityId,
  };
}
