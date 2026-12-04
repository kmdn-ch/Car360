import type { DocumentKind, FieldProvenance } from '../domain/schemas';

export interface ExtractedFieldValue<T> {
  value: T | null;
  confidence: number;
  provenance?: FieldProvenance;
}

export function makeField<T>(
  value: T,
  confidence: number,
  pageNumber: number,
  quote?: string,
  extractor: FieldProvenance['extractor'] = 'deterministic'
): ExtractedFieldValue<T> {
  return {
    value,
    confidence: Math.max(0, Math.min(1, confidence)),
    provenance: {
      pageNumber,
      quote: quote ? quote.trim().slice(0, 200) : undefined,
      extractor,
    },
  };
}

export function emptyField<T>(): ExtractedFieldValue<T> {
  return {
    value: null,
    confidence: 0,
  };
}

/**
 * Parses Swiss (1'245.50, 1’245.–, 200.-) and EU (1 245,50, 1.245,50) numbers.
 */
export function parseAmount(raw: string): number | null {
  const cleaned = raw
    .replace(/CHF|Fr\.?|EUR|€|USD|\$|GBP|£/gi, '')
    .replace(/[–—-]\s*$/g, '00')
    .replace(/\.-$/g, '.00')
    .replace(/\.–$/g, '.00')
    .replace(/['’`\u00A0\s]/g, '')
    .trim();

  if (!cleaned) return null;

  // Handle European comma decimals (e.g. "1.245,50" or "245,50")
  let normalized = cleaned;
  if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(cleaned)) {
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (/^\d+,\d{1,2}$/.test(cleaned)) {
    normalized = cleaned.replace(',', '.');
  } else if (/^\d{1,3}(,\d{3})+\.\d{1,2}$/.test(cleaned)) {
    normalized = cleaned.replace(/,/g, '');
  }

  const num = Number.parseFloat(normalized);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100) / 100;
}

const MONTH_NAMES: Record<string, number> = {
  janvier: 1,
  jan: 1,
  januar: 1,
  gennaio: 1,
  january: 1,
  fevrier: 2,
  février: 2,
  fev: 2,
  februar: 2,
  febbraio: 2,
  february: 2,
  mars: 3,
  mar: 3,
  maerz: 3,
  märz: 3,
  marzo: 3,
  march: 3,
  avril: 4,
  avr: 4,
  april: 4,
  aprile: 4,
  mai: 5,
  maggio: 5,
  may: 5,
  juin: 6,
  juni: 6,
  giugno: 6,
  june: 6,
  juillet: 7,
  juil: 7,
  juli: 7,
  luglio: 7,
  july: 7,
  aout: 8,
  août: 8,
  august: 8,
  agosto: 8,
  septembre: 9,
  sept: 9,
  september: 9,
  settembre: 9,
  octobre: 10,
  oct: 10,
  oktober: 10,
  ottobre: 10,
  october: 10,
  novembre: 11,
  nov: 11,
  november: 11,
  decembre: 12,
  décembre: 12,
  dec: 12,
  dezember: 12,
  dicembre: 12,
  december: 12,
};

function formatDateParts(year: number, month: number, day: number): string | null {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Parses YYYY-MM-DD, DD.MM.YYYY, DD/MM/YYYY, DD.MM.YY (with optional OCR spaces around separators),
 * or written FR/DE/IT/EN dates.
 */
export function parseFlexibleDate(raw: string, allowShortYear = false): string | null {
  const iso = raw.match(/\b(\d{4})\s*-\s*(\d{2})\s*-\s*(\d{2})\b/);
  if (iso) {
    return formatDateParts(
      Number.parseInt(iso[1] ?? '', 10),
      Number.parseInt(iso[2] ?? '', 10),
      Number.parseInt(iso[3] ?? '', 10)
    );
  }

  const dmy = raw.match(/\b(\d{1,2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{4})\b/);
  if (dmy) {
    return formatDateParts(
      Number.parseInt(dmy[3] ?? '', 10),
      Number.parseInt(dmy[2] ?? '', 10),
      Number.parseInt(dmy[1] ?? '', 10)
    );
  }

  if (allowShortYear) {
    const shortDmy = raw.match(/\b(\d{1,2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{2})\b/);
    if (shortDmy) {
      const yy = Number.parseInt(shortDmy[3] ?? '', 10);
      const year = yy <= 35 ? 2000 + yy : 1900 + yy;
      return formatDateParts(
        year,
        Number.parseInt(shortDmy[2] ?? '', 10),
        Number.parseInt(shortDmy[1] ?? '', 10)
      );
    }
  }

  const written = raw.match(
    /\b(\d{1,2})\.?\s+([a-zA-Zéèêëàâäîïôöùûüç]+)\.?\s+(\d{4})\b/i
  );
  if (written) {
    const monthKey = (written[2] ?? '').toLowerCase();
    const month = MONTH_NAMES[monthKey];
    if (month) {
      return formatDateParts(
        Number.parseInt(written[3] ?? '', 10),
        month,
        Number.parseInt(written[1] ?? '', 10)
      );
    }
  }

  return null;
}

export function detectCurrency(text: string): string | null {
  const chfMatches = text.match(/\bCHF\b|Fr\./gi)?.length ?? 0;
  const eurMatches = text.match(/\bEUR\b|€/gi)?.length ?? 0;
  if (chfMatches === 0 && eurMatches === 0) return null;
  return chfMatches >= eurMatches ? 'CHF' : 'EUR';
}

/**
 * Extracts a valid 17-character ISO-3779 VIN containing both letters and digits,
 * including star-wrapped (*WVW...*), OCR-spaced, and OCR-confused (O->0, I->1, Q->0) VINs.
 */
export function extractVin(text: string): string | null {
  // 1. Direct contiguous 17-char VIN (also handles Swiss *WVWZZZ...* star delimiters)
  const sanitized = text.replace(/[*|]/g, ' ');
  const matches = sanitized.match(/\b[A-HJ-NPR-Z0-9]{17}\b/g);
  if (matches) {
    for (const candidate of matches) {
      if (/[A-HJ-NPR-Z]/.test(candidate) && /\d/.test(candidate)) {
        return candidate;
      }
    }
  }

  // 2. Fallback for OCR-spaced or OCR-confused (O->0, I->1, Q->0) VIN on a labeled line
  const labeled = sanitized.match(
    /(?:ch[âa]ssis|chassis|vin|fahrgestell(?:nummer|-?nr\.?)?|n[°o]\s*s[ée]rie|champ\s*23|\b23\b|\bE\b)\s*[:.]?\s*([A-Z0-9][A-Z0-9\s-]{15,28})/i
  );
  if (labeled?.[1]) {
    const normalized = labeled[1]
      .toUpperCase()
      .replace(/[\s-]/g, '')
      .replace(/[OQ]/g, '0')
      .replace(/I/g, '1');
    const exact17 = normalized.slice(0, 17);
    if (
      /^[A-HJ-NPR-Z0-9]{17}$/.test(exact17) &&
      /[A-HJ-NPR-Z]/.test(exact17) &&
      /\d/.test(exact17)
    ) {
      return exact17;
    }
  }

  // 3. Unlabeled spaced VIN groups (e.g. Swiss Permis "WVW ZZZ 3CZ WE 123456" or "VF1 RFB 001 65123456")
  const spacedChunks = sanitized.match(
    /\b[A-Z0-9]{3}\s+[A-Z0-9]{3,6}(?:\s+[A-Z0-9]{2,8}){1,3}\b/g
  );
  if (spacedChunks) {
    for (const chunk of spacedChunks) {
      const compact = chunk
        .toUpperCase()
        .replace(/\s+/g, '')
        .replace(/[OQ]/g, '0')
        .replace(/I/g, '1');
      if (
        compact.length >= 17 &&
        compact.length <= 18 // Swiss permis sometimes prints 17 chars + 1 check digit
      ) {
        const exact17 = compact.slice(0, 17);
        if (
          /^[A-HJ-NPR-Z0-9]{17}$/.test(exact17) &&
          /[A-HJ-NPR-Z]{3,}/.test(exact17) &&
          /\d{4,}/.test(exact17)
        ) {
          return exact17;
        }
      }
    }
  }

  return null;
}

const SWISS_CANTONS =
  'AG|AI|AR|BE|BL|BS|FR|GE|GL|GR|JU|LU|NE|NW|OW|SG|SH|SO|SZ|TG|TI|UR|VD|VS|ZG|ZH';

const SWISS_PLATE_EXACT_RE = new RegExp(
  `^(?:${SWISS_CANTONS})[\\s-]?\\d{1,3}(?:\\s?\\d{3})?$`,
  'i'
);
const SWISS_PLATE_PLAIN_RE = new RegExp(
  `^(?:${SWISS_CANTONS})[\\s-]?\\d{1,6}$`,
  'i'
);
const FR_IT_PLATE_EXACT_RE = /^[A-Z]{2}[\s-]?\d{3}[\s-]?[A-Z]{2}$/i;
const DE_PLATE_EXACT_RE = /^[A-ZÄÖÜ]{1,3}[\s-][A-Z]{1,2}[\s-]?\d{1,4}[EH]?$/i;
const BE_PLATE_EXACT_RE = /^[1-9]-[A-Z]{3}-\d{3}$/i;
const LU_PLATE_EXACT_RE = /^[A-Z]{2}[\s-]?\d{4}$/i;

export function normalizePlateToken(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/**
 * Returns true if a candidate identifier looks like a Swiss or European vehicle
 * license plate (or matches the active vehicle's known plate), so insurance policy
 * numbers and financing contract numbers NEVER confuse a license plate with a policy ID.
 */
export function isLikelyLicensePlate(
  candidate: string,
  knownPlateNumber?: string
): boolean {
  const trimmed = candidate.trim().replace(/\s+/g, ' ');
  if (!trimmed) return false;

  if (knownPlateNumber) {
    const normCand = normalizePlateToken(trimmed);
    const normKnown = normalizePlateToken(knownPlateNumber);
    if (normKnown.length >= 4 && normCand === normKnown) {
      return true;
    }
  }

  return (
    SWISS_PLATE_EXACT_RE.test(trimmed) ||
    SWISS_PLATE_PLAIN_RE.test(trimmed) ||
    FR_IT_PLATE_EXACT_RE.test(trimmed) ||
    DE_PLATE_EXACT_RE.test(trimmed) ||
    BE_PLATE_EXACT_RE.test(trimmed) ||
    LU_PLATE_EXACT_RE.test(trimmed)
  );
}

export function extractPlateNumber(text: string): string | null {
  // Labeled plate line first (longer/specific EU patterns before shorter CH pattern)
  // Swiss official field is 15 (Plaques / Kontrollschild / Targa); legacy forms also use 01; EU uses A
  const labeled = text.match(
    /(?:plaques?|immatriculation|kontrollschild|targa|champ\s*(?:15|01)|\b15\b|\b01\b|\bA\b)\s*[:.]?\s*([A-Z]{2}[\s-]\d{3}[\s-][A-Z]{2}|[A-Z]{1,3}-[A-Z]{1,2}\s?\d{1,4}|[A-Z]{2}[\s-]\d{1,3}(?:\s?\d{3})?\b)/i
  );
  if (labeled?.[1]) {
    const cleaned = labeled[1].toUpperCase().replace(/\s+/g, ' ').trim();
    if (/^[A-Z]{2}\s\d{3}\s[A-Z]{2}$/.test(cleaned)) {
      return cleaned.replace(/\s/g, '-');
    }
    return cleaned;
  }

  // French SIV plate (AB-123-CD or AB 123 CD)
  const frMatch = text.match(/\b([A-Z]{2})[\s-](\d{3})[\s-]([A-Z]{2})\b/);
  if (frMatch?.[1] && frMatch[2] && frMatch[3]) {
    return `${frMatch[1]}-${frMatch[2]}-${frMatch[3]}`;
  }

  // Swiss cantonal plate (e.g. VD 123456 or GE 123 456)
  const chMatch = text.match(
    new RegExp(`\\b(${SWISS_CANTONS})[\\s-](\\d{1,3}(?:\\s?\\d{3})?|\\d{1,6})\\b`)
  );
  if (chMatch?.[1] && chMatch[2]) {
    return `${chMatch[1]} ${chMatch[2].replace(/\s+/g, '')}`;
  }

  return null;
}

export function extractPhones(text: string): string[] {
  const regex =
    /(?:(?:\+|00)\d{2}[\s.-]?(?:\(0\))?[\s.-]?\d{2,3}(?:[\s.-]?\d{2,3}){2,4}|\b00800(?:[\s.-]?\d{2,4}){2,4}\b|\b0(?:800|844|848|58|21|22|44|31)[\s.-]?\d{3}[\s.-]?\d{2,3}(?:[\s.-]?\d{2})?\b)/g;
  const found = text.match(regex) ?? [];
  const normalized: string[] = [];
  for (const raw of found) {
    const clean = raw.replace(/\s+/g, ' ').trim();
    const digitsOnly = clean.replace(/\D/g, '');
    if (digitsOnly.length >= 9 && !normalized.includes(clean)) {
      normalized.push(clean);
    }
  }
  return normalized;
}

export function extractEmail(text: string): string | null {
  const match = text.match(
    /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/
  );
  return match?.[0]?.toLowerCase() ?? null;
}

export function parseNoticeDays(text: string): number | null {
  const monthsMatch = text.match(
    /(?:pr[ée]avis|r[ée]siliation|d[ée]lai|k[üu]ndigungsfrist|notice)[^.\n]{0,40}?(\d{1,2})\s*(?:mois|monate?|months?)/i
  );
  if (monthsMatch?.[1]) {
    return Number.parseInt(monthsMatch[1], 10) * 30;
  }

  const daysMatch = text.match(
    /(?:pr[ée]avis|r[ée]siliation|d[ée]lai|k[üu]ndigungsfrist|notice)[^.\n]{0,40}?(\d{1,3})\s*(?:jours?|tage?|days?)/i
  );
  if (daysMatch?.[1]) {
    return Number.parseInt(daysMatch[1], 10);
  }

  return null;
}

export function detectDocumentLanguage(
  text: string
): 'fr' | 'de' | 'it' | 'en' | 'unknown' {
  const lower = text.toLowerCase();
  const scores: Record<'fr' | 'de' | 'it' | 'en', number> = {
    fr: 0,
    de: 0,
    it: 0,
    en: 0,
  };

  const markers: Record<'fr' | 'de' | 'it' | 'en', string[]> = {
    fr: [
      'assurance',
      'police',
      'franchise',
      'véhicule',
      'permis de circulation',
      'carte grise',
      'mensualité',
      'résiliation',
      'amortissement',
      'facture',
      'entretien',
    ],
    de: [
      'versicherung',
      'selbstbehalt',
      'fahrzeugausweis',
      'kündigung',
      'haftpflicht',
      'teilkasko',
      'vollkasko',
      'rechnung',
      'restwert',
      'monatsrate',
    ],
    it: [
      'assicurazione',
      'franchigia',
      'veicolo',
      'libretto di circolazione',
      'fattura',
      'responsabilità civile',
      'rata mensile',
    ],
    en: [
      'insurance',
      'deductible',
      'policy number',
      'vehicle registration',
      'monthly payment',
      'residual value',
      'invoice',
      'warranty',
    ],
  };

  for (const lang of ['fr', 'de', 'it', 'en'] as const) {
    for (const kw of markers[lang]) {
      if (lower.includes(kw)) {
        scores[lang] += 1;
      }
    }
  }

  let bestLang: 'fr' | 'de' | 'it' | 'en' | 'unknown' = 'unknown';
  let bestScore = 0;
  for (const lang of ['fr', 'de', 'it', 'en'] as const) {
    if (scores[lang] > bestScore) {
      bestScore = scores[lang];
      bestLang = lang;
    }
  }
  return bestLang;
}

export function computeDocumentKindKeywordScores(
  text: string
): Record<Exclude<DocumentKind, 'other'>, number> {
  const lower = text.toLowerCase();
  const scores: Record<Exclude<DocumentKind, 'other'>, number> = {
    vehicle_registration: 0,
    insurance_policy: 0,
    financing_contract: 0,
    warranty_certificate: 0,
    maintenance_invoice: 0,
  };

  const patterns: Record<Exclude<DocumentKind, 'other'>, [RegExp, number][]> = {
    vehicle_registration: [
      [/permis de circulation|fahrzeugausweis|carte grise|certificat d['’]immatriculation|libretto di circolazione/i, 7],
      [/num[ée]ro de ch[âa]ssis|fahrgestellnummer|\b23\b.*ch[âa]ssis|\bD\.1\b|\bP\.3\b/i, 3],
      [/1[èe]re mise en circulation|erste inverkehrsetzung|champ\s*36|genre de v[ée]hicule|r[ée]ception par type/i, 3],
      [/poids\s+total|gesamtgewicht|nombre\s+de\s+places|n[°o]\s*(?:de\s*)?matricule|stammnummer|date\s+d['’]expertise|champ\s*(?:18|27|33|39)|\bF\.2\b|\bS\.1\b/i, 3],
    ],
    insurance_policy: [
      [/police d['’]assurance|contrat d['’]assurance|assurance\s+(?:auto(?:mobile)?|voiture|v[ée]hicules?|casco|rc|voyage)|attestation d['’]assurance|certificat d['’]assurance|preneur d['’]assurance|livret\s+eti|\beti\s*\+|eti[- ]schutzbrief|libretto\s+eti|touring\s+club\s+suisse|versicherungspolice|versicherungsvertrag|motorfahrzeugversicherung|autoversicherung|polizza\s+(?:di\s+)?assicurazione|insurance\s+(?:policy|contract)|car\s+insurance/i, 8],
      [/responsabilit[ée]\s+civile|haftpflicht(?:versicherung)?|responsabilit[àa]\s+civile|third[- ]party\s+liability/i, 4],
      [/casco\s+(?:partielle|compl[èe]te|collision)|teilkasko|vollkasko|tous\s+risques|comprehensive\s+cover/i, 5],
      [/bris\s+de\s+glace|dommages?\s+de\s+parc(?:king)?|parkschaden|glasbruch|n[ée]gligence\s+grave|faute\s+grave|protection\s+(?:de\s+)?bonus|bonusschutz|protection\s+juridique|assistance\s+(?:d[ée]pannage|24|monde|voyage|internationale)|rapatriement|frais\s+d['’]annulation/i, 3],
      [/franchise|selbstbehalt|deductible|prime\s+(?:annuelle|mensuelle|totale|nette|d['’]assurance)|cotisation\s+(?:annuelle|d['’]assurance)|jahrespr[äa]mie|sinistre|schadenfall|carte\s+verte|\bcga\b|conditions\s+g[ée]n[ée]rales\s+d['’]assurance|assureur/i, 3],
    ],
    financing_contract: [
      [/contrat de leasing|leasingvertrag|cr[ée]dit auto|contrat de financement|offre de leasing|autokredit/i, 5],
      [/tableau d['’]amortissement|plan d['’]amortissement|plan de remboursement|[ée]ch[ée]ancier|amortisationstabelle|valeur de rachat|d[ée]compte de r[ée]siliation/i, 7],
      [/valeur r[ée]siduelle|restwert|kilom[èe]tres?\s+exc[ée]dentaires?|bailleur|preneur de leasing/i, 4],
      [/taux effectif|taux nominal|redevance\s+(?:mensuelle|de\s+leasing)|loyer\s+(?:mensuel|de\s+leasing)|capital restant|solde restant|dur[ée]e du leasing/i, 3],
      [/\bleasing\b/i, 2],
    ],
    warranty_certificate: [
      [/certificat de garantie|extension de garantie|garantie constructeur|garantie occasion|garantie mobilit[ée]|warranty certificate/i, 6],
      [/garantie batterie|couverture garantie|kilom[ée]trage maximum|faire valoir la garantie|recours en garantie|service garantie|garantiefall|n[°o]\s*de\s*garantie/i, 4],
    ],
    maintenance_invoice: [
      [/facture|rechnung|fattura|invoice/i, 3],
      [/vidange|appoint d['’]huile|plaquettes|freins|service p[ée]riodique|montage pneus|main d['’][œo]uvre/i, 4],
      [/garage|atelier|r[ée]paration|pi[èe]ces d[ée]tach[ée]es/i, 2],
    ],
  };

  for (const kind of Object.keys(patterns) as Exclude<DocumentKind, 'other'>[]) {
    for (const [re, weight] of patterns[kind]) {
      if (re.test(lower)) {
        scores[kind] += weight;
      }
    }
  }

  // Structural bonus: 4+ lines containing a date + currency/amount strongly indicate an amortization schedule
  const scheduleLikeLines = text
    .split(/\r?\n/)
    .filter(
      (l) =>
        /(?:\b\d{1,2}[./-]\d{1,2}[./-]\d{4}\b|\b\d{4}-\d{2}-\d{2}\b|^(?:mois\s*)?\d{1,3}\s+)/i.test(
          l.trim()
        ) && /\d[\d'’\s]*[.,]\d{2}/.test(l)
    ).length;
  if (
    scheduleLikeLines >= 4 &&
    /amortissement|rachat|solde|capital|redevance|loyer|leasing|cr[ée]dit|int[ée]r[êe]t|restwert/i.test(
      lower
    )
  ) {
    scores.financing_contract += 6;
  }

  // An insurance policy for a leased car often mentions "leasing" / "contrat de leasing" (cession clause).
  // When strong insurance signals are present without an amortization table or residual value, insurance wins.
  const hasCoreFinancingMarkers =
    scheduleLikeLines >= 4 ||
    /tableau d['’]amortissement|plan d['’]amortissement|valeur de rachat|valeur r[ée]siduelle|restwert|taux effectif/i.test(
      lower
    );
  if (scores.insurance_policy >= 10 && !hasCoreFinancingMarkers) {
    scores.insurance_policy += 5;
  }

  return scores;
}

export function detectDocumentKind(text: string): DocumentKind {
  const scores = computeDocumentKindKeywordScores(text);
  let best: DocumentKind = 'other';
  let bestScore = 2; // Minimum threshold to avoid random false positives
  for (const kind of Object.keys(scores) as Exclude<DocumentKind, 'other'>[]) {
    if (scores[kind] > bestScore) {
      bestScore = scores[kind];
      best = kind;
    }
  }
  return best;
}
