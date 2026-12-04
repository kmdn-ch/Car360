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
  nowIso: string,
  kind?: GarageState['vaultDocuments'][number]['kind']
): GarageState['vaultDocuments'] {
  return state.vaultDocuments.map((doc) => {
    if (doc.id !== documentId) return doc;
    const linkedEntityIds = doc.linkedEntityIds.includes(entityId)
      ? doc.linkedEntityIds
      : [...doc.linkedEntityIds, entityId];
    return {
      ...doc,
      kind: kind ?? doc.kind,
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
  const derivedYear = payload.firstRegistrationDate.value
    ? Number.parseInt(payload.firstRegistrationDate.value.slice(0, 4), 10)
    : undefined;
  const validDerivedYear =
    derivedYear !== undefined &&
    Number.isFinite(derivedYear) &&
    derivedYear >= 1900 &&
    derivedYear <= 2100
      ? derivedYear
      : undefined;

  const updatedVehicle: Vehicle = existing
    ? {
        ...existing,
        make: payload.make.value ?? existing.make,
        model: payload.model.value ?? existing.model,
        vehicleType: payload.vehicleType.value ?? existing.vehicleType,
        year: existing.year ?? validDerivedYear,
        vin: payload.vin.value ?? existing.vin,
        plateNumber: payload.plateNumber.value ?? existing.plateNumber,
        firstRegistrationDate:
          payload.firstRegistrationDate.value ?? existing.firstRegistrationDate,
        lastInspectionDate:
          payload.lastInspectionDate.value ?? existing.lastInspectionDate,
        registrationSerial:
          payload.registrationSerial.value ?? existing.registrationSerial,
        color: payload.color.value ?? existing.color,
        fuelType: payload.fuelType.value ?? existing.fuelType,
        powerKw: payload.powerKw.value ?? existing.powerKw,
        displacementCc: payload.displacementCc.value ?? existing.displacementCc,
        grossWeightKg: payload.grossWeightKg.value ?? existing.grossWeightKg,
        seatsCount: payload.seatsCount.value ?? existing.seatsCount,
        updatedAt: nowIso,
      }
    : {
        id: vehicleId,
        make: payload.make.value ?? 'Unknown',
        model: payload.model.value ?? 'Unknown',
        vehicleType: payload.vehicleType.value ?? undefined,
        year: validDerivedYear,
        fuelType: payload.fuelType.value ?? 'other',
        vin: payload.vin.value ?? undefined,
        plateNumber: payload.plateNumber.value ?? undefined,
        firstRegistrationDate: payload.firstRegistrationDate.value ?? undefined,
        lastInspectionDate: payload.lastInspectionDate.value ?? undefined,
        registrationSerial: payload.registrationSerial.value ?? undefined,
        color: payload.color.value ?? undefined,
        powerKw: payload.powerKw.value ?? undefined,
        displacementCc: payload.displacementCc.value ?? undefined,
        grossWeightKg: payload.grossWeightKg.value ?? undefined,
        seatsCount: payload.seatsCount.value ?? undefined,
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
        nowIso,
        'vehicle_registration'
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
    claimsPhone:
      payload.emergencyPhoneLocal.value ??
      payload.emergencyPhoneAbroad.value ??
      undefined,
    claimsEmail: payload.claimsEmail.value ?? undefined,
    claimsProcedure: payload.claimsProcedure.value ?? undefined,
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
        nowIso,
        'insurance_policy'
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
  const existing = state.financingContracts.find(
    (c) => c.vehicleId === vehicleId
  );
  const contractId = existing?.id ?? createDeterministicEntityId('fin', documentId);
  const todayIso = nowIso.slice(0, 10);

  const extractedRows = payload.amortizationSchedule.rows.map((r) => ({
    ...r,
    source: 'extracted' as const,
  }));

  const mergedDocIds = existing
    ? existing.documentIds.includes(documentId)
      ? existing.documentIds
      : [...existing.documentIds, documentId]
    : [documentId];

  const contract: FinancingContract = {
    id: contractId,
    vehicleId,
    type: payload.financingType.value ?? existing?.type ?? 'leasing',
    lenderName: payload.lenderName.value ?? existing?.lenderName,
    contractNumber: payload.contractNumber.value ?? existing?.contractNumber,
    lenderPhone: payload.lenderPhone.value ?? existing?.lenderPhone,
    lenderEmail: payload.lenderEmail.value ?? existing?.lenderEmail,
    dealerName: payload.dealerName.value ?? existing?.dealerName,
    currency:
      payload.currency.value ?? existing?.currency ?? state.settings.currency,
    signatureDate: payload.signatureDate.value ?? existing?.signatureDate,
    startDate: payload.startDate.value ?? existing?.startDate ?? todayIso,
    endDate: payload.endDate.value ?? existing?.endDate,
    durationMonths: payload.durationMonths.value ?? existing?.durationMonths,
    netVehiclePrice: payload.netVehiclePrice.value ?? existing?.netVehiclePrice,
    downPayment: payload.downPayment.value ?? existing?.downPayment ?? 0,
    securityDeposit:
      payload.securityDeposit.value ?? existing?.securityDeposit ?? 0,
    monthlyPayment:
      payload.monthlyPayment.value ?? existing?.monthlyPayment ?? 0,
    nominalRatePct: payload.nominalRatePct.value ?? existing?.nominalRatePct,
    effectiveRatePct:
      payload.effectiveRatePct.value ?? existing?.effectiveRatePct,
    residualValue: payload.residualValue.value ?? existing?.residualValue,
    annualKmAllowance:
      payload.annualKmAllowance.value ?? existing?.annualKmAllowance,
    excessKmFee: payload.excessKmFee.value ?? existing?.excessKmFee,
    earlyTerminationNoticeDays:
      payload.earlyTerminationNoticeDays.value ??
      existing?.earlyTerminationNoticeDays,
    damageNotificationThreshold:
      payload.damageNotificationThreshold.value ??
      existing?.damageNotificationThreshold,
    includedOptions:
      payload.includedOptions.value && payload.includedOptions.value.length > 0
        ? payload.includedOptions.value
        : (existing?.includedOptions ?? []),
    amortizationSchedule:
      extractedRows.length > 0
        ? extractedRows
        : (existing?.amortizationSchedule ?? []),
    documentIds: mergedDocIds,
    createdAt: existing?.createdAt ?? nowIso,
    updatedAt: nowIso,
  };

  const financingContracts = existing
    ? state.financingContracts.map((c) => (c.id === contractId ? contract : c))
    : [...state.financingContracts, contract];

  return {
    createdOrUpdatedEntityId: contractId,
    state: {
      ...state,
      financingContracts,
      vaultDocuments: markDocumentValidated(
        state,
        documentId,
        contractId,
        nowIso,
        'financing_contract'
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
    policyNumber: payload.policyNumber.value ?? undefined,
    category: payload.category.value ?? 'other',
    startDate: payload.startDate.value ?? todayIso,
    endDate: payload.endDate.value ?? todayIso,
    maxKm: payload.maxKm.value ?? undefined,
    coverageSummary: payload.coverageSummary.value ?? undefined,
    claimsPhone: payload.claimsPhone.value ?? undefined,
    claimsEmail: payload.claimsEmail.value ?? undefined,
    claimsProcedure: payload.claimsProcedure.value ?? undefined,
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
