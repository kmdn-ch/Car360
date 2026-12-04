import {
  detectInsurerPresetInText,
  findInsurerPresetByName,
  formatPhoneToInternational,
  isInternationalCoverageText,
  isValidInsurerName,
} from '../../domain/presets/insurers';
import type {
  CountryCode,
  CoverageCategory,
  InsurancePolicyExtraction,
  PaymentInterval,
  PolicyRole,
} from '../../domain/schemas';
import { extractClaimsProcedureFromPages } from '../documentTemplates';
import {
  detectCurrency,
  emptyField,
  extractEmail,
  extractPhones,
  isLikelyLicensePlate,
  makeField,
  parseAmount,
  parseFlexibleDate,
  parseNoticeDays,
} from '../primitives';
import type { DocumentOcrResult } from '../types';

interface CoverageMatcher {
  category: CoverageCategory;
  defaultLabel: string;
  regex: RegExp;
}

const COVERAGE_MATCHERS: CoverageMatcher[] = [
  {
    category: 'glass',
    defaultLabel: 'Bris de glace',
    regex: /bris\s+de\s+glace|pare-?brise|glasbruch|vetri|glaces?/i,
  },
  {
    category: 'parking_damage',
    defaultLabel: 'Dommages de parc',
    regex: /dommages?\s+de\s+parc|dommages?\s+de\s+parking|dommages?\s+de\s+stationnement|parkschaden|danni\s+di\s+parcheggio|\bparking\b/i,
  },
  {
    category: 'full_casco',
    defaultLabel: 'Casco complète (Collision)',
    regex: /casco\s+compl[èe]te|casco\s+collision|tous\s+risques|vollkasko|\bcollision\b|kollision/i,
  },
  {
    category: 'partial_casco',
    defaultLabel: 'Casco partielle',
    regex: /casco\s+partielle|teilkasko|incendie.*vol|forces\s+de\s+la\s+nature|gr[êe]le/i,
  },
  {
    category: 'liability',
    defaultLabel: 'Responsabilité civile',
    regex: /responsabilit[ée]\s+civile|\bRC\b|haftpflicht|responsabilit[àa]\s+civile/i,
  },
  {
    category: 'gross_negligence',
    defaultLabel: 'Négligence grave',
    regex: /n[ée]gligence\s+grave|faute\s+grave|renonciation\s+au\s+recours|grobfahrl[äa]ssigkeit/i,
  },
  {
    category: 'roadside',
    defaultLabel: 'Assistance dépannage',
    regex: /assistance\s+(?:d[ée]pannage|24|monde|voyage|internationale|[ée]tranger)|d[ée]pannage|pannenhilfe|roadside|livret\s+eti|\beti\s*\+|eti[- ]schutzbrief|libretto\s+eti|rapatriement/i,
  },
  {
    category: 'legal_protection',
    defaultLabel: 'Protection juridique',
    regex: /protection\s+juridique|rechtsschutz|tutela\s+legale/i,
  },
  {
    category: 'tire_rim',
    defaultLabel: 'Pneus et jantes',
    regex: /pneus?\s*(?:et|&|\/)\s*jantes?|rupture\s+jantes?|protection\s+pneus?|reifen/i,
  },
  {
    category: 'key_protection',
    defaultLabel: 'Protection clés',
    regex: /protection\s+cl[ée]s?|key\s+protection|perte.*cl[ée]|schl[üu]ssel/i,
  },
  {
    category: 'occupants',
    defaultLabel: 'Accidents occupants',
    regex: /accidents?\s+occupants?|insassen|protection\s+conducteur|accidents?\s+passagers?/i,
  },
  {
    category: 'personal_items',
    defaultLabel: 'Effets personnels',
    regex: /effets\s+personnels|objets\s+transport[ée]s|mitgef[üu]hrte\s+sachen/i,
  },
  {
    category: 'replacement_car',
    defaultLabel: 'Véhicule de remplacement',
    regex: /v[ée]hicule\s+de\s+remplacement|ersatzfahrzeug/i,
  },
  {
    category: 'rental_cdw',
    defaultLabel: 'Franchise véhicule de location',
    regex: /v[ée]hicule\s+de\s+location|\bcdw\b|mietwagen/i,
  },
];

