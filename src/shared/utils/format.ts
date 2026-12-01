import { getCountryProfile } from '../../domain/presets/countries';
import type { CountryCode } from '../../domain/schemas';

export function formatMoney(
  amount: number | null | undefined,
  currency: string,
  countryCode: CountryCode = 'CH'
): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return '—';
  }
  const locale = getCountryProfile(countryCode).numberLocale;
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export function formatNumber(
  value: number | null | undefined,
  countryCode: CountryCode = 'CH'
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  const locale = getCountryProfile(countryCode).numberLocale;
  return new Intl.NumberFormat(locale).format(Math.round(value));
}

export function formatDateDisplay(
  isoDate: string | undefined,
  countryCode: CountryCode = 'CH'
): string {
  if (!isoDate) return '—';
  const [y, m, d] = isoDate.slice(0, 10).split('-');
  if (!y || !m || !d) return isoDate;
  if (countryCode === 'CH' || countryCode === 'DE' || countryCode === 'AT') {
    return `${d}.${m}.${y}`;
  }
  return `${d}/${m}/${y}`;
}

export function telHref(phone: string): string {
  const cleaned = phone.replace(/[^+\d]/g, '');
  return `tel:${cleaned}`;
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createId(prefix: string): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${prefix}-${globalThis.crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
