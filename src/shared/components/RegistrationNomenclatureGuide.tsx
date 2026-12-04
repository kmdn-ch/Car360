import React, { useState } from 'react';
import { BookOpen, ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  EU_REGISTRATION_NOMENCLATURE,
  SWISS_REGISTRATION_NOMENCLATURE,
  type RegistrationCodeRole,
} from '../../domain/presets/registrationNomenclature';
import type { CountryCode } from '../../domain/schemas';

interface RegistrationNomenclatureGuideProps {
  countryCode: CountryCode;
}

const ROLE_STYLES: Record<RegistrationCodeRole, string> = {
  extracted: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300',
  privacy_ignored: 'border-white/[0.12] bg-white/[0.04] text-slate-400',
  excluded_confusion: 'border-amber-500/35 bg-amber-500/10 text-amber-300',
  reference_only: 'border-white/[0.1] bg-white/[0.03] text-slate-400',
};

const ROLE_I18N_KEY: Record<RegistrationCodeRole, string> = {
  extracted: 'vault.templates.nomenclatureRoleExtracted',
  privacy_ignored: 'vault.templates.nomenclatureRolePrivacy',
  excluded_confusion: 'vault.templates.nomenclatureRoleExcluded',
  reference_only: 'vault.templates.nomenclatureRoleRef',
};

export const RegistrationNomenclatureGuide: React.FC<
  RegistrationNomenclatureGuideProps
> = ({ countryCode }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'CH' | 'EU'>(
    countryCode === 'CH' ? 'CH' : 'EU'
  );

  const entries =
    tab === 'CH'
      ? SWISS_REGISTRATION_NOMENCLATURE
      : EU_REGISTRATION_NOMENCLATURE;

  return (
    <div className="rounded-[4px] border border-white/[0.08] bg-[#0A0E16]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[11px] font-medium text-slate-300 hover:text-white cursor-pointer"
      >
        <span className="flex items-center gap-2 min-w-0">
          <BookOpen className="h-3.5 w-3.5 shrink-0 text-[#60A5FA]" />
          <span className="truncate">
            {t('vault.templates.nomenclatureToggle')}
          </span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-slate-500 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div className="border-t border-white/[0.08] p-2.5 space-y-2.5">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setTab('CH')}
              className={`rounded-[4px] border px-2 py-1 text-[10px] font-medium cursor-pointer ${
                tab === 'CH'
                  ? 'border-[#2F6BFF] bg-[#2F6BFF]/18 text-white'
                  : 'border-white/[0.09] bg-[#0C1018] text-slate-400'
              }`}
            >
              {t('vault.templates.nomenclatureTabCh')}
            </button>
            <button
              type="button"
              onClick={() => setTab('EU')}
              className={`rounded-[4px] border px-2 py-1 text-[10px] font-medium cursor-pointer ${
                tab === 'EU'
                  ? 'border-[#2F6BFF] bg-[#2F6BFF]/18 text-white'
                  : 'border-white/[0.09] bg-[#0C1018] text-slate-400'
              }`}
            >
              {t('vault.templates.nomenclatureTabEu')}
            </button>
          </div>

          <div className="max-h-56 overflow-y-auto divide-y divide-white/[0.06] pr-1">
            {entries.map((item) => (
              <div key={`${item.standard}-${item.code}`} className="py-1.5 space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="shrink-0 rounded-[3px] border border-[#2F6BFF]/40 bg-[#2F6BFF]/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#93C5FD]">
                      {item.code}
                    </span>
                    {item.equivalentCode && (
                      <span className="shrink-0 font-mono text-[9px] text-slate-500">
                        ↔ {item.equivalentCode}
                      </span>
                    )}
                    <span className="text-[11px] font-medium text-slate-200 truncate">
                      {item.labelFr}
                    </span>
                  </div>
                  <span
                    className={`shrink-0 rounded-[3px] border px-1.5 py-0.5 text-[9px] font-medium ${ROLE_STYLES[item.role]}`}
                  >
                    {t(ROLE_I18N_KEY[item.role])}
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 leading-relaxed pl-0.5">
                  {item.descriptionFr}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
