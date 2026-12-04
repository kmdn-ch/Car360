import type { CountryCode, PolicyRole } from '../schemas';

/**
 * Offline public directory of major auto insurers and roadside assistance clubs
 * per country, with verified public 24/7 claims/emergency hotlines and original
 * geometric monogram badge metadata (zero third-party trademarked logos).
 *
 * Users can always enter any custom insurer name and edit phone numbers freely.
 */
export interface BrandBadgeMeta {
  code: string;
  accent: string;
}

export interface InsurerPreset {
  id: string;
  countryCode: CountryCode;
  name: string;
  aliases: string[];
  claimsPhoneLocal: string;
  claimsPhoneAbroad?: string;
  /** True when the preset is inherently an international/abroad policy (e.g. TCS Livret ETI+) */
  isInternationalPrimary?: boolean;
  defaultRole: PolicyRole;
  badge: BrandBadgeMeta;
}

export const INSURER_PRESETS_BY_COUNTRY: Record<
  CountryCode,
  readonly InsurerPreset[]
> = {
  CH: [
    {
      id: 'ch-smile',
      countryCode: 'CH',
      name: 'Smile',
      aliases: ['smile', 'smile-insurance', 'smile-versicherungen', 'smile direct'],
      claimsPhoneLocal: '0800 848 488',
      claimsPhoneAbroad: '+41 800 848 488',
      defaultRole: 'primary_auto',
      badge: { code: 'SM', accent: '#E11D48' },
    },
    {
      id: 'ch-axa',
      countryCode: 'CH',
      name: 'AXA Suisse',
      aliases: ['axa suisse', 'axa winterthur', 'axa.ch', 'axa'],
      claimsPhoneLocal: '0800 809 809',
      claimsPhoneAbroad: '+41 58 218 11 00',
      defaultRole: 'primary_auto',
      badge: { code: 'AXA', accent: '#1D4ED8' },
    },
    {
      id: 'ch-mobiliere',
      countryCode: 'CH',
      name: 'La Mobilière',
      aliases: ['la mobiliere', 'la mobilière', 'mobiliere', 'mobilière', 'mobiliar', 'mobi24'],
      claimsPhoneLocal: '00800 16 16 16 16',
      claimsPhoneAbroad: '+41 31 389 81 81',
      defaultRole: 'primary_auto',
      badge: { code: 'LM', accent: '#DC2626' },
    },
    {
      id: 'ch-baloise',
      countryCode: 'CH',
      name: 'Baloise',
      aliases: ['baloise', 'bâloise', 'basler'],
      claimsPhoneLocal: '00800 24 800 800',
      claimsPhoneAbroad: '+41 58 285 28 28',
      defaultRole: 'primary_auto',
      badge: { code: 'BA', accent: '#2563EB' },
    },
    {
      id: 'ch-helvetia',
      countryCode: 'CH',
      name: 'Helvetia',
      aliases: ['helvetia'],
      claimsPhoneLocal: '+41 58 280 30 00',
      claimsPhoneAbroad: '+41 58 280 30 00',
      defaultRole: 'primary_auto',
      badge: { code: 'HE', accent: '#B91C1C' },
    },
    {
      id: 'ch-zurich',
      countryCode: 'CH',
      name: 'Zurich',
      aliases: ['zurich connect', 'zurich.ch', 'zurich', 'zürich versicherung'],
      claimsPhoneLocal: '0800 80 80 80',
      claimsPhoneAbroad: '+41 44 628 98 98',
      defaultRole: 'primary_auto',
      badge: { code: 'ZH', accent: '#0284C7' },
    },
    {
      id: 'ch-allianz',
      countryCode: 'CH',
      name: 'Allianz Suisse',
      aliases: ['allianz suisse', 'allianz.ch', 'allianz'],
      claimsPhoneLocal: '0800 22 33 44',
      claimsPhoneAbroad: '+41 43 311 99 11',
      defaultRole: 'primary_auto',
      badge: { code: 'AL', accent: '#0369A1' },
    },
    {
      id: 'ch-vaudoise',
      countryCode: 'CH',
      name: 'Vaudoise Assurances',
      aliases: ['vaudoise assurances', 'vaudoise'],
      claimsPhoneLocal: '0800 811 911',
      claimsPhoneAbroad: '+41 21 618 88 88',
      defaultRole: 'primary_auto',
      badge: { code: 'VA', accent: '#15803D' },
    },
    {
      id: 'ch-generali',
      countryCode: 'CH',
      name: 'Generali Suisse',
      aliases: ['generali suisse', 'generali.ch', 'generali'],
      claimsPhoneLocal: '0800 881 882',
      claimsPhoneAbroad: '+41 58 472 00 00',
      defaultRole: 'primary_auto',
      badge: { code: 'GE', accent: '#991B1B' },
    },
    {
      id: 'ch-tcs-eti',
      countryCode: 'CH',
      name: 'TCS Livret ETI / ETI+',
      aliases: [
        'livret eti',
        'tcs eti',
        'eti+',
        'eti plus',
        'tcs monde eti',
        'tcs europe eti',
        'eti schutzbrief',
        'libretto eti',
      ],
      claimsPhoneLocal: '+41 58 827 22 20',
      claimsPhoneAbroad: '+41 58 827 22 20',
      isInternationalPrimary: true,
      defaultRole: 'roadside',
      badge: { code: 'ETI', accent: '#CA8A04' },
    },
    {
      id: 'ch-tcs',
      countryCode: 'CH',
      name: 'TCS (Touring Club Suisse)',
      aliases: ['touring club suisse', 'tcs.ch', 'tcs'],
      claimsPhoneLocal: '0800 140 140',
      claimsPhoneAbroad: '+41 58 827 22 20',
      defaultRole: 'roadside',
      badge: { code: 'TCS', accent: '#CA8A04' },
    },
    {
      id: 'ch-elvia',
      countryCode: 'CH',
      name: 'Elvia',
      aliases: ['elvia'],
      claimsPhoneLocal: '0800 996 996',
      claimsPhoneAbroad: '+41 43 311 99 11',
      defaultRole: 'primary_auto',
      badge: { code: 'EL', accent: '#0D9488' },
    },
    {
      id: 'ch-simpego',
      countryCode: 'CH',
      name: 'Simpego',
      aliases: ['simpego'],
      claimsPhoneLocal: '+41 58 521 11 11',
      claimsPhoneAbroad: '+41 58 521 11 11',
      defaultRole: 'primary_auto',
      badge: { code: 'SI', accent: '#7C3AED' },
    },
  ],
  FR: [
    {
      id: 'fr-axa',
      countryCode: 'FR',
      name: 'AXA France',
      aliases: ['axa france', 'axa.fr', 'axa'],
      claimsPhoneLocal: '01 55 92 26 92',
      claimsPhoneAbroad: '+33 1 55 92 26 92',
      defaultRole: 'primary_auto',
      badge: { code: 'AXA', accent: '#1D4ED8' },
    },
    {
      id: 'fr-maif',
      countryCode: 'FR',
      name: 'MAIF',
      aliases: ['maif'],
      claimsPhoneLocal: '0800 87 58 75',
      claimsPhoneAbroad: '+33 5 49 77 47 78',
      defaultRole: 'primary_auto',
      badge: { code: 'MA', accent: '#DC2626' },
    },
    {
      id: 'fr-macif',
      countryCode: 'FR',
      name: 'MACIF',
      aliases: ['macif'],
      claimsPhoneLocal: '0800 774 774',
      claimsPhoneAbroad: '+33 5 49 77 47 74',
      defaultRole: 'primary_auto',
      badge: { code: 'MC', accent: '#16A34A' },
    },
    {
      id: 'fr-allianz',
      countryCode: 'FR',
      name: 'Allianz France',
      aliases: ['allianz france', 'allianz.fr', 'allianz'],
      claimsPhoneLocal: '0800 10 31 05',
      claimsPhoneAbroad: '+33 1 40 25 58 86',
      defaultRole: 'primary_auto',
      badge: { code: 'AL', accent: '#0369A1' },
    },
    {
      id: 'fr-gmf',
      countryCode: 'FR',
      name: 'GMF',
      aliases: ['gmf'],
      claimsPhoneLocal: '0800 00 12 13',
      claimsPhoneAbroad: '+33 1 47 11 12 13',
      defaultRole: 'primary_auto',
      badge: { code: 'GMF', accent: '#059669' },
    },
    {
      id: 'fr-matmut',
      countryCode: 'FR',
      name: 'Matmut',
      aliases: ['matmut'],
      claimsPhoneLocal: '0800 30 20 30',
      claimsPhoneAbroad: '+33 5 49 34 83 47',
      defaultRole: 'primary_auto',
      badge: { code: 'MM', accent: '#2563EB' },
    },
    {
      id: 'fr-groupama',
      countryCode: 'FR',
      name: 'Groupama',
      aliases: ['groupama'],
      claimsPhoneLocal: '+33 1 45 16 66 66',
      claimsPhoneAbroad: '+33 1 45 16 66 66',
      defaultRole: 'primary_auto',
      badge: { code: 'GR', accent: '#15803D' },
    },
    {
      id: 'fr-direct-assurance',
      countryCode: 'FR',
      name: 'Direct Assurance',
      aliases: ['direct assurance'],
      claimsPhoneLocal: '01 55 92 27 20',
      claimsPhoneAbroad: '+33 1 55 92 27 20',
      defaultRole: 'primary_auto',
      badge: { code: 'DA', accent: '#EA580C' },
    },
    {
      id: 'fr-maaf',
      countryCode: 'FR',
      name: 'MAAF',
      aliases: ['maaf'],
      claimsPhoneLocal: '0800 16 17 18',
      claimsPhoneAbroad: '+33 5 49 16 17 18',
      defaultRole: 'primary_auto',
      badge: { code: 'MF', accent: '#0284C7' },
    },
  ],
  DE: [
    {
      id: 'de-huk',
      countryCode: 'DE',
      name: 'HUK-COBURG',
      aliases: ['huk-coburg', 'huk24', 'huk coburg'],
      claimsPhoneLocal: '09561 96 108',
      claimsPhoneAbroad: '+49 69 6655566',
      defaultRole: 'primary_auto',
      badge: { code: 'HUK', accent: '#D97706' },
    },
    {
      id: 'de-allianz',
      countryCode: 'DE',
      name: 'Allianz Deutschland',
      aliases: ['allianz direct', 'allianz.de', 'allianz'],
      claimsPhoneLocal: '0800 11 22 33 44',
      claimsPhoneAbroad: '+49 89 3800 0',
      defaultRole: 'primary_auto',
      badge: { code: 'AL', accent: '#0369A1' },
    },
    {
      id: 'de-adac',
      countryCode: 'DE',
      name: 'ADAC',
      aliases: ['adac'],
      claimsPhoneLocal: '22 22 22',
      claimsPhoneAbroad: '+49 89 22 22 22',
      defaultRole: 'roadside',
      badge: { code: 'ADA', accent: '#CA8A04' },
    },
  ],
  IT: [
    {
      id: 'it-unipolsai',
      countryCode: 'IT',
      name: 'UnipolSai',
      aliases: ['unipolsai', 'unipol'],
      claimsPhoneLocal: '800 279 279',
      claimsPhoneAbroad: '+39 011 6523200',
      defaultRole: 'primary_auto',
      badge: { code: 'US', accent: '#1D4ED8' },
    },
    {
      id: 'it-generali',
      countryCode: 'IT',
      name: 'Generali Italia',
      aliases: ['generali italia', 'generali.it', 'generali'],
      claimsPhoneLocal: '800 880 880',
      claimsPhoneAbroad: '+39 02 82951155',
      defaultRole: 'primary_auto',
      badge: { code: 'GE', accent: '#991B1B' },
    },
    {
      id: 'it-allianz',
      countryCode: 'IT',
      name: 'Allianz Italia',
      aliases: ['allianz italia', 'allianz.it', 'allianz'],
      claimsPhoneLocal: '800 68 68 68',
      claimsPhoneAbroad: '+39 02 26 60 9133',
      defaultRole: 'primary_auto',
      badge: { code: 'AL', accent: '#0369A1' },
    },
  ],
  AT: [
    {
      id: 'at-uniqa',
      countryCode: 'AT',
      name: 'UNIQA Österreich',
      aliases: ['uniqa'],
      claimsPhoneLocal: '+43 50 677 670',
      claimsPhoneAbroad: '+43 50 677 670',
      defaultRole: 'primary_auto',
      badge: { code: 'UQ', accent: '#0284C7' },
    },
    {
      id: 'at-wiener',
      countryCode: 'AT',
      name: 'Wiener Städtische',
      aliases: ['wiener städtische', 'wiener staedtische'],
      claimsPhoneLocal: '+43 50 350 355',
      claimsPhoneAbroad: '+43 50 350 355',
      defaultRole: 'primary_auto',
      badge: { code: 'WS', accent: '#2563EB' },
    },
    {
      id: 'at-allianz',
      countryCode: 'AT',
      name: 'Allianz Österreich',
      aliases: ['allianz elementar', 'allianz.at', 'allianz'],
      claimsPhoneLocal: '05 9009 9009',
      claimsPhoneAbroad: '+43 5 9009 9009',
      defaultRole: 'primary_auto',
      badge: { code: 'AL', accent: '#0369A1' },
    },
  ],
  BE: [
    {
      id: 'be-ethias',
      countryCode: 'BE',
      name: 'Ethias',
      aliases: ['ethias'],
      claimsPhoneLocal: '+32 4 220 30 40',
      claimsPhoneAbroad: '+32 4 220 30 40',
      defaultRole: 'primary_auto',
      badge: { code: 'ET', accent: '#D97706' },
    },
    {
      id: 'be-ag',
      countryCode: 'BE',
      name: 'AG Insurance',
      aliases: ['ag insurance', 'ag.be'],
      claimsPhoneLocal: '0800 55 505',
      claimsPhoneAbroad: '+32 78 055 505',
      defaultRole: 'primary_auto',
      badge: { code: 'AG', accent: '#059669' },
    },
    {
      id: 'be-axa',
      countryCode: 'BE',
      name: 'AXA Belgium',
      aliases: ['axa belgium', 'axa.be', 'axa'],
      claimsPhoneLocal: '+32 2 550 05 55',
      claimsPhoneAbroad: '+32 2 550 05 55',
      defaultRole: 'primary_auto',
      badge: { code: 'AXA', accent: '#1D4ED8' },
    },
  ],
  LU: [
    {
      id: 'lu-foyer',
      countryCode: 'LU',
      name: 'Foyer Assurances',
      aliases: ['foyer assurances', 'foyer.lu', 'foyer'],
      claimsPhoneLocal: '+352 437 43 123',
      claimsPhoneAbroad: '+352 437 43 123',
      defaultRole: 'primary_auto',
      badge: { code: 'FO', accent: '#0284C7' },
    },
    {
      id: 'lu-lalux',
      countryCode: 'LU',
      name: 'LALUX Assurances',
      aliases: ['lalux'],
      claimsPhoneLocal: '+352 44 88 88',
      claimsPhoneAbroad: '+352 44 88 88',
      defaultRole: 'primary_auto',
      badge: { code: 'LX', accent: '#DC2626' },
    },
    {
      id: 'lu-axa',
      countryCode: 'LU',
      name: 'AXA Luxembourg',
      aliases: ['axa luxembourg', 'axa.lu', 'axa'],
      claimsPhoneLocal: '+352 45 30 55',
      claimsPhoneAbroad: '+352 45 30 55',
      defaultRole: 'primary_auto',
      badge: { code: 'AXA', accent: '#1D4ED8' },
    },
  ],
  EU_OTHER: [],
};

