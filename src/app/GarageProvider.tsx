import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  createEmptyGarageState,
  type GarageState,
} from '../domain/schemas';
import {
  EncryptedDocumentVault,
  EncryptedIndexedDbStorage,
} from '../storage';

export type StorageStatus = 'loading' | 'ready' | 'error';

export interface GarageContextValue {
  state: GarageState;
  status: StorageStatus;
  errorMessage: string | null;
  vault: EncryptedDocumentVault;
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

  const [state, setState] = useState<GarageState>(() =>
    createEmptyGarageState()
  );
  const [status, setStatus] = useState<StorageStatus>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const loaded = await storage.loadGarageState();
        if (!active) return;
        setState(loaded);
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
  }, [storage]);

  const replaceState = useCallback(
    async (next: GarageState) => {
      await storage.saveGarageState(next);
      setState(next);
    },
    [storage]
  );

  const updateState = useCallback(
    async (updater: (prev: GarageState) => GarageState) => {
      let computed: GarageState | null = null;
      setState((prev) => {
        computed = updater(prev);
        return computed;
      });
      if (computed) {
        await storage.saveGarageState(computed);
      }
    },
    [storage]
  );

  const purgeAll = useCallback(async () => {
    await storage.purgeAllData();
    setState(createEmptyGarageState());
  }, [storage]);

  const value = useMemo<GarageContextValue>(
    () => ({
      state,
      status,
      errorMessage,
      vault,
      updateState,
      replaceState,
      purgeAll,
    }),
    [state, status, errorMessage, vault, updateState, replaceState, purgeAll]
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
