import React from 'react';
import { Lock, ShieldCheck, Car } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getCountryProfile } from '../domain/presets/countries';
import { GarageProvider, useGarage } from './GarageProvider';

const Phase1Shell: React.FC = () => {
  const { t } = useTranslation();
  const { state, status, errorMessage } = useGarage();
  const country = getCountryProfile(state.settings.countryCode);

  return (
    <main className="min-h-screen bg-[#0B0F17] text-[#F5F7FA] flex items-center justify-center p-6">
      <section className="w-full max-w-lg rounded-2xl border border-white/10 bg-white/[0.03] p-6 space-y-5">
        <header className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#2563EB]/20 text-[#60A5FA]">
            <Car className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight">
              {t('app.name')}
            </h1>
            <p className="text-xs text-slate-400">{t('app.offlineBadge')}</p>
          </div>
        </header>

        <div className="space-y-1.5">
          <h2 className="text-base font-medium">{t('phase1.title')}</h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            {t('phase1.subtitle')}
          </p>
        </div>

        <dl className="divide-y divide-white/10 rounded-xl border border-white/10 bg-black/20 px-4 text-sm">
          <div className="flex items-center justify-between py-3">
            <dt className="flex items-center gap-2 text-slate-400">
              <Lock className="h-4 w-4 text-emerald-400" />
              {t('phase1.storageStatusLabel')}
            </dt>
            <dd className="font-medium text-emerald-400">
              {status === 'loading' && t('phase1.storageLoading')}
              {status === 'ready' && t('phase1.storageReady')}
              {status === 'error' && (errorMessage ?? t('phase1.storageError'))}
            </dd>
          </div>

          <div className="flex items-center justify-between py-3">
            <dt className="text-slate-400">{t('phase1.countryLabel')}</dt>
            <dd className="font-medium">
              {t(`country.names.${country.code}`)} ({country.defaultCurrency})
            </dd>
          </div>

          <div className="flex items-center justify-between py-3">
            <dt className="text-slate-400">{t('phase1.policeLabel')}</dt>
            <dd className="font-mono font-medium">{country.policePhone}</dd>
          </div>

          <div className="flex items-center justify-between py-3">
            <dt className="text-slate-400">{t('nav.dashboard')}</dt>
            <dd className="font-medium">
              {t('phase1.vehiclesCount', { count: state.vehicles.length })}
            </dd>
          </div>
        </dl>

        <footer className="flex items-start gap-2.5 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 text-xs text-slate-300">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
          <div className="space-y-1">
            <p>{t('privacy.localOnlyNotice')}</p>
            <p className="text-slate-400">{t('phase1.nextStepNote')}</p>
          </div>
        </footer>
      </section>
    </main>
  );
};

export function App() {
  return (
    <GarageProvider>
      <Phase1Shell />
    </GarageProvider>
  );
}

export default App;
