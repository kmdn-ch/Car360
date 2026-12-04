import React from 'react';
import { Car, Landmark, ShieldCheck } from 'lucide-react';
import {
  findInsurerPresetByName,
  type BrandBadgeMeta,
} from '../../domain/presets/insurers';
import { findLenderPresetByName } from '../../domain/presets/lenders';
import { findVehicleMakePreset } from '../../domain/presets/vehicles';
import type { CountryCode } from '../../domain/schemas';

export type BrandBadgeKind = 'insurer' | 'lender' | 'vehicle';

interface BrandBadgeProps {
  kind: BrandBadgeKind;
  name?: string | null;
  countryCode?: CountryCode;
  size?: 'sm' | 'md';
}

// eslint-disable-next-line react-refresh/only-export-components
export function resolveBrandBadgeMeta(
  kind: BrandBadgeKind,
  name: string | null | undefined,
  countryCode?: CountryCode
): BrandBadgeMeta | null {
  if (!name?.trim()) return null;
  if (kind === 'insurer') {
    return findInsurerPresetByName(name, countryCode)?.badge ?? null;
  }
  if (kind === 'lender') {
    return findLenderPresetByName(name, countryCode)?.badge ?? null;
  }
  return findVehicleMakePreset(name)?.badge ?? null;
}

/**
 * Sharp, 100% offline original monogram emblem for preloaded insurers,
 * leasing/credit lenders, and vehicle makes — automatically falling back
 * to a clean generic icon when the entity is not in the preloaded directory.
 * Contains zero third-party copyrighted or trademarked logos.
 */
export const BrandBadge: React.FC<BrandBadgeProps> = ({
  kind,
  name,
  countryCode,
  size = 'md',
}) => {
  const meta = resolveBrandBadgeMeta(kind, name, countryCode);
  const boxSize = size === 'sm' ? 'h-7 w-7 text-[10px]' : 'h-9 w-9 text-[11px]';
  const iconSize = size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4';

  if (meta) {
    return (
      <span
        aria-hidden="true"
        data-badge-kind={kind}
        data-badge-mode="preset"
        style={{
          borderColor: `${meta.accent}66`,
          backgroundColor: `${meta.accent}22`,
          color: '#F3F5F8',
        }}
        className={`inline-flex shrink-0 items-center justify-center rounded-[5px] border font-display font-bold tracking-tight select-none ${boxSize}`}
      >
        {meta.code}
      </span>
    );
  }

  const GenericIcon =
    kind === 'insurer' ? ShieldCheck : kind === 'lender' ? Landmark : Car;

  return (
    <span
      aria-hidden="true"
      data-badge-kind={kind}
      data-badge-mode="generic"
      className={`inline-flex shrink-0 items-center justify-center rounded-[5px] border border-white/[0.12] bg-[#121826] text-slate-400 select-none ${boxSize}`}
    >
      <GenericIcon className={iconSize} />
    </span>
  );
};
