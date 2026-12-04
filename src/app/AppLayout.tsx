import React, { useState } from 'react';
import {
  ArrowLeft,
  FolderClosed,
  Landmark,
  LayoutGrid,
  Pencil,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { VehicleEditModal } from '../features/vehicles/VehicleEditModal';
import { BrandBadge } from '../shared/components/BrandBadge';
import { useGarage, type AppTabId } from './GarageProvider';

interface NavItem {
  id: AppTabId;
  labelKey: string;
  icon: React.ComponentType<{ className?: string }>;
  accent?: boolean;
}

const BOTTOM_TABS: NavItem[] = [
  { id: 'dashboard', labelKey: 'nav.dashboard', icon: LayoutGrid },
  { id: 'insurance', labelKey: 'nav.insurance', icon: ShieldCheck },
  { id: 'maintenance', labelKey: 'nav.maintenance', icon: Wrench },
  { id: 'financing', labelKey: 'nav.financing', icon: Landmark },
  { id: 'documents', labelKey: 'nav.documents', icon: FolderClosed },
];

/**
 * Pure Android / iOS mobile-native application shell.
 * No desktop webapp sidebar; centered in a native 430px mobile frame on wide displays.
 */
export const AppLayout: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { t } = useTranslation();
  const {
    state,
    activeVehicle,
    activeTab,
    setActiveTab,
    isAnalyzingDocument,
    updateState,
    toast,
  } = useGarage();

  const isSettings = activeTab === 'settings';
  const isIncident = activeTab === 'incident';
  const isSecondaryScreen = isSettings || isIncident;
  const [editVehicleOpen, setEditVehicleOpen] = useState(false);

  return (
    <div className="min-h-dvh w-full bg-[#05070B] flex justify-center">
      <div className="relative flex min-h-dvh w-full max-w-[430px] flex-col bg-[#080B12] text-[#F3F5F8] sm:border-x sm:border-white/[0.08]">
        {/* Native Compact Top App Bar */}
        <header className="sticky top-0 z-30 safe-top border-b border-white/[0.08] bg-[#080B12]/95 backdrop-blur-md">
          <div className="flex h-13 items-center justify-between gap-3 px-4">
            <div className="flex items-center gap-2.5 min-w-0">
              {isSecondaryScreen ? (
                <button
                  type="button"
                  onClick={() => setActiveTab('dashboard')}
                  aria-label={t('common.back')}
                  className="-ml-1.5 rounded-[4px] p-1.5 text-slate-300 hover:bg-white/[0.06] cursor-pointer"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
              ) : null}

              {isSecondaryScreen ? (
                <span className="font-display text-base font-semibold tracking-tight">
                  {isIncident ? t('incident.title') : t('nav.settings')}
                </span>
              ) : state.vehicles.length > 1 ? (
                <div className="flex items-center gap-2 min-w-0">
                  <BrandBadge
                    kind="vehicle"
                    name={activeVehicle?.make}
                    size="sm"
                  />
                  <select
                    aria-label={t('app.vehicleSelector')}
                    disabled={isAnalyzingDocument}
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
                    className="max-w-[200px] truncate rounded-[4px] border border-white/[0.1] bg-[#0E131E] px-2.5 py-1 font-display text-sm font-semibold text-white disabled:opacity-40"
                  >
                    {state.vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.nickname || `${v.make} ${v.model}`}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="flex items-center gap-2.5 min-w-0">
                  <BrandBadge
                    kind="vehicle"
                    name={activeVehicle?.make}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="truncate font-display text-[15px] font-semibold tracking-tight leading-tight">
                      {activeVehicle
                        ? activeVehicle.nickname ||
                          `${activeVehicle.make} ${activeVehicle.model}`
                        : t('app.name')}
                    </div>
                    {activeVehicle?.plateNumber && (
                      <div className="text-[11px] font-mono text-slate-500 leading-tight mt-0.5">
                        {activeVehicle.plateNumber}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {!isSecondaryScreen && (
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  disabled={isAnalyzingDocument}
                  onClick={() => setActiveTab('incident')}
                  aria-label={t('nav.incident')}
                  title={t('incident.title')}
                  className="flex h-9 w-9 items-center justify-center rounded-[4px] text-rose-400 hover:bg-rose-500/10 hover:text-rose-300 transition-colors disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ShieldAlert className="h-[18px] w-[18px]" />
                </button>
                {activeVehicle && (
                  <button
                    type="button"
                    disabled={isAnalyzingDocument}
                    onClick={() => setEditVehicleOpen(true)}
                    aria-label={t('vehicle.editBtn')}
                    className="flex h-9 w-9 items-center justify-center rounded-[4px] text-slate-400 hover:bg-white/[0.06] hover:text-white transition-colors disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <Pencil className="h-[16px] w-[16px]" />
                  </button>
                )}
                <button
                  type="button"
                  disabled={isAnalyzingDocument}
                  onClick={() => setActiveTab('settings')}
                  aria-label={t('nav.settings')}
                  className="flex h-9 w-9 items-center justify-center rounded-[4px] text-slate-400 hover:bg-white/[0.06] hover:text-white transition-colors disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Settings className="h-[18px] w-[18px]" />
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Scrollable Mobile Content */}
        <main className="flex-1 px-4 pt-4 pb-24">{children}</main>

        {/* Native 5-Tab Bottom Bar */}
        <nav
          aria-label="Navigation principale"
          className="fixed bottom-0 left-1/2 z-30 w-full max-w-[430px] -translate-x-1/2 border-t border-white/[0.09] bg-[#080B12]/96 backdrop-blur-md safe-bottom"
        >
          <div className="grid grid-cols-5 h-15">
            {BOTTOM_TABS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              const lockedOut = isAnalyzingDocument && !active;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={lockedOut}
                  onClick={() => setActiveTab(item.id)}
                  className={`relative flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors select-none ${
                    lockedOut
                      ? 'opacity-35 cursor-not-allowed text-slate-600'
                      : 'cursor-pointer'
                  } ${
                    active
                      ? item.accent
                        ? 'text-rose-400'
                        : 'text-white'
                      : 'text-slate-500 active:text-slate-300'
                  }`}
                >
                  {active && (
                    <span
                      className={`absolute top-0 left-3 right-3 h-[2px] ${
                        item.accent ? 'bg-rose-500' : 'bg-[#2F6BFF]'
                      }`}
                    />
                  )}
                  <Icon className="h-[19px] w-[19px]" />
                  <span>{t(item.labelKey)}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Active Vehicle Quick Edit Sheet */}
        <VehicleEditModal
          vehicle={editVehicleOpen ? activeVehicle : null}
          onClose={() => setEditVehicleOpen(false)}
        />

        {/* Subtle Native Toast */}
        {toast && (
          <div
            role="status"
            className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 max-w-[390px] truncate rounded-[4px] border border-white/[0.14] bg-[#141B29] px-3.5 py-2 text-xs font-medium text-white shadow-lg"
          >
            {toast}
          </div>
        )}
      </div>
    </div>
  );
};
