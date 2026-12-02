import type {
  CoverageCategory,
  InsurancePolicyExtraction,
  PaymentInterval,
  PolicyRole,
} from '../../domain/schemas';
import {
  detectCurrency,
  emptyField,
  extractEmail,
  extractPhones,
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
    regex: /bris\s+de\s+glace|pare-?brise|glasbruch|vetri/i,
  },
  {
    category: 'parking_damage',
    defaultLabel: 'Dommages de parc',
    regex: /dommages?\s+de\s+parc|dommages?\s+de\s+parking|parkschaden|danni\s+di\s+parcheggio/i,
  },
  {
    category: 'full_casco',
    defaultLabel: 'Casco complète (Collision)',
    regex: /casco\s+compl[èe]te|tous\s+risques|vollkasko|collision|kollision/i,
  },
  {
    category: 'partial_casco',
    defaultLabel: 'Casco partielle',
    regex: /casco\s+partielle|teilkasko|incendie.*vol|gr[êe]le/i,
  },
  {
    category: 'liability',
    defaultLabel: 'Responsabilité civile',
    regex: /responsabilit[ée]\s+civile|\bRC\b|haftpflicht|responsabilit[àa]\s+civile/i,
  },
  {
    category: 'gross_negligence',
    defaultLabel: 'Négligence grave',
    regex: /n[ée]gligence\s+grave|faute\s+grave|grobfahrl[äa]ssigkeit/i,
  },
  {
    category: 'roadside',
    defaultLabel: 'Assistance dépannage',
    regex: /assistance\s+d[ée]pannage|d[ée]pannage|pannenhilfe|roadside/i,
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
    regex: /accidents?\s+occupants?|insassen|conducteur/i,
  },
  {
    category: 'personal_items',
    defaultLabel: 'Effets personnels',
    regex: /effets\s+personnels|mitgef[üu]hrte\s+sachen/i,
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

function extractDeductibleFromLine(line: string): number | null {
  const m = line.match(
    /(?:franchise|selbstbehalt|deductible)\s*[:.]?\s*(?:CHF|EUR|Fr\.?|€)?\s*(\d[\d'’.,\s]*(?:–|-)?)/i
  );
  if (!m?.[1]) return null;
  return parseAmount(m[1]);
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

/**
 * Deterministic multi-insurer policy extractor covering premiums, dates,
 * deductibles, limits, bonus protection, exclusions, and emergency phones.
 */
export function parseInsurancePolicy(
  ocr: DocumentOcrResult
): InsurancePolicyExtraction {
  const fullText = ocr.pages.map((p) => p.rawText).join('\n');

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

  for (const page of ocr.pages) {
    const lines = page.rawText.split(/\r?\n/);

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;

      if (!insurerName.value) {
        const ins = line.match(
          /(?:assureur|compagnie|versicherer|insurer)\s*[:.]?\s*(.{3,90})/i
        );
        if (ins?.[1]) {
          insurerName = makeField(ins[1].trim(), 0.9, page.pageNumber, line);
        }
      }

      if (!policyNumber.value) {
        const pol = line.match(
          /(?:n[°o]\s*(?:de\s*)?police|police\s*n[°o]|policen-?nr\.?|policy\s*(?:no|number))\s*[:.]?\s*([A-Z0-9'’\-/ ]{4,32})/i
        );
        if (pol?.[1]) {
          policyNumber = makeField(pol[1].trim(), 0.94, page.pageNumber, line);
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

      // Period / start & end dates
      if (!startDate.value || !endDate.value) {
        const rangeMatch = line.match(
          /(?:du|validit[ée]|p[ée]riode|d[ée]but|von)\s*[:.]?\s*(\d{1,2}[./-]\d{1,2}[./-]\d{4}|\d{4}-\d{2}-\d{2})\s*(?:au|[àa]|bis|-)\s*(\d{1,2}[./-]\d{1,2}[./-]\d{4}|\d{4}-\d{2}-\d{2})/i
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
          if (!startDate.value && /d[ée]but|beginn|start\s*date/i.test(line)) {
            const s = parseFlexibleDate(line);
            if (s) startDate = makeField(s, 0.88, page.pageNumber, line);
          }
          if (!endDate.value && /[ée]ch[ée]ance|fin\s+du\s+contrat|ablauf|end\s*date/i.test(line)) {
            const e = parseFlexibleDate(line);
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

      // Premiums (supports Swiss 1'420.00 and French space-separated 1 420,00)
      if (
        !annualPremium.value &&
        /prime\s+(?:annuelle|totale)|cotisation\s+annuelle|jahrespr[äa]mie|annual\s+premium/i.test(
          line
        )
      ) {
        const m = line.match(
          /(?:CHF|EUR|Fr\.?|€)\s*(\d{1,3}(?:['’ ]\d{3})+(?:[.,]\d{1,2})?(?:[–-])?|\d+(?:[.,]\d{1,2})?(?:[–-])?)|(\d{1,3}(?:['’ ]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(?:CHF|EUR|€)/i
        );
        const rawAmt = m?.[1] ?? m?.[2];
        if (rawAmt) {
          const amt = parseAmount(rawAmt);
          if (amt !== null) {
            annualPremium = makeField(amt, 0.92, page.pageNumber, line);
          }
        }
      }

      if (
        !monthlyPremium.value &&
        /mensualit[ée]|prime\s+mensuelle|cotisation\s+mensuelle|par\s+mois|monatspr[äa]mie|monthly\s+premium/i.test(
          line
        )
      ) {
        const m = line.match(
          /(?:CHF|EUR|Fr\.?|€)\s*(\d{1,3}(?:['’ ]\d{3})+(?:[.,]\d{1,2})?(?:[–-])?|\d+(?:[.,]\d{1,2})?(?:[–-])?)|(\d{1,3}(?:['’ ]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(?:CHF|EUR|€)/i
        );
        const rawAmt = m?.[1] ?? m?.[2];
        if (rawAmt) {
          const amt = parseAmount(rawAmt);
          if (amt !== null) {
            monthlyPremium = makeField(amt, 0.9, page.pageNumber, line);
          }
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

      // Phones & claims email
      const phones = extractPhones(line);
      if (phones.length > 0) {
        if (/[ée]tranger|ausland|abroad/i.test(line) && !emergencyPhoneAbroad.value && phones[0]) {
          emergencyPhoneAbroad = makeField(phones[0], 0.9, page.pageNumber, line);
        } else if (/(?:sinistre|urgence|t[ée]l|centrale|d[ée]pannage|schaden|claims|24\/7)/i.test(line) && !emergencyPhoneLocal.value && phones[0]) {
          emergencyPhoneLocal = makeField(phones[0], 0.9, page.pageNumber, line);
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
          /\b(?:exclu[es]?|non\s+couvert[es]?|non\s+assur[ée]s?|nicht\s+versichert|excluded)\b/i.test(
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

  // Infer monthly from annual if missing
  if (!monthlyPremium.value && annualPremium.value !== null) {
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
    cgaVersion,
    coverages,
    exclusions,
  };
}
