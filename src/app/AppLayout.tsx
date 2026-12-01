import React from 'react';
import {
  Car,
  FolderLock,
  Landmark,
  LayoutDashboard,
  Lock,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useGarage, type AppTabId } from './GarageProvider';

interface NavItem {
  id: AppTabId;
  labelKey: string;
  icon: React.ComponentType<{ className?: string }>;
}

const PRIMARY_NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', labelKey: 'nav.dashboard', icon: LayoutDashboard },
  { id: 'incident', labelKey: 'nav.incident', icon: ShieldAlert },
  { id: 'insurance', labelKey: 'nav.insurance', icon: ShieldCheck },
  { id: 'financing', labelKey: 'nav.financing', icon: Landmark },
  { id: 'maintenance', labelKey: 'nav.maintenance', icon: Wrench },
  { id: 'documents', labelKey: 'nav.documents', icon: FolderLock },
];

export const AppLayout: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { t } = useTranslation();
  const {
    state,
    activeVehicle,
    activeTab,
    setActiveTab,
    updateState,
    toast,
  } = useGarage();

  return (
    <div className="min-h-screen bg-[#0B0F17] text-[#F5F7FA] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-white/10 lg:bg-[#0D121D] lg:p-4 lg:justify-between shrink-0">
        <div className="space-y-6">
          <div className="flex items-center gap-2.5 px-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#2563EB]/20 text-[#60A5FA]">
              <Car className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-semibold tracking-tight">
                {t('app.name')}
              </div>
              <div className="text-[10px] text-emerald-400 flex items-center gap-1">
                <Lock className="h-2.5 w-2.5" />
                AES-256-GCM
              </div>
            </div>
          </div>

          <nav className="space-y-1" aria-label="Navigation principale">
            {[
              ...PRIMARY_NAV_ITEMS,
              { id: 'settings' as AppTabId, labelKey: 'nav.settings', icon: Settings },
            ].map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#2563EB] text-white'
                      : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{t(item.labelKey)}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-[11px] text-slate-400">
          {t('app.offlineBadge')}
        </div>
      </aside>

      {/* Main content area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-white/10 bg-[#0B0F17]/90 px-4 py-3 backdrop-blur-md">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2563EB]/20 text-[#60A5FA] lg:hidden">
              <Car className="h-4 w-4" />
            </div>

            {state.vehicles.length > 1 ? (
              <select
                aria-label={t('app.vehicleSelector')}
                value={activeVehicle?.id ?? ''}
                onChange={(e) =>
                  updateState((prev) => ({
                    ...prev,
                    settings: {
                      ...prev.settings,
                      activeVehicleId: e.target.value,
                    },
                  }))
                }
                className="rounded-lg border border-white/12 bg-[#141B2D] px-2.5 py-1.5 text-xs font-medium text-white"
              >
                {state.vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.nickname || `${v.make} ${v.model}`}
                  </option>
                ))}
              </select>
            ) : (
              <div className="truncate text-sm font-semibold">
                {activeVehicle
                  ? activeVehicle.nickname ||
                    `${activeVehicle.make} ${activeVehicle.model}`
                  : t('app.name')}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            aria-label={t('nav.settings')}
            className={`rounded-xl p-2 transition-colors lg:hidden cursor-pointer ${
              activeTab === 'settings'
                ? 'bg-[#2563EB] text-white'
                : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <Settings className="h-4 w-4" />
          </button>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-5 pb-24 lg:px-8 lg:py-7 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Navigation mobile"
        className="fixed bottom-0 inset-x-0 z-30 border-t border-white/10 bg-[#0D121D]/95 backdrop-blur-md lg:hidden"
      >
        <div className="grid grid-cols-6 px-1 py-1.5">
          {PRIMARY_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'text-[#60A5FA]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="truncate max-w-[56px]">
                  {t(item.labelKey)}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-20 lg:bottom-6 right-4 z-50 rounded-xl border border-emerald-500/30 bg-[#101624] px-4 py-2.5 text-xs font-medium text-emerald-200 shadow-xl"
        >
          {toast}
        </div>
      )}
    </div>
  );
};
