import React from 'react';
import { Plus, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { CoverageCategory } from '../../domain/schemas';

export interface EditableCoverageItem {
  category: CoverageCategory;
  label: string;
  isCovered: boolean;
  deductibleAmount: number | null;
  limitPerEvent: number | null;
  limitPerYear: number | null;
  bonusProtected: boolean | null;
  policeReportRequired: boolean | null;
  notes?: string;
}

const ALL_COVERAGE_CATEGORIES: readonly CoverageCategory[] = [
  'liability',
  'partial_casco',
  'full_casco',
  'glass',
  'parking_damage',
  'gross_negligence',
  'roadside',
  'legal_protection',
  'tire_rim',
  'key_protection',
  'occupants',
  'personal_items',
  'replacement_car',
  'rental_cdw',
  'other',
];

const DEFAULT_DEDUCTIBLE_BY_CATEGORY: Record<
  CoverageCategory,
  number | null
> = {
  liability: 0,
  partial_casco: 200,
  full_casco: 500,
  glass: 0,
  parking_damage: 0,
  gross_negligence: 0,
  roadside: 0,
  legal_protection: 0,
  tire_rim: 0,
  key_protection: 0,
  occupants: 0,
  personal_items: 200,
  replacement_car: 0,
  rental_cdw: 0,
  other: null,
};

interface CoverageListEditorProps {
  coverages: EditableCoverageItem[];
  onChange: (next: EditableCoverageItem[]) => void;
  currency?: string;
  compact?: boolean;
}

export const CoverageListEditor: React.FC<CoverageListEditorProps> = ({
  coverages,
  onChange,
  currency = 'CHF',
  compact = false,
}) => {
  const { t } = useTranslation();

  const existingCategories = new Set(coverages.map((c) => c.category));
  const quickAddCategories = ALL_COVERAGE_CATEGORIES.filter(
    (cat) => cat !== 'other' && !existingCategories.has(cat)
  );

  const updateAt = (index: number, patch: Partial<EditableCoverageItem>) => {
    onChange(
      coverages.map((item, idx) =>
        idx === index ? { ...item, ...patch } : item
      )
    );
  };

  const removeAt = (index: number) => {
    onChange(coverages.filter((_, idx) => idx !== index));
  };

  const addCoverage = (category: CoverageCategory) => {
    const label = t(`insurance.coverageCategories.${category}`);
    const nextItem: EditableCoverageItem = {
      category,
      label,
      isCovered: true,
      deductibleAmount: DEFAULT_DEDUCTIBLE_BY_CATEGORY[category] ?? null,
      limitPerEvent: null,
      limitPerYear: null,
      bonusProtected: null,
      policeReportRequired:
        category === 'parking_damage' || category === 'key_protection'
          ? true
          : null,
    };
    onChange([...coverages, nextItem]);
  };

  return (
    <div className="space-y-2.5">
      {coverages.length === 0 ? (
        <p className="rounded-[4px] border border-dashed border-white/[0.12] px-3 py-2.5 text-[11px] text-slate-500">
          {t('insurance.form.emptyCoverages')}
        </p>
      ) : (
        <div className="divide-y divide-white/[0.08] rounded-[4px] border border-white/[0.08] bg-[#080B12]">
          {coverages.map((cov, idx) => (
            <div
              key={`${cov.category}-${idx}`}
              className={`space-y-1.5 ${compact ? 'p-2' : 'p-2.5'}`}
            >
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={cov.isCovered}
                  aria-label={cov.label}
                  onChange={(e) =>
                    updateAt(idx, { isCovered: e.target.checked })
                  }
                  className="h-3.5 w-3.5 shrink-0 accent-[#2F6BFF] cursor-pointer"
                />
                <input
                  type="text"
                  value={cov.label}
                  placeholder={t('insurance.form.coverageLabelPlaceholder')}
                  onChange={(e) => updateAt(idx, { label: e.target.value })}
                  className={`min-w-0 flex-1 rounded-[4px] border border-white/[0.1] bg-[#0E131E] px-2 py-1 text-xs focus:border-[#2F6BFF] focus:outline-none ${
                    cov.isCovered
                      ? 'text-slate-100'
                      : 'text-slate-500 line-through'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => removeAt(idx)}
                  aria-label={t('common.delete')}
                  className="shrink-0 rounded-[4px] p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-2 pl-5">
                <select
                  aria-label={t('maintenance.form.category')}
                  value={cov.category}
                  onChange={(e) => {
                    const nextCat = e.target.value as CoverageCategory;
                    const prevDefaultLabel = t(
                      `insurance.coverageCategories.${cov.category}`
                    );
                    const nextLabel =
                      !cov.label.trim() || cov.label === prevDefaultLabel
                        ? t(`insurance.coverageCategories.${nextCat}`)
                        : cov.label;
                    updateAt(idx, { category: nextCat, label: nextLabel });
                  }}
                  className="min-w-0 flex-1 rounded-[4px] border border-white/[0.09] bg-[#0E131E] px-2 py-1 text-[11px] text-slate-300 focus:border-[#2F6BFF] focus:outline-none"
                >
                  {ALL_COVERAGE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {t(`insurance.coverageCategories.${cat}`)}
                    </option>
                  ))}
                </select>

                {cov.isCovered ? (
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="text-[10px] text-slate-500">
                      {t('insurance.form.deductibleShort')}
                    </span>
                    <input
                      type="number"
                      min={0}
                      step="1"
                      placeholder={currency}
                      aria-label={`${cov.label} ${t('insurance.form.deductibleShort')}`}
                      value={
                        cov.deductibleAmount !== null
                          ? String(cov.deductibleAmount)
                          : ''
                      }
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        const num = raw ? Number.parseFloat(raw) : null;
                        updateAt(idx, {
                          deductibleAmount:
                            num !== null && Number.isFinite(num) && num >= 0
                              ? num
                              : null,
                        });
                      }}
                      className="w-20 rounded-[4px] border border-white/[0.1] bg-[#0E131E] px-2 py-1 text-right text-[11px] text-amber-300 tabular-nums focus:border-[#2F6BFF] focus:outline-none"
                    />
                  </div>
                ) : (
                  <span className="shrink-0 rounded-[4px] border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] text-rose-300">
                    {t('insurance.form.excludedBadge')}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Quick-add missing coverages + custom coverage */}
      <div className="space-y-1.5">
        <div className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
          {t('insurance.form.quickAddCoverages')}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {quickAddCategories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => addCoverage(cat)}
              className="inline-flex items-center gap-1 rounded-[4px] border border-white/[0.1] bg-[#0E131E] px-2 py-1 text-[10px] text-slate-300 hover:border-[#2F6BFF]/60 hover:text-white cursor-pointer"
            >
              <Plus className="h-2.5 w-2.5 text-[#60A5FA]" />
              {t(`insurance.coverageCategories.${cat}`)}
            </button>
          ))}
          <button
            type="button"
            onClick={() => addCoverage('other')}
            className="inline-flex items-center gap-1 rounded-[4px] border border-[#2F6BFF]/40 bg-[#2F6BFF]/10 px-2 py-1 text-[10px] font-medium text-[#60A5FA] hover:bg-[#2F6BFF]/20 cursor-pointer"
          >
            <Plus className="h-2.5 w-2.5" />
            {t('insurance.form.addCustomCoverage')}
          </button>
        </div>
      </div>
    </div>
  );
};
