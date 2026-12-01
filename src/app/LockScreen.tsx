import React, { useEffect, useState } from 'react';
import { Fingerprint, Lock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useGarage } from './GarageProvider';
import {
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
} from '../shared/components/FormPrimitives';

export const LockScreen: React.FC = () => {
  const { t } = useTranslation();
  const { appLock, unlockWithPin, unlockWithBiometrics } = useGarage();

  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);
  const [biometricReady, setBiometricReady] = useState(false);

  useEffect(() => {
    void appLock.isBiometricAvailable().then((avail) => {
      setBiometricReady(avail);
    });
  }, [appLock]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(false);
    const ok = await unlockWithPin(pin);
    if (!ok) {
      setError(true);
      setPin('');
    }
  };

  return (
    <div className="min-h-dvh w-full bg-[#05070B] flex justify-center">
      <main className="flex min-h-dvh w-full max-w-[430px] flex-col justify-center bg-[#080B12] px-6 text-[#F3F5F8] sm:border-x sm:border-white/[0.08]">
        <div className="space-y-6">
          <div className="space-y-2">
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-[6px] border border-white/[0.12] bg-[#0E131E] text-[#2F6BFF]">
              <Lock className="h-5 w-5" />
            </div>
            <h1 className="font-display text-xl font-semibold tracking-tight">
              {t('settings.lockScreenTitle')}
            </h1>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <input
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={8}
              placeholder={t('settings.lockPinLabel')}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              className={`${inputClass} font-mono tracking-[0.25em] text-center`}
            />

            {error && (
              <p className="text-xs text-rose-400">{t('settings.lockWrongPin')}</p>
            )}

            <button type="submit" className={`${primaryBtnClass} w-full`}>
              {t('settings.lockUnlockBtn')}
            </button>
          </form>

          {biometricReady && (
            <button
              type="button"
              onClick={() => void unlockWithBiometrics()}
              className={`${secondaryBtnClass} w-full text-xs`}
            >
              <Fingerprint className="h-4 w-4 text-[#2F6BFF]" />
              {t('settings.lockBiometricBtn')}
            </button>
          )}
        </div>
      </main>
    </div>
  );
};
