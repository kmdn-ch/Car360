import type { CountryCode, FinancingType } from '../schemas';
import type { BrandBadgeMeta } from './insurers';

/**
 * Offline public directory of major auto leasing and financing lenders per country,
 * with verified public customer-service phone numbers and original monogram badge
 * metadata (zero third-party trademarked logos).
 */
export interface LenderPreset {
  id: string;
  countryCode: CountryCode;
  name: string;
  aliases: string[];
  phone: string;
  defaultType: Exclude<FinancingType, 'cash'>;
  badge: BrandBadgeMeta;
}

export const LENDER_PRESETS_BY_COUNTRY: Record<
  CountryCode,
  readonly LenderPreset[]
> = {
  CH: [
    {
      id: 'ch-amag-leasing',
      countryCode: 'CH',
      name: 'AMAG Leasing',
      aliases: ['amag leasing', 'amag-leasing', 'amag leasing ag', 'amag leasing sa'],
      phone: '0848 252 400',
      defaultType: 'leasing',
      badge: { code: 'AM', accent: '#1D4ED8' },
    },
    {
      id: 'ch-cembra',
      countryCode: 'CH',
      name: 'Cembra Money Bank',
      aliases: ['cembra money bank', 'cembra', 'cembra.ch'],
      phone: '044 439 54 50',
      defaultType: 'leasing',
      badge: { code: 'CM', accent: '#15803D' },
    },
    {
      id: 'ch-bank-now',
      countryCode: 'CH',
      name: 'BANK-now',
      aliases: ['bank-now', 'bank now', 'credit-now'],
      phone: '0800 40 40 43',
      defaultType: 'leasing',
      badge: { code: 'BN', accent: '#0284C7' },
    },
    {
      id: 'ch-multilease',
      countryCode: 'CH',
      name: 'MultiLease',
      aliases: ['multilease', 'multi lease', 'multilease ag'],
      phone: '044 495 24 95',
      defaultType: 'leasing',
      badge: { code: 'ML', accent: '#4F46E5' },
    },
    {
      id: 'ch-gowago',
      countryCode: 'CH',
      name: 'Gowago',
      aliases: ['gowago', 'gowago.ch'],
      phone: '044 461 13 44',
      defaultType: 'leasing',
      badge: { code: 'GO', accent: '#0D9488' },
    },
    {
      id: 'ch-bmw-fs',
      countryCode: 'CH',
      name: 'BMW Financial Services',
      aliases: ['bmw financial services', 'bmw (suisse) sa', 'mini financial services'],
      phone: '058 269 11 11',
      defaultType: 'leasing',
      badge: { code: 'BMW', accent: '#0369A1' },
    },
    {
      id: 'ch-mercedes-fs',
      countryCode: 'CH',
      name: 'Mercedes-Benz Financial Services',
      aliases: ['mercedes-benz financial services', 'mercedes benz financial'],
      phone: '044 755 99 90',
      defaultType: 'leasing',
      badge: { code: 'MB', accent: '#475569' },
    },
    {
      id: 'ch-mobilize-fs',
      countryCode: 'CH',
      name: 'Mobilize Financial Services (RCI)',
      aliases: ['mobilize financial services', 'rci finance', 'rci banque'],
      phone: '0848 000 707',
      defaultType: 'leasing',
      badge: { code: 'MF', accent: '#EA580C' },
    },
    {
      id: 'ch-santander',
      countryCode: 'CH',
      name: 'Santander Consumer Finance',
      aliases: ['santander consumer finance', 'santander'],
      phone: '0848 740 841',
      defaultType: 'leasing',
      badge: { code: 'SA', accent: '#DC2626' },
    },
    {
      id: 'ch-porsche-fs',
      countryCode: 'CH',
      name: 'Porsche Financial Services',
      aliases: ['porsche financial services'],
      phone: '0800 404 011',
      defaultType: 'leasing',
      badge: { code: 'PO', accent: '#B45309' },
    },
  ],
  FR: [
    {
      id: 'fr-mobilize',
      countryCode: 'FR',
      name: 'Mobilize Financial Services (DIAC)',
      aliases: ['mobilize financial services', 'diac', 'rci banque'],
      phone: '01 49 32 80 00',
      defaultType: 'leasing',
      badge: { code: 'MF', accent: '#EA580C' },
    },
    {
      id: 'fr-stellantis',
      countryCode: 'FR',
      name: 'Stellantis Finance (Credipar)',
      aliases: ['stellantis finance', 'credipar', 'psa finance'],
      phone: '09 69 32 00 99',
      defaultType: 'leasing',
      badge: { code: 'ST', accent: '#2563EB' },
    },
    {
      id: 'fr-vwfs',
      countryCode: 'FR',
      name: 'Volkswagen Financial Services',
      aliases: ['volkswagen financial services', 'volkswagen bank', 'vwfs'],
      phone: '01 30 18 06 87',
      defaultType: 'leasing',
      badge: { code: 'VW', accent: '#1E40AF' },
    },
    {
      id: 'fr-sofinco',
      countryCode: 'FR',
      name: 'Sofinco Auto',
      aliases: ['sofinco', 'viaxel', 'ca consumer finance'],
      phone: '3266',
      defaultType: 'loan',
      badge: { code: 'SO', accent: '#059669' },
    },
    {
      id: 'fr-cetelem',
      countryCode: 'FR',
      name: 'Cetelem (BNP Paribas PF)',
      aliases: ['cetelem', 'bnp paribas personal finance'],
      phone: '09 69 32 75 02',
      defaultType: 'loan',
      badge: { code: 'CT', accent: '#16A34A' },
    },
  ],
  DE: [
    {
      id: 'de-vwfs',
      countryCode: 'DE',
      name: 'Volkswagen Financial Services',
      aliases: ['volkswagen financial services', 'volkswagen leasing', 'vwfs'],
      phone: '0531 212-03',
      defaultType: 'leasing',
      badge: { code: 'VW', accent: '#1E40AF' },
    },
    {
      id: 'de-bmw-bank',
      countryCode: 'DE',
      name: 'BMW Bank',
      aliases: ['bmw bank', 'bmw financial services'],
      phone: '+49 89 3184-1000',
      defaultType: 'leasing',
      badge: { code: 'BMW', accent: '#0369A1' },
    },
    {
      id: 'de-mercedes-bank',
      countryCode: 'DE',
      name: 'Mercedes-Benz Bank',
      aliases: ['mercedes-benz bank', 'mercedes-benz leasing'],
      phone: '+49 711 69966-400',
      defaultType: 'leasing',
      badge: { code: 'MB', accent: '#475569' },
    },
    {
      id: 'de-santander',
      countryCode: 'DE',
      name: 'Santander Consumer Bank',
      aliases: ['santander consumer bank', 'santander consumer leasing'],
      phone: '02161 9060-374',
      defaultType: 'leasing',
      badge: { code: 'SA', accent: '#DC2626' },
    },
  ],
  IT: [],
  AT: [],
  BE: [],
  LU: [],
  EU_OTHER: [],
};

