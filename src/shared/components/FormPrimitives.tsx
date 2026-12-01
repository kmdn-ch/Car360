import React from 'react';

export const inputClass =
  'w-full rounded-xl border border-white/12 bg-white/[0.04] px-3.5 py-2.5 text-sm text-[#F5F7FA] placeholder:text-slate-500 focus:border-[#3B82F6] focus:outline-none';

export const selectClass =
  'w-full rounded-xl border border-white/12 bg-[#141B2D] px-3.5 py-2.5 text-sm text-[#F5F7FA] focus:border-[#3B82F6] focus:outline-none';

export const primaryBtnClass =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1D4ED8] disabled:opacity-50 transition-colors cursor-pointer';

export const secondaryBtnClass =
  'inline-flex items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/[0.04] px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/[0.08] disabled:opacity-50 transition-colors cursor-pointer';

export const cardClass =
  'rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5';

interface FieldProps {
  label: string;
  children: React.ReactNode;
  hint?: string;
}

export const Field: React.FC<FieldProps> = ({ label, children, hint }) => (
  <label className="block space-y-1.5">
    <span className="block text-xs font-medium text-slate-300">{label}</span>
    {children}
    {hint && <span className="block text-[11px] text-slate-400">{hint}</span>}
  </label>
);
