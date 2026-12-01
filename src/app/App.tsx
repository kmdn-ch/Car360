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

const ActiveTabScreen: React.FC = () => {
  const { activeTab } = useGarage();

  switch (activeTab) {
    case 'dashboard':
      return <DashboardView />;
    case 'incident':
      return <IncidentGuideView />;
    case 'insurance':
      return <InsuranceView />;
    case 'financing':
      return <FinancingView />;
    case 'maintenance':
      return <MaintenanceView />;
    case 'documents':
      return <DocumentsVaultView />;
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
    pendingReview,
    confirmPendingExtraction,
    dismissPendingExtraction,
  } = useGarage();

  if (status === 'loading') {
    return (
      <main className="min-h-screen bg-[#0B0F17] text-[#F5F7FA] flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-sm text-slate-300">
          <Lock className="h-5 w-5 text-emerald-400 animate-pulse" />
          <span>{t('app.loading')}</span>
        </div>
      </main>
    );
  }

  if (status === 'error') {
    return (
      <main className="min-h-screen bg-[#0B0F17] text-[#F5F7FA] flex items-center justify-center p-6">
        <div className="max-w-md rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm space-y-2">
          <h1 className="font-semibold text-rose-200">{t('app.errorTitle')}</h1>
          <p className="text-xs text-slate-300">{errorMessage}</p>
        </div>
      </main>
    );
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
        needsOcr={pendingReview?.result.needsOcr ?? false}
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