const AMOUNT_WITH_CURRENCY_RE =
  /(?:CHF|EUR|Fr\.?|€)\s*(\d{1,3}(?:['’ ]\d{3})+(?:[.,]\d{1,2})?(?:[–-])?|\d+(?:[.,]\d{1,2})?(?:[–-])?)|(\d{1,3}(?:['’ ]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(?:CHF|EUR|€)/i;

function extractAmountFromText(text: string, allowBare = false): number | null {
  const m = text.match(AMOUNT_WITH_CURRENCY_RE);
  const rawAmt = m?.[1] ?? m?.[2];
  if (rawAmt) return parseAmount(rawAmt);
  if (allowBare) {
    const bare = text.match(
      /\b(\d{1,3}(?:['’ ]\d{3})+(?:[.,]\d{2})?|\d{2,5}[.,]\d{2})\b/
    );
    if (bare?.[1]) return parseAmount(bare[1]);
  }
  return null;
}

function extractDeductibleFromLine(line: string): number | null {
  const m = line.match(
    /(?:franchise|selbstbehalt|deductible)\s*[:.]?\s*(?:CHF|EUR|Fr\.?|€)?\s*(\d[\d'’.,\s]*(?:–|-)?)/i
  );
  if (m?.[1]) return parseAmount(m[1]);
  // Columnar coverage table: e.g. "Casco collision   CHF 1'000" or "Bris de glace   CHF 0"
  const col = line.match(/(?:CHF|EUR|Fr\.?|€)\s*(\d{1,4}(?:['’]\d{3})?(?:[.,](?:00|50|–|-))?)\b/i);
  if (col?.[1]) {
    const amt = parseAmount(col[1]);
    if (amt !== null && amt <= 5000) return amt;
  }
  return null;
}

function extractLimitPerEvent(line: string): number | null {
  const m = line.match(
    /(?:plafond|limite|couverture|max\.?)\s*[:.]?\s*(?:CHF|EUR|Fr\.?|€)?\s*(\d[\d'’.,\s]*(?:–|-)?)\s*(?:par\s+[ée]v[ée]nement|\/\s*[ée]v[ée]nement|pro\s+ereignis)?/i
  );
  if (!m?.[1]) return null;
  return parseAmount(m[1]);
}

function extractLimitPerYear(line: string): number | null {
  const m = line.match(
    /(?:CHF|EUR|Fr\.?|€)?\s*(\d[\d'’.,\s]*(?:–|-)?)\s*(?:par\s+an|\/\s*an|pro\s+jahr)/i
  );
  if (!m?.[1]) return null;
  return parseAmount(m[1]);
}

function detectPolicyRole(
  text: string,
  coverages: InsurancePolicyExtraction['coverages']
): PolicyRole {
  const coveredCats = new Set(
    coverages.filter((c) => c.isCovered).map((c) => c.category)
  );
  if (
    coveredCats.has('liability') ||
    coveredCats.has('full_casco') ||
    coveredCats.has('partial_casco')
  ) {
    return 'primary_auto';
  }
  if (coveredCats.has('roadside') && coveredCats.size <= 2) {
    return 'roadside';
  }
  if (coveredCats.has('legal_protection') && coveredCats.size === 1) {
    return 'legal';
  }
  if (
    coveredCats.has('tire_rim') ||
    coveredCats.has('key_protection') ||
    /compl[ée]mentaire|protection/i.test(text)
  ) {
    return 'complementary';
  }
  return 'other';
}

function isLikelyPersonalMobile(phone: string): boolean {
  const compact = phone.replace(/[\s().-]/g, '');
  // Swiss personal mobile numbers (+41 76/77/78/79 or 076/077/078/079)
  if (/^(?:\+41|0041|0)7[6-9]\d{7}$/.test(compact)) return true;
  // French personal mobile numbers (+33 6/7 or 06/07)
  if (/^(?:\+33|0033|0)[67]\d{8}$/.test(compact)) return true;
  return false;
}

const PRIMARY_POLICY_LABEL_BODY =
  "(?:n[°o]\\s*(?:de\\s+|d['’])?(?:police|contrat|assurance)|num[ée]ro\\s+(?:de\\s+|d['’])?(?:police|contrat|assurance)|(?:police|contrat)(?:\\s+(?:d['’]assurance|auto(?:mobile)?|v[ée]hicule|voyage)){0,2}\\s*(?:n[°o]|nr\\.?|:)|\\bpolice\\s+(?=\\d)|policen-?nr\\.?|policennummer|police-?nr\\.?|vertrags-?nr\\.?|vertragsnummer|vertrag\\s*nr\\.?|polizza\\s*(?:n\\.?|:)|numero\\s+di\\s+polizza|policy\\s*(?:no\\.?|number|#|:)|contract\\s*(?:no\\.?|number|#|:))";

const SECONDARY_POLICY_LABEL_BODY =
  "(?:n[°o]\\s*(?:de\\s+|d['’])?(?:membre|soci[ée]taire|adh[ée]rent|livret|client|r[ée]f[ée]rence|carte|dossier)|num[ée]ro\\s+(?:de\\s+|d['’])?(?:membre|soci[ée]taire|adh[ée]rent|livret|client|r[ée]f[ée]rence)|(?:membre|soci[ée]taire|livret\\s*eti|eti|client)\\s*(?:n[°o]|nr\\.?|:)|mitglieder?(?:nummer|-?nr\\.?)|kunden(?:nummer|-?nr\\.?)|numero\\s+socio|member\\s*(?:no\\.?|number|#))";

const PRIMARY_POLICY_INLINE_RE = new RegExp(
  `(?:^|[\\s(|;])${PRIMARY_POLICY_LABEL_BODY}\\s*[:.\\-#]?\\s*([^\\n]+)`,
  'i'
);
const SECONDARY_POLICY_INLINE_RE = new RegExp(
  `(?:^|[\\s(|;])${SECONDARY_POLICY_LABEL_BODY}\\s*[:.\\-#]?\\s*([^\\n]+)`,
  'i'
);
const PRIMARY_POLICY_HEADER_RE = new RegExp(
  `^${PRIMARY_POLICY_LABEL_BODY}\\s*[:.\\-#]?$`,
  'i'
);
const SECONDARY_POLICY_HEADER_RE = new RegExp(
  `^${SECONDARY_POLICY_LABEL_BODY}\\s*[:.\\-#]?$`,
  'i'
);

const STANDALONE_DATE_TOKEN_RE =
  /^(?:\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}-\d{2}-\d{2})$/;
const PHONE_LIKE_ID_RE =
  /^(?:\+|00)\d|^(?:0800|0848|0844|058|044|031|021|022|07[6-9])[\s.-]?\d{3}/;
const CURRENCY_AMOUNT_TOKEN_RE =
  /^(?:CHF|EUR|Fr\.?|€)|\d(?:['’]\d{3})*[.,]\d{2}$|\.[–-]$/i;

function extractPolicyNumberCandidate(
  raw: string,
  knownPlateNumber?: string
): string | null {
  const firstCol = raw.split(/\s{2,}|[|;\t]/)[0]?.trim() ?? '';
  if (!firstCol) return null;

  // Strip leading punctuation or stray "n°"
  const stripped = firstCol.replace(/^(?:n[°o]\.?|nr\.?|[:.\-#\s])+/i, '').trim();
  if (!stripped) return null;

  const words = stripped.split(/\s+/);
  const picked: string[] = [];

  for (let i = 0; i < words.length && picked.length < 4; i += 1) {
    const token = (words[i] ?? '').replace(/[,;:]+$/, '');
    if (!token) break;
    if (STANDALONE_DATE_TOKEN_RE.test(token)) break;
    if (/^(?:chf|eur|fr\.?|du|au|d[èe]s|valable|plaque|contrat|police|dur[ée]e|prime)$/i.test(token)) {
      break;
    }

    if (picked.length === 0) {
      // First token must be an identifier fragment (digits or short uppercase prefix like CH/ETI/P)
      if (!/^[A-Z0-9][A-Z0-9'’\-/.]*$/i.test(token)) break;
      if (!/\d/.test(token) && !/^[A-Z]{1,4}[-/.]?$/i.test(token)) break;
      picked.push(token);
    } else {
      // Only keep subsequent space-separated chunks if they are numeric/id groups (e.g. "12 345 678" or "CH 123456")
      if (!/^[A-Z0-9\-/.]{1,10}$/i.test(token) || !/\d/.test(token)) break;
      // Avoid merging a Swiss/EU license plate sitting right after a valid numeric ID
      const candidateSoFar = picked.join(' ');
      if (
        /\d{4,}/.test(candidateSoFar.replace(/\D/g, '')) &&
        /^[A-Z]{2}$/i.test(token)
      ) {
        break;
      }
      picked.push(token);
    }
  }

  const candidate = picked.join(' ').replace(/[.\-/]+$/, '').trim();
  if (candidate.length < 4 || candidate.length > 32) return null;

  const digitCount = (candidate.match(/\d/g) ?? []).length;
  // Require >= 5 digits, OR >= 4 digits with an alpha/separator prefix (rejects bare 4-digit years/ZIPs like "2026" or "1000")
  if (digitCount < 5 && !(digitCount >= 4 && /[A-Z\-/.]/i.test(candidate))) {
    return null;
  }

  if (STANDALONE_DATE_TOKEN_RE.test(candidate) && parseFlexibleDate(candidate)) {
    return null;
  }
  if (PHONE_LIKE_ID_RE.test(candidate)) return null;
  if (CURRENCY_AMOUNT_TOKEN_RE.test(candidate)) return null;
  if (isLikelyLicensePlate(candidate, knownPlateNumber)) return null;

  return candidate;
}

/**
 * Deterministic multi-insurer policy extractor covering premiums, dates,
 * deductibles, limits, bonus protection, exclusions, and emergency phones.
 */
export function parseInsurancePolicy(
  ocr: DocumentOcrResult,
  options?: {
    countryCode?: CountryCode;
    filename?: string;
    knownPlateNumber?: string;
  }
): InsurancePolicyExtraction {
  const fullText = ocr.pages.map((p) => p.rawText).join('\n');
  const matchedPreset = detectInsurerPresetInText(
    fullText,
    options?.countryCode,
    options?.filename
  );

  let insurerName = emptyField<string>();
  let policyNumber = emptyField<string>();
  let greenCardCode = emptyField<string>();
  let startDate = emptyField<string>();
  let endDate = emptyField<string>();
  let cancellationNoticeDays = emptyField<number>();
  let annualPremium = emptyField<number>();
  let monthlyPremium = emptyField<number>();
  let paymentInterval = emptyField<PaymentInterval>();
  let emergencyPhoneLocal = emptyField<string>();
  let emergencyPhoneAbroad = emptyField<string>();
  let claimsEmail = emptyField<string>();
  let cgaVersion = emptyField<string>();

  const detectedCurrency = detectCurrency(fullText);
  const currency = detectedCurrency
    ? makeField(detectedCurrency, 0.9, 1)
    : emptyField<string>();

  const coverages: InsurancePolicyExtraction['coverages'] = [];
  const seenCategories = new Set<CoverageCategory>();
  const exclusionList: string[] = [];

  let fallbackPhone: { phone: string; pageNumber: number; line: string } | null = null;
  let secondaryPolicyNumber = emptyField<string>();

  for (const page of ocr.pages) {
    // Geometric PDF table scan for key-value and columnar policy/member numbers
    if (!policyNumber.value && page.tables) {
      for (const table of page.tables) {
        for (let r = 0; r < table.length; r += 1) {
          const row = table[r] ?? [];
          for (let c = 0; c < row.length; c += 1) {
            const cell = (row[c] ?? '').trim();
            if (!cell) continue;
            const isPrimaryCell = PRIMARY_POLICY_HEADER_RE.test(cell);
            const isSecondaryCell =
              !isPrimaryCell && SECONDARY_POLICY_HEADER_RE.test(cell);
            if (!isPrimaryCell && !isSecondaryCell) continue;

            const rightCell = row[c + 1]?.trim() ?? '';
            const belowCell = table[r + 1]?.[c]?.trim() ?? '';
            const cand =
              extractPolicyNumberCandidate(rightCell, options?.knownPlateNumber) ??
              extractPolicyNumberCandidate(belowCell, options?.knownPlateNumber);
            if (cand) {
              if (isPrimaryCell && !policyNumber.value) {
                policyNumber = makeField(
                  cand,
                  0.94,
                  page.pageNumber,
                  `${cell}: ${cand}`
                );
              } else if (isSecondaryCell && !secondaryPolicyNumber.value) {
                secondaryPolicyNumber = makeField(
                  cand,
                  0.88,
                  page.pageNumber,
                  `${cell}: ${cand}`
                );
              }
            }
          }
        }
      }
    }

    // Combine native rawText lines with structured geometric (x, y) PDF table rows
    const rawLines = page.rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const tableLines = (page.tables ?? []).flatMap((tbl) =>
      tbl.map((row) => row.join('  '))
    );
    const lines = Array.from(new Set([...rawLines, ...tableLines]));

    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i] ?? '';
      const nextLine = lines[i + 1] ?? '';

      if (!insurerName.value) {
        const ins = line.match(
          /(?:assureur|compagnie\s+d['’]assurance|compagnie|versicherer|insurer)\s*[:.]\s*(.{3,90})/i
        );
        if (ins?.[1] && isValidInsurerName(ins[1])) {
          insurerName = makeField(ins[1].trim(), 0.9, page.pageNumber, line);
        } else if (
          page.pageNumber === 1 &&
          i < 12 &&
          /(?:\bSA\b|\bAG\b|\bGmbH\b|\bAssurances\b|\bVersicherungen?\b|\bInsurance\b)/i.test(
            line
          ) &&
          !/contrat\s+d['’]assurance|police\s+d['’]assurance|dur[ée]e\s+de\s+l['’]assurance|donn[ée]es\s+contractuelles|conditions\s+g[ée]n[ée]rales|preneur\s+d['’]assurance|leasing|\d{2}[./-]\d{2}[./-]\d{4}/i.test(
            line
          ) &&
          isValidInsurerName(line) &&
          line.length <= 60
        ) {
          insurerName = makeField(line, 0.72, page.pageNumber, line);
        }
      }

      if (!policyNumber.value || !secondaryPolicyNumber.value) {
        const isPlateOnlyLine =
          /(?:plaque|immatriculation|kontrollschild|targa|n[°o]\s*de\s*plaque)/i.test(
            line
          ) &&
          !/(?:police|contrat|policen-?nr|vertrags-?nr|policy|contract|membre|livret|eti|soci[ée]taire|client)/i.test(
            line
          );
        if (!isPlateOnlyLine) {
          if (!policyNumber.value) {
            const primInline = line.match(PRIMARY_POLICY_INLINE_RE);
            const primCand = primInline?.[1]
              ? extractPolicyNumberCandidate(
                  primInline[1],
                  options?.knownPlateNumber
                )
              : null;
            if (primCand) {
              policyNumber = makeField(primCand, 0.94, page.pageNumber, line);
            } else if (PRIMARY_POLICY_HEADER_RE.test(line)) {
              const nextCand = extractPolicyNumberCandidate(
                nextLine,
                options?.knownPlateNumber
              );
              if (nextCand) {
                policyNumber = makeField(
                  nextCand,
                  0.91,
                  page.pageNumber,
                  `${line} ${nextLine}`
                );
              }
            }
          }

          if (!policyNumber.value && !secondaryPolicyNumber.value) {
            const secInline = line.match(SECONDARY_POLICY_INLINE_RE);
            const secCand = secInline?.[1]
              ? extractPolicyNumberCandidate(
                  secInline[1],
                  options?.knownPlateNumber
                )
              : null;
            if (secCand) {
              secondaryPolicyNumber = makeField(
                secCand,
                0.88,
                page.pageNumber,
                line
              );
            } else if (SECONDARY_POLICY_HEADER_RE.test(line)) {
              const nextCand = extractPolicyNumberCandidate(
                nextLine,
                options?.knownPlateNumber
              );
              if (nextCand) {
                secondaryPolicyNumber = makeField(
                  nextCand,
                  0.85,
                  page.pageNumber,
                  `${line} ${nextLine}`
                );
              }
            }
          }
        }
      }

      if (!greenCardCode.value) {
        const gc = line.match(/\b([A-Z]{2}\/\d{2,4}\/[A-Z0-9'’-]{4,24})\b/);
        if (gc?.[1]) {
          greenCardCode = makeField(gc[1], 0.95, page.pageNumber, line);
        }
      }

      if (!cgaVersion.value) {
        const cga = line.match(/\b(CGA\s+[A-Z0-9. -]{3,24}|AVB\s+[A-Z0-9. -]{3,24})\b/i);
        if (cga?.[1]) {
          cgaVersion = makeField(cga[1].trim(), 0.88, page.pageNumber, line);
        }
      }

      // Period / start & end dates (supports same-line, next-line, and en-dash ranges)
      if (!startDate.value || !endDate.value) {
        const rangeMatch = line.match(
          /(?:du|validit[ée]|valable\s+du|p[ée]riode|d[ée]but|dur[ée]e(?:\s+de\s+l['’]assurance|\s+du\s+contrat)?|von)\s*[:.]?\s*(\d{1,2}[./-]\d{1,2}[./-]\d{4}|\d{4}-\d{2}-\d{2})\s*(?:au|[àa]|bis|[–—-])\s*(\d{1,2}[./-]\d{1,2}[./-]\d{4}|\d{4}-\d{2}-\d{2})/i
        );
        if (rangeMatch?.[1] && rangeMatch[2]) {
          const s = parseFlexibleDate(rangeMatch[1]);
          const e = parseFlexibleDate(rangeMatch[2]);
          if (s && !startDate.value) {
            startDate = makeField(s, 0.93, page.pageNumber, line);
          }
          if (e && !endDate.value) {
            endDate = makeField(e, 0.93, page.pageNumber, line);
          }
        } else {
          if (
            !startDate.value &&
            /d[ée]but|dur[ée]e\s+de\s+l['’]assurance|date\s+d['’]effet|valable\s+d[èe]s|beginn|vertragsbeginn|start\s*date/i.test(
              line
            )
          ) {
            const s = parseFlexibleDate(line) ?? parseFlexibleDate(nextLine);
            if (s) startDate = makeField(s, 0.88, page.pageNumber, line);
          }
          if (
            !endDate.value &&
            /[ée]ch[ée]ance|fin\s+du\s+contrat|fin\s+d['’]assurance|renouvellement|ablauf|vertragsende|end\s*date/i.test(
              line
            )
          ) {
            const e = parseFlexibleDate(line) ?? parseFlexibleDate(nextLine);
            if (e) endDate = makeField(e, 0.88, page.pageNumber, line);
          }
        }
      }

      if (!cancellationNoticeDays.value) {
        const days = parseNoticeDays(line);
        if (days !== null) {
          cancellationNoticeDays = makeField(days, 0.88, page.pageNumber, line);
        }
      }

      // Premiums (supports Swiss 1'420.00, French space-separated 1 420,00, and next-line table values)
      if (
        !annualPremium.value &&
        /prime\s+(?:annuelle|totale|globale|nette|d['’]assurance)|cotisation\s+annuelle|co[ûu]t\s+annuel|total\s+annuel|jahrespr[äa]mie|annual\s+premium|\/\s*an\b|par\s+an\b/i.test(
          line
        ) &&
        !/mensuel|par\s+mois|\/\s*mois/i.test(line)
      ) {
        const amt =
          extractAmountFromText(line, true) ??
          extractAmountFromText(nextLine, false);
        if (amt !== null && amt >= 50) {
          annualPremium = makeField(amt, 0.92, page.pageNumber, line);
        }
      }

      if (
        !monthlyPremium.value &&
        /mensualit[ée]|prime\s+mensuelle|cotisation\s+mensuelle|par\s+mois|\/\s*mois|monatspr[äa]mie|monthly\s+premium/i.test(
          line
        )
      ) {
        const amt =
          extractAmountFromText(line, true) ??
          extractAmountFromText(nextLine, false);
        if (amt !== null && amt >= 5 && amt < 2500) {
          monthlyPremium = makeField(amt, 0.9, page.pageNumber, line);
        }
      }

      if (!paymentInterval.value && /paiement|facturation|zahlungsweise|intervalle/i.test(line)) {
        if (/mensuel|monatlich|monthly/i.test(line)) {
          paymentInterval = makeField('monthly', 0.86, page.pageNumber, line);
        } else if (/trimestriel|viertelj[äa]hrlich|quarterly/i.test(line)) {
          paymentInterval = makeField('quarterly', 0.86, page.pageNumber, line);
        } else if (/semestriel|halbj[äa]hrlich|semiannual/i.test(line)) {
          paymentInterval = makeField('semiannual', 0.86, page.pageNumber, line);
        } else if (/annuel|j[äa]hrlich|annual/i.test(line)) {
          paymentInterval = makeField('annual', 0.86, page.pageNumber, line);
        }
      }

      // Phones & claims email (ignore policyholder personal mobile numbers)
      const phones = extractPhones(line);
      for (const rawPhone of phones) {
        if (isLikelyPersonalMobile(rawPhone)) continue;
        const normalizedPhone =
          /^00[1-9]/.test(rawPhone) && !/^00800/.test(rawPhone)
            ? `+${rawPhone.slice(2)}`
            : rawPhone;
        if (
          /[ée]tranger|international|monde|eti|ausland|abroad|worldwide|centrale\s+d['’]alarme/i.test(
            line
          ) &&
          !emergencyPhoneAbroad.value
        ) {
          emergencyPhoneAbroad = makeField(
            formatPhoneToInternational(
              normalizedPhone,
              options?.countryCode ?? 'CH'
            ),
            0.91,
            page.pageNumber,
            line
          );
        } else if (
          /(?:sinistre|urgence|assistance|centrale|d[ée]pannage|schaden|claims|hotline|24\/7|24h)/i.test(
            line
          ) &&
          !emergencyPhoneLocal.value
        ) {
          emergencyPhoneLocal = makeField(
            normalizedPhone,
            0.9,
            page.pageNumber,
            line
          );
        } else if (!fallbackPhone) {
          fallbackPhone = {
            phone: normalizedPhone,
            pageNumber: page.pageNumber,
            line,
          };
        }
      }

      if (!claimsEmail.value) {
        const email = extractEmail(line);
        if (email) {
          claimsEmail = makeField(email, 0.92, page.pageNumber, line);
        }
      }

      // Coverages & explicit exclusions
      for (const matcher of COVERAGE_MATCHERS) {
        if (!matcher.regex.test(line)) continue;
        if (seenCategories.has(matcher.category)) continue;

        const isExcluded =
          /\b(?:exclu[es]?|non\s+couvert[es]?|non\s+assur[ée]s?|non\s+inclus[es]?|nicht\s+versichert|excluded)\b/i.test(
            line
          );

        if (isExcluded) {
          exclusionList.push(matcher.defaultLabel);
          seenCategories.add(matcher.category);
          coverages.push({
            category: matcher.category,
            label: matcher.defaultLabel,
            isCovered: false,
            deductibleAmount: null,
            limitPerEvent: null,
            limitPerYear: null,
            bonusProtected: null,
            policeReportRequired: null,
            confidence: 0.86,
            provenance: {
              pageNumber: page.pageNumber,
              quote: line.slice(0, 200),
              extractor: 'deterministic',
            },
          });
          continue;
        }

        seenCategories.add(matcher.category);
        const deductibleAmount = extractDeductibleFromLine(line);
        const limitPerEvent = extractLimitPerEvent(line);
        const limitPerYear = extractLimitPerYear(line);
        const bonusProtected = /bonus\s+prot[ée]g[ée]|protection\s+(?:de\s+)?bonus|bonusschutz/i.test(
          line
        )
          ? true
          : null;
        const policeReportRequired = /plainte|rapport\s+de\s+police|polizeirapport|police\s+obligatoire/i.test(
          line
        )
          ? true
          : null;

        coverages.push({
          category: matcher.category,
          label: matcher.defaultLabel,
          isCovered: true,
          deductibleAmount,
          limitPerEvent,
          limitPerYear,
          bonusProtected,
          policeReportRequired,
          confidence: deductibleAmount !== null ? 0.9 : 0.8,
          provenance: {
            pageNumber: page.pageNumber,
            quote: line.slice(0, 200),
            extractor: 'deterministic',
          },
        });
      }
    }
  }

  if (!policyNumber.value && secondaryPolicyNumber.value) {
    policyNumber = secondaryPolicyNumber;
  }

  // Apply country insurer directory match (overrides weak/missing insurer & ensures up-to-date 24/7 claims phone)
  const resolvedPreset =
    matchedPreset ??
    (insurerName.value
      ? findInsurerPresetByName(insurerName.value, options?.countryCode)
      : null);

  const isInternationalPolicy =
    Boolean(resolvedPreset?.isInternationalPrimary) ||
    isInternationalCoverageText(fullText, options?.filename);
  const countryCodeForPhones: CountryCode =
    resolvedPreset?.countryCode ?? options?.countryCode ?? 'CH';

  if (resolvedPreset) {
    if (!insurerName.value || insurerName.confidence < 0.85) {
      insurerName = makeField(
        resolvedPreset.name,
        0.95,
        1,
        `Annuaire assureurs (${resolvedPreset.countryCode})`
      );
    }
    if (!emergencyPhoneAbroad.value && resolvedPreset.claimsPhoneAbroad) {
      emergencyPhoneAbroad = makeField(
        resolvedPreset.claimsPhoneAbroad,
        0.93,
        1,
        `Numéro international officiel (${resolvedPreset.name})`
      );
    }
    if (!emergencyPhoneLocal.value) {
      emergencyPhoneLocal = makeField(
        isInternationalPolicy && resolvedPreset.claimsPhoneAbroad
          ? resolvedPreset.claimsPhoneAbroad
          : resolvedPreset.claimsPhoneLocal,
        0.92,
        1,
        `Numéro sinistres officiel (${resolvedPreset.name})`
      );
    }
  }

  if (!emergencyPhoneLocal.value && fallbackPhone) {
    emergencyPhoneLocal = makeField(
      fallbackPhone.phone,
      0.72,
      fallbackPhone.pageNumber,
      fallbackPhone.line
    );
  }

  // For international coverages (e.g. TCS Livret ETI / ETI+), ensure the primary emergency
  // number uses the international format (+41 ...) instead of a domestic-only number (0800 ...)
  if (isInternationalPolicy) {
    if (
      !emergencyPhoneAbroad.value &&
      emergencyPhoneLocal.value &&
      !/^0(?:800|848|844)\b/.test(emergencyPhoneLocal.value)
    ) {
      emergencyPhoneAbroad = makeField(
        formatPhoneToInternational(
          emergencyPhoneLocal.value,
          countryCodeForPhones
        ),
        emergencyPhoneLocal.confidence,
        emergencyPhoneLocal.provenance?.pageNumber ?? 1,
        emergencyPhoneLocal.provenance?.quote
      );
    }
    if (emergencyPhoneAbroad.value) {
      const localIsDomesticOnly =
        !emergencyPhoneLocal.value ||
        !emergencyPhoneLocal.value.startsWith('+');
      if (localIsDomesticOnly) {
        emergencyPhoneLocal = makeField(
          emergencyPhoneAbroad.value,
          Math.max(emergencyPhoneAbroad.confidence, 0.93),
          emergencyPhoneAbroad.provenance?.pageNumber ?? 1,
          emergencyPhoneAbroad.provenance?.quote
        );
      }
    }
  }

  // Infer annual from monthly or monthly from annual if one is missing
  if (!annualPremium.value && monthlyPremium.value !== null) {
    annualPremium = makeField(
      Math.round(monthlyPremium.value * 12 * 100) / 100,
      0.74,
      monthlyPremium.provenance?.pageNumber ?? 1,
      'Calculated as monthlyPremium * 12'
    );
  } else if (!monthlyPremium.value && annualPremium.value !== null) {
    monthlyPremium = makeField(
      Math.round((annualPremium.value / 12) * 100) / 100,
      0.75,
      annualPremium.provenance?.pageNumber ?? 1,
      'Calculated as annualPremium / 12'
    );
  }

  const policyRole = makeField(
    detectPolicyRole(fullText, coverages),
    coverages.length > 0 ? 0.85 : 0.5,
    1
  );

  const exclusions =
    exclusionList.length > 0
      ? makeField(exclusionList, 0.85, 1)
      : emptyField<string[]>();

  const claimsProcedure = extractClaimsProcedureFromPages(ocr);

  return {
    insurerName,
    policyNumber,
    policyRole,
    greenCardCode,
    currency,
    startDate,
    endDate,
    cancellationNoticeDays,
    annualPremium,
    monthlyPremium,
    paymentInterval,
    emergencyPhoneLocal,
    emergencyPhoneAbroad,
    claimsEmail,
    claimsProcedure,
    cgaVersion,
    coverages,
    exclusions,
  };
}
