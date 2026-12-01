import React from 'react';

export const inputClass =
  'w-full min-h-[42px] rounded-[6px] border border-white/[0.12] bg-[#0E131E] px-3 py-2 text-sm text-[#F3F5F8] placeholder:text-slate-500 focus:border-[#2F6BFF] focus:outline-none transition-colors';

export const selectClass =
  'w-full min-h-[42px] rounded-[6px] border border-white/[0.12] bg-[#0E131E] px-3 py-2 text-sm text-[#F3F5F8] focus:border-[#2F6BFF] focus:outline-none transition-colors';

export const primaryBtnClass =
  'inline-flex min-h-[42px] items-center justify-center gap-2 rounded-[6px] bg-[#2F6BFF] px-4 py-2 text-sm font-medium text-white active:scale-[0.99] hover:bg-[#2359DE] disabled:opacity-45 transition-all cursor-pointer select-none';

export const secondaryBtnClass =
  'inline-flex min-h-[42px] items-center justify-center gap-2 rounded-[6px] border border-white/[0.12] bg-[#0E131E] px-3.5 py-2 text-sm font-medium text-slate-200 active:scale-[0.99] hover:bg-white/[0.06] disabled:opacity-45 transition-all cursor-pointer select-none';

export const ghostBtnClass =
  'inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-[4px] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer select-none';

/**
 * Clean, sharp compartment surface (6px radius, 1px hairline border, no muddy glow).
 */
export const cardClass =
  'rounded-[6px] border border-white/[0.09] bg-[#0C1018] p-4';

/**
 * Flush section with top/bottom hairline divider for native mobile list grouping.
 */
export const sectionClass = 'space-y-2.5';

export const sectionTitleClass =
  'text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500';

interface FieldProps {
  label: string;
  children: React.ReactNode;
  hint?: string;
}

export const Field: React.FC<FieldProps> = ({ label, children, hint }) => (
  <label className="block space-y-1.5">
    <span className="block text-xs font-medium text-slate-400">{label}</span>
    {children}
    {hint && <span className="block text-[11px] text-slate-500">{hint}</span>}
  </label>
);