export function getLenderPresetsForCountry(
  countryCode: CountryCode
): readonly LenderPreset[] {
  return LENDER_PRESETS_BY_COUNTRY[countryCode] ?? [];
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function aliasMatches(normalizedHaystack: string, alias: string): boolean {
  const normAlias = normalizeForMatch(alias);
  const re = new RegExp(`(?<![a-z0-9])${escapeRegExp(normAlias)}(?![a-z0-9])`, 'i');
  return re.test(normalizedHaystack);
}

export function findLenderPresetByName(
  name: string,
  countryCode?: CountryCode
): LenderPreset | null {
  if (!name.trim()) return null;
  const normName = normalizeForMatch(name.trim());
  const orderedGroups = countryCode
    ? [
        LENDER_PRESETS_BY_COUNTRY[countryCode] ?? [],
        ...Object.entries(LENDER_PRESETS_BY_COUNTRY)
          .filter(([code]) => code !== countryCode)
          .map(([, list]) => list),
      ]
    : Object.values(LENDER_PRESETS_BY_COUNTRY);

  for (const list of orderedGroups) {
    for (const preset of list) {
      if (normalizeForMatch(preset.name) === normName) return preset;
      if (preset.aliases.some((a) => aliasMatches(normName, a))) {
        return preset;
      }
    }
  }
  return null;
}

export function detectLenderPresetInText(
  text: string,
  countryCode?: CountryCode,
  filename?: string
): LenderPreset | null {
  const normText = normalizeForMatch(text);
  const normFile = filename
    ? normalizeForMatch(filename.replace(/[._-]+/g, ' '))
    : '';
  const orderedGroups = countryCode
    ? [
        LENDER_PRESETS_BY_COUNTRY[countryCode] ?? [],
        ...Object.entries(LENDER_PRESETS_BY_COUNTRY)
          .filter(([code]) => code !== countryCode)
          .map(([, list]) => list),
      ]
    : Object.values(LENDER_PRESETS_BY_COUNTRY);

  for (const list of orderedGroups) {
    for (const preset of list) {
      if (preset.aliases.some((a) => aliasMatches(normText, a))) {
        return preset;
      }
    }
  }
  if (normFile) {
    for (const list of orderedGroups) {
      for (const preset of list) {
        if (preset.aliases.some((a) => aliasMatches(normFile, a))) {
          return preset;
        }
      }
    }
  }
  return null;
}