const NON_INSURER_TERMS = new Set([
  'cga',
  'cgv',
  'avb',
  'rc',
  'chf',
  'eur',
  'pdf',
  'sa',
  'ag',
  'gmbh',
  'n/a',
  'na',
  'null',
  'unknown',
  'inconnu',
  'assurance',
  'assureur',
  'police',
  'contrat',
  'leasing',
]);

export function isValidInsurerName(candidate: string | null | undefined): boolean {
  if (!candidate) return false;
  const trimmed = candidate.trim();
  if (trimmed.length < 3 || trimmed.length > 90) return false;
  const norm = trimmed.toLowerCase();
  if (NON_INSURER_TERMS.has(norm)) return false;
  if (/^(?:cga|cgv|avb)\b/i.test(trimmed)) return false;
  if (/donn[ée]es\s+contractuelles|dur[ée]e\s+de\s+l['’]assurance/i.test(trimmed)) {
    return false;
  }
  return true;
}

export function getInsurerPresetsForCountry(
  countryCode: CountryCode
): readonly InsurerPreset[] {
  return INSURER_PRESETS_BY_COUNTRY[countryCode] ?? [];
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

/**
 * Matches an insurer name (e.g. from user selection or extraction) against
 * the country's preloaded directory first, then fallback countries.
 */
export function findInsurerPresetByName(
  name: string,
  countryCode?: CountryCode
): InsurerPreset | null {
  if (!name.trim()) return null;
  const normName = normalizeForMatch(name.trim());
  const orderedGroups = countryCode
    ? [
        INSURER_PRESETS_BY_COUNTRY[countryCode] ?? [],
        ...Object.entries(INSURER_PRESETS_BY_COUNTRY)
          .filter(([code]) => code !== countryCode)
          .map(([, list]) => list),
      ]
    : Object.values(INSURER_PRESETS_BY_COUNTRY);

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

const COUNTRY_DIAL_PREFIX: Record<CountryCode, string> = {
  CH: '+41',
  FR: '+33',
  DE: '+49',
  IT: '+39',
  AT: '+43',
  BE: '+32',
  LU: '+352',
  EU_OTHER: '+',
};

/**
 * Formats a phone number into international E.164-like notation (e.g. "+41 58 827 22 20")
 * while preserving universal international freephone numbers ("00800 ...").
 */
export function formatPhoneToInternational(
  phone: string,
  countryCode: CountryCode = 'CH'
): string {
  const clean = phone.replace(/\s+/g, ' ').trim();
  if (!clean) return clean;
  if (clean.startsWith('+')) return clean;
  if (/^00800\b/.test(clean)) return clean;
  if (/^00[1-9]/.test(clean)) {
    return `+${clean.slice(2)}`;
  }
  const prefix = COUNTRY_DIAL_PREFIX[countryCode];
  if (prefix && prefix !== '+' && /^0[1-9]/.test(clean)) {
    return `${prefix} ${clean.slice(1)}`;
  }
  return clean;
}

/**
 * Detects whether a document or policy title represents an international /
 * worldwide / abroad coverage (such as TCS Livret ETI / ETI+) where the
 * international phone number format (+XX ...) must be used.
 */
export function isInternationalCoverageText(
  text: string,
  filename?: string
): boolean {
  const combined = `${filename ?? ''}\n${text}`;
  const norm = normalizeForMatch(combined);
  return (
    /\blivret\s+eti\b|\beti\s*\+|\beti\s+plus\b|\btcs\s+(?:monde|europe)?\s*eti\b|\beti\s+(?:monde|europe)\b|\bmonde\s+eti\b|eti[- ]schutzbrief|libretto\s+eti/i.test(
      norm
    ) ||
    /couverture\s+(?:internationale|monde)|assistance\s+(?:internationale|monde|voyage|a\s+l['’]?etranger)|valable\s+(?:dans\s+le\s+)?monde|monde\s+entier|protection\s+voyage|rapatriement|centrale\s+d['’]alarme\s+eti|weltweit(?:e|er)?|worldwide\s+(?:cover|assistance)/i.test(
      norm
    )
  );
}

/**
 * Detects a known insurer from extracted document text and/or filename,
 * prioritizing the user's selected country presets.
 */
export function detectInsurerPresetInText(
  text: string,
  countryCode?: CountryCode,
  filename?: string
): InsurerPreset | null {
  const normText = normalizeForMatch(text);
  const normFile = filename ? normalizeForMatch(filename.replace(/[._-]+/g, ' ')) : '';
  const orderedGroups = countryCode
    ? [
        INSURER_PRESETS_BY_COUNTRY[countryCode] ?? [],
        ...Object.entries(INSURER_PRESETS_BY_COUNTRY)
          .filter(([code]) => code !== countryCode)
          .map(([, list]) => list),
      ]
    : Object.values(INSURER_PRESETS_BY_COUNTRY);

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
