import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  createEmptyGarageState,
  type DocumentKind,
  type GarageState,
  type VaultDocumentMeta,
  type Vehicle,
} from '../domain/schemas';
import {
  DocumentSecurityError,
  applyValidatedExtractionToGarage,
  type AnyExtractionEnvelope,
} from '../intelligence';
import i18n from '../i18n';
import { AppLockManager } from '../native';
import {
  EncryptedDocumentVault,
  EncryptedIndexedDbStorage,
} from '../storage';
import {
  getSecurityRejectionI18nKey,
  ingestAndAnalyzeFile,
  reanalyzeExtractedText,
  reanalyzeVaultDocument,
  type IngestedDocumentResult,
} from '../features/vault/documentIngestion';

export type StorageStatus = 'loading' | 'ready' | 'error';

export type AppTabId =
  | 'dashboard'
  | 'insurance'
  | 'maintenance'
  | 'financing'
  | 'documents'
  | 'incident'
  | 'settings';

export interface PendingReviewState {
  vehicleId: string;
  filename: string;
  result: IngestedDocumentResult;
}

export interface GarageContextValue {
  state: GarageState;
  activeVehicle: Vehicle | null;
  status: StorageStatus;
  errorMessage: string | null;
  isLocked: boolean;
  appLock: AppLockManager;
  unlockWithPin: (pin: string) => Promise<boolean>;
  unlockWithBiometrics: () => Promise<boolean>;
  enableAppLock: (pin: string) => Promise<void>;
  disableAppLock: () => Promise<void>;
  activeTab: AppTabId;
  setActiveTab: (tab: AppTabId) => void;
  vault: EncryptedDocumentVault;
  toast: string | null;
  showToast: (message: string) => void;
  isAnalyzingDocument: boolean;
  analysisStage: string | null;
  uploadSecurityError: string | null;
  clearUploadSecurityError: () => void;
  pendingReview: PendingReviewState | null;
  ingestDocumentForActiveVehicle: (
    file: File,
    hintKind?: DocumentKind,
    onProgress?: (stage: string) => void
  ) => Promise<IngestedDocumentResult | null>;
  reanalyzeStoredDocument: (
    doc: VaultDocumentMeta,
    hintKind?: DocumentKind,
    onProgress?: (stage: string) => void
  ) => Promise<IngestedDocumentResult | null>;
  changePendingReviewKind: (kind: DocumentKind) => Promise<void>;
  confirmPendingExtraction: (editedEnvelope: AnyExtractionEnvelope) => Promise<void>;
  dismissPendingExtraction: () => void;
  updateState: (updater: (prev: GarageState) => GarageState) => Promise<void>;
  replaceState: (next: GarageState) => Promise<void>;
  purgeAll: () => Promise<void>;
}

const GarageContext = createContext<GarageContextValue | null>(null);

