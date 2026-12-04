import React from 'react';
import { Lock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { DashboardView } from '../features/dashboard/DashboardView';
import { FinancingView } from '../features/financing/FinancingView';
import { IncidentGuideView } from '../features/incident-guide/IncidentGuideView';
import { InsuranceView } from '../features/insurance/InsuranceView';
import { MaintenanceView } from '../features/maintenance/MaintenanceView';
import { OnboardingFlow } from '../features/onboarding/OnboardingFlow';
import { SettingsView } from '../features/settings/SettingsView';
import { DocumentsVaultView } from '../features/vault/DocumentsVaultView';
import { ExtractionReviewModal } from '../features/vault/ExtractionReviewModal';
import { AppLayout } from './AppLayout';
import { GarageProvider, useGarage } from './GarageProvider';
import { LockScreen } from './LockScreen';

const ActiveTabScreen: React.FC = () => {
  const { activeTab } = useGarage();

  switch (activeTab) {
    case 'dashboard':
      return <DashboardView />;
    case 'insurance':
      return <InsuranceView />;
    case 'maintenance':
      return <MaintenanceView />;
    case 'financing':
      return <FinancingView />;
    case 'documents':
      return <DocumentsVaultView />;
    case 'incident':
      return <IncidentGuideView />;
    case 'settings':
      return <SettingsView />;
  }
};

const RootRouter: React.FC = () => {
  const { t } = useTranslation();
  const {
    state,
    status,
    errorMessage,
    isLocked,
    pendingReview,
    changePendingReviewKind,
    confirmPendingExtraction,
    dismissPendingExtraction,
  } = useGarage();

  if (status === 'loading') {
    return (
      <main className="min-h-dvh bg-[#05070B] text-[#F3F5F8] flex items-center justify-center p-6">
        <div className="flex items-center gap-2.5 text-xs text-slate-400">
          <Lock className="h-4 w-4 text-emerald-400 animate-pulse" />
          <span>{t('app.loading')}</span>
        </div>
      </main>
    );
  }

  if (status === 'error') {
    return (
      <main className="min-h-dvh bg-[#05070B] text-[#F3F5F8] flex items-center justify-center p-6">
        <div className="max-w-sm rounded-[6px] border border-rose-500/40 bg-rose-500/10 p-4 text-xs space-y-1.5">
          <h1 className="font-semibold text-rose-200">{t('app.errorTitle')}</h1>
          <p className="text-slate-300">{errorMessage}</p>
        </div>
      </main>
    );
  }

  if (isLocked) {
    return <LockScreen />;
  }

  if (!state.settings.onboardingCompleted || state.vehicles.length === 0) {
    return <OnboardingFlow />;
  }

  return (
    <>
      <AppLayout>
        <ActiveTabScreen />
      </AppLayout>

      <ExtractionReviewModal
        open={Boolean(pendingReview)}
        filename={pendingReview?.filename ?? ''}
        envelope={pendingReview?.result.envelope ?? null}
        ocrResult={pendingReview?.result.ocrResult ?? null}
        needsOcr={pendingReview?.result.needsOcr ?? false}
        countryCode={state.settings.countryCode}
        onChangeKind={(kind) => changePendingReviewKind(kind)}
        onConfirm={confirmPendingExtraction}
        onStoreOnly={dismissPendingExtraction}
      />
    </>
  );
};

export function App() {
  return (
    <GarageProvider>
      <RootRouter />
    </GarageProvider>
  );
}

export default App;
