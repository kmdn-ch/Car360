import React from 'react';
import { useTranslation } from 'react-i18next';
import { useGarage } from '../../app/GarageProvider';
import { FinancingView } from '../financing/FinancingView';
import { InsuranceView } from '../insurance/InsuranceView';

/**
 * Unified mobile Contracts tab with a crisp 2-way native segmented control.
 */
export const ContractsView: React.FC = () => {
  const { t } = useTranslation();
  const { contractsSubTab, setContractsSubTab } = useGarage();

  return (
    <div className="space-y-5">
      <div
        role="tablist"
        className="grid grid-cols-2 rounded-[6px] border border-white/[0.1] bg-[#0C1018] p-0.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={contractsSubTab === 'insurance'}
          onClick={() => setContractsSubTab('insurance')}
          className={`h-9 rounded-[4px] text-xs font-medium transition-colors cursor-pointer ${
            contractsSubTab === 'insurance'
              ? 'bg-white text-[#05070B]'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          {t('nav.insurance')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={contractsSubTab === 'financing'}
          onClick={() => setContractsSubTab('financing')}
          className={`h-9 rounded-[4px] text-xs font-medium transition-colors cursor-pointer ${
            contractsSubTab === 'financing'
              ? 'bg-white text-[#05070B]'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          {t('nav.financing')}
        </button>
      </div>

      {contractsSubTab === 'insurance' ? <InsuranceView /> : <FinancingView />}
    </div>
  );
};