export const GarageProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const storage = useMemo(() => new EncryptedIndexedDbStorage(), []);
  const vault = useMemo(() => new EncryptedDocumentVault(), []);
  const appLock = useMemo(() => new AppLockManager(), []);

  const [state, setState] = useState<GarageState>(() =>
    createEmptyGarageState()
  );
  const stateRef = useRef<GarageState>(state);
  const [status, setStatus] = useState<StorageStatus>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLocked, setIsLocked] = useState(false);
  const [activeTab, setActiveTabState] = useState<AppTabId>('dashboard');
  const [isAnalyzingDocument, setIsAnalyzingDocument] = useState(false);
  const [analysisStage, setAnalysisStage] = useState<string | null>(null);
  const [uploadSecurityError, setUploadSecurityError] = useState<string | null>(
    null
  );
  const isAnalyzingRef = useRef(false);
  const clearUploadSecurityError = useCallback(
    () => setUploadSecurityError(null),
    []
  );
  const [toast, setToast] = useState<string | null>(null);
  const [pendingReview, setPendingReview] =
    useState<PendingReviewState | null>(null);

  const setActiveTab = useCallback((tab: AppTabId) => {
    if (isAnalyzingRef.current) return;
    setActiveTabState(tab);
  }, []);

  useEffect(() => {
    if (!isAnalyzingDocument && !pendingReview) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isAnalyzingDocument, pendingReview]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((curr) => (curr === message ? null : curr));
    }, 3200);
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [loaded, hasPin] = await Promise.all([
          storage.loadGarageState(),
          appLock.hasPinConfigured(),
        ]);
        if (!active) return;
        stateRef.current = loaded;
        setState(loaded);
        setIsLocked(loaded.settings.biometricLockEnabled && hasPin);
        setStatus('ready');
      } catch (err) {
        if (!active) return;
        setErrorMessage(
          err instanceof Error ? err.message : 'Storage initialization failed'
        );
        setStatus('error');
      }
    })();

    return () => {
      active = false;
    };
  }, [storage, appLock]);

  const replaceState = useCallback(
    async (next: GarageState) => {
      await storage.saveGarageState(next);
      stateRef.current = next;
      setState(next);
    },
    [storage]
  );

  const updateState = useCallback(
    async (updater: (prev: GarageState) => GarageState) => {
      const next = updater(stateRef.current);
      await storage.saveGarageState(next);
      stateRef.current = next;
      setState(next);
    },
    [storage]
  );

  const unlockWithPin = useCallback(
    async (pin: string) => {
      const ok = await appLock.verifyPin(pin);
      if (ok) setIsLocked(false);
      return ok;
    },
    [appLock]
  );

  const unlockWithBiometrics = useCallback(async () => {
    const ok = await appLock.tryBiometricUnlock('Car360');
    if (ok) setIsLocked(false);
    return ok;
  }, [appLock]);

  const enableAppLock = useCallback(
    async (pin: string) => {
      await appLock.setPin(pin);
      await updateState((prev) => ({
        ...prev,
        settings: { ...prev.settings, biometricLockEnabled: true },
      }));
    },
    [appLock, updateState]
  );

  const disableAppLock = useCallback(async () => {
    await appLock.clearLock();
    await updateState((prev) => ({
      ...prev,
      settings: { ...prev.settings, biometricLockEnabled: false },
    }));
    setIsLocked(false);
  }, [appLock, updateState]);

  const purgeAll = useCallback(async () => {
    await Promise.all([
      storage.purgeAllData(),
      appLock.clearLock(),
      // Also release any legacy local LLM IndexedDB database from earlier versions
      new Promise<void>((resolve) => {
        if (typeof indexedDB === 'undefined') {
          resolve();
          return;
        }
        const req = indexedDB.deleteDatabase('car360_local_models_db');
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
        req.onblocked = () => resolve();
      }),
    ]);
    const fresh = createEmptyGarageState();
    stateRef.current = fresh;
    setState(fresh);
    setIsLocked(false);
    setPendingReview(null);
    setActiveTabState('dashboard');
  }, [storage, appLock]);

  const activeVehicle = useMemo(() => {
    if (state.vehicles.length === 0) return null;
    if (state.settings.activeVehicleId) {
      const found = state.vehicles.find(
        (v) => v.id === state.settings.activeVehicleId
      );
      if (found) return found;
    }
    return state.vehicles[0] ?? null;
  }, [state.vehicles, state.settings.activeVehicleId]);

  const ingestDocumentForActiveVehicle = useCallback(
    async (
      file: File,
      hintKind?: DocumentKind,
      onProgress?: (stage: string) => void
    ): Promise<IngestedDocumentResult | null> => {
      const vehicleId =
        stateRef.current.settings.activeVehicleId ??
        stateRef.current.vehicles[0]?.id;
      if (!vehicleId) return null;

      const vehicle = stateRef.current.vehicles.find((v) => v.id === vehicleId);
      isAnalyzingRef.current = true;
      setIsAnalyzingDocument(true);
      setAnalysisStage('pdf');
      setUploadSecurityError(null);
      try {
        const result = await ingestAndAnalyzeFile({
          file,
          vehicleId,
          vault,
          hintKind,
          countryCode: stateRef.current.settings.countryCode,
          knownPlateNumber: vehicle?.plateNumber,
          onProgress: (stage) => {
            setAnalysisStage(stage);
            onProgress?.(stage);
          },
        });

        await updateState((prev) => ({
          ...prev,
          vaultDocuments: [result.meta, ...prev.vaultDocuments],
        }));

        if (result.envelope) {
          setPendingReview({
            vehicleId,
            filename: file.name,
            result,
          });
        } else if (result.errorMessage) {
          showToast(result.errorMessage);
        }

        return result;
      } catch (err) {
        if (err instanceof DocumentSecurityError) {
          const msg = i18n.t(getSecurityRejectionI18nKey(err.reasonCode));
          setUploadSecurityError(msg);
          showToast(msg);
          return null;
        }
        throw err;
      } finally {
        isAnalyzingRef.current = false;
        setIsAnalyzingDocument(false);
        setAnalysisStage(null);
      }
    },
    [vault, updateState, showToast]
  );

  const reanalyzeStoredDocument = useCallback(
    async (
      doc: VaultDocumentMeta,
      hintKind?: DocumentKind,
      onProgress?: (stage: string) => void
    ): Promise<IngestedDocumentResult | null> => {
      const vehicle = stateRef.current.vehicles.find(
        (v) => v.id === doc.vehicleId
      );
      isAnalyzingRef.current = true;
      setIsAnalyzingDocument(true);
      setAnalysisStage('pdf');
      try {
        const result = await reanalyzeVaultDocument({
          meta: doc,
          vault,
          hintKind,
          countryCode: stateRef.current.settings.countryCode,
          knownPlateNumber: vehicle?.plateNumber,
          onProgress: (stage) => {
            setAnalysisStage(stage);
            onProgress?.(stage);
          },
        });
        if (!result) return null;

        await updateState((prev) => ({
          ...prev,
          vaultDocuments: prev.vaultDocuments.map((d) =>
            d.id === doc.id ? result.meta : d
          ),
        }));

        if (result.envelope) {
          setPendingReview({
            vehicleId: doc.vehicleId,
            filename: doc.originalFilename,
            result,
          });
        } else if (result.errorMessage) {
          showToast(result.errorMessage);
        }

        return result;
      } catch (err) {
        if (err instanceof DocumentSecurityError) {
          const msg = i18n.t(getSecurityRejectionI18nKey(err.reasonCode));
          setUploadSecurityError(msg);
          showToast(msg);
          return null;
        }
        throw err;
      } finally {
        isAnalyzingRef.current = false;
        setIsAnalyzingDocument(false);
        setAnalysisStage(null);
      }
    },
    [vault, updateState, showToast]
  );

  const changePendingReviewKind = useCallback(
    async (kind: DocumentKind) => {
      if (!pendingReview?.result.ocrResult) return;
      const vehicle = stateRef.current.vehicles.find(
        (v) => v.id === pendingReview.vehicleId
      );
      const nextEnvelope = await reanalyzeExtractedText({
        documentId: pendingReview.result.meta.id,
        ocrResult: pendingReview.result.ocrResult,
        kind,
        countryCode: stateRef.current.settings.countryCode,
        filename: pendingReview.filename,
        knownPlateNumber: vehicle?.plateNumber,
      });
      setPendingReview((curr) =>
        curr
          ? {
              ...curr,
              result: {
                ...curr.result,
                meta: { ...curr.result.meta, kind },
                envelope: nextEnvelope,
              },
            }
          : null
      );
    },
    [pendingReview]
  );

  const confirmPendingExtraction = useCallback(
    async (editedEnvelope: AnyExtractionEnvelope) => {
      if (!pendingReview) return;
      const { vehicleId } = pendingReview;
      await updateState(
        (prev) =>
          applyValidatedExtractionToGarage({
            state: prev,
            vehicleId,
            envelope: editedEnvelope,
          }).nextState
      );
      setPendingReview(null);
    },
    [pendingReview, updateState]
  );

  const dismissPendingExtraction = useCallback(() => {
    setPendingReview(null);
  }, []);

  const value = useMemo<GarageContextValue>(
    () => ({
      state,
      activeVehicle,
      status,
      errorMessage,
      isLocked,
      appLock,
      unlockWithPin,
      unlockWithBiometrics,
      enableAppLock,
      disableAppLock,
      activeTab,
      setActiveTab,
      vault,
      toast,
      showToast,
      isAnalyzingDocument,
      analysisStage,
      uploadSecurityError,
      clearUploadSecurityError,
      pendingReview,
      ingestDocumentForActiveVehicle,
      reanalyzeStoredDocument,
      changePendingReviewKind,
      confirmPendingExtraction,
      dismissPendingExtraction,
      updateState,
      replaceState,
      purgeAll,
    }),
    [
      state,
      activeVehicle,
      status,
      errorMessage,
      isLocked,
      appLock,
      unlockWithPin,
      unlockWithBiometrics,
      enableAppLock,
      disableAppLock,
      activeTab,
      setActiveTab,
      vault,
      toast,
      showToast,
      isAnalyzingDocument,
      analysisStage,
      uploadSecurityError,
      clearUploadSecurityError,
      pendingReview,
      ingestDocumentForActiveVehicle,
      reanalyzeStoredDocument,
      changePendingReviewKind,
      confirmPendingExtraction,
      dismissPendingExtraction,
      updateState,
      replaceState,
      purgeAll,
    ]
  );

  return (
    <GarageContext.Provider value={value}>{children}</GarageContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export function useGarage(): GarageContextValue {
  const ctx = useContext(GarageContext);
  if (!ctx) {
    throw new Error('useGarage must be used within GarageProvider');
  }
  return ctx;
}
