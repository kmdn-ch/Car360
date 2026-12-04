import {
  formatPhoneToInternational,
  isInternationalCoverageText,
} from '../../domain/presets/insurers';
import type {
  CountryCode,
  MaintenanceCategory,
  MaintenanceInvoiceExtraction,
  WarrantyCategory,
  WarrantyExtraction,
} from '../../domain/schemas';
import {
  extractClaimsProcedureFromPages,
  findValueInPdfTables,
} from '../documentTemplates';
import {
  detectCurrency,
  emptyField,
  extractEmail,
  extractPhones,
  isLikelyLicensePlate,
  makeField,
  parseAmount,
  parseFlexibleDate,
} from '../primitives';
import type { DocumentOcrResult } from '../types';

function inferMaintenanceCategory(text: string): MaintenanceCategory {
  const lower = text.toLowerCase();
  if (/pneu|roue|montage\s+[ée]t[ée]|montage\s+hiver|reifen/.test(lower)) {
    return 'tires';
  }
  if (/frein|plaquette|disque|bremse/.test(lower)) {
    return 'brakes';
  }
  if (/expertise|\bmfk\b|contr[ôo]le\s+technique|t[üu]v/.test(lower)) {
    return 'inspection';
  }
  if (/vidange|appoint\s+d['’]huile|huile\s+moteur|[öo]lwechsel/.test(lower)) {
    return 'oil';
  }
  if (/service\s+p[ée]riodique|entretien|r[ée]vision|inspektion/.test(lower)) {
    return 'service';
  }
  if (/accessoire|tapis|porte-?v[ée]lo|coffre\s+de\s+toit/.test(lower)) {
    return 'accessory';
  }
  if (/r[ée]paration|remplacement|carrosserie|reparatur/.test(lower)) {
    return 'repair';
  }
  return 'other';
}

export function parseMaintenanceInvoice(
  ocr: DocumentOcrResult
): MaintenanceInvoiceExtraction {
  const fullText = ocr.pages.map((p) => p.rawText).join('\n');
  const detectedCurrency = detectCurrency(fullText);
  const currency = detectedCurrency
    ? makeField(detectedCurrency, 0.9, 1)
    : emptyField<string>();

  let date = emptyField<string>();
  let odometerKm = emptyField<number>();
  let providerName = emptyField<string>();
  let title = emptyField<string>();
  let totalAmount = emptyField<number>();
  const items: string[] = [];

  for (const page of ocr.pages) {
    const lines = page.rawText.split(/\r?\n/);

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;

      if (!providerName.value) {
        const m = line.match(/(?:garage|atelier|concessionnaire|prestataire)\s*[:.]?\s*(.{3,80})/i);
        if (m?.[1]) {
          providerName = makeField(m[1].trim(), 0.85, page.pageNumber, line);
        }
      }

      if (!date.value && /date|facture\s+du|rechnungsdatum/i.test(line)) {
        const d = parseFlexibleDate(line);
        if (d) date = makeField(d, 0.9, page.pageNumber, line);
      }

      if (!odometerKm.value) {
        const km = line.match(/(?:kilom[ée]trage|compteur|km-?stand)\s*[:.]?\s*([\d'’.\s]+)\s*km/i);
        if (km?.[1]) {
          const val = parseAmount(km[1]);
          if (val !== null) {
            odometerKm = makeField(Math.round(val), 0.92, page.pageNumber, line);
          }
        }
      }

      if (!title.value && /objet|travaux|description|prestation/i.test(line)) {
        const val = line.replace(/^(?:objet|travaux|description|prestation)\s*[:.]?\s*/i, '').trim();
        if (val.length >= 3) {
          title = makeField(val, 0.84, page.pageNumber, line);
        }
      }

      if (/total\s*(?:ttc|net|[àa]\s*payer)?|montant\s+total|gesamtbetrag/i.test(line)) {
        const m = line.match(/(?:CHF|EUR|Fr\.?|€)\s*([\d'’.,\s]+(?:–|-)?)|([\d'’.,]+)\s*(?:CHF|EUR|€)/i);
        const rawAmt = m?.[1] ?? m?.[2];
        if (rawAmt) {
          const val = parseAmount(rawAmt);
          if (val !== null) {
            totalAmount = makeField(val, 0.93, page.pageNumber, line);
          }
        }
      }

      if (/^[-•*]\s+/.test(line)) {
        items.push(line.replace(/^[-•*]\s+/, '').trim());
      }
    }
  }

  const category = makeField(inferMaintenanceCategory(fullText), 0.82, 1);
  if (!title.value && items[0]) {
    title = makeField(items[0], 0.72, 1);
  }

  return {
    date,
    odometerKm,
    providerName,
    category,
    title,
    totalAmount,
    currency,
    lineItems: items.length > 0 ? makeField(items, 0.8, 1) : emptyField<string[]>(),
  };
}

const WARRANTY_COVERAGE_MATCHERS: [RegExp, string][] = [
  [/\bmoteur\b|motor/i, 'Moteur'],
  [/bo[îi]te\s+de\s+vitesses?|transmission|getriebe/i, 'Boîte & Transmission'],
  [/batterie\s+(?:haute\s+tension|hv|traction)|hochvoltbatterie/i, 'Batterie haute tension'],
  [/syst[èe]me\s+[ée]lectrique|[ée]lectronique|calculateur|elektrik/i, 'Électrique & Électronique'],
  [/freins?|direction|suspension|essieu|bremsen|lenkung/i, 'Freins / Direction / Suspension'],
  [/climatisation|refroidissement|turbo|alimentation|klimaanlage/i, 'Climatisation / Turbo'],
  [/pi[èe]ces?\s+(?:et|&)\s+main[- ]d['’][œo]uvre|teile\s+und\s+arbeit/i, "Pièces et main-d'œuvre"],
  [/assistance|mobilit[ée]|d[ée]pannage|remorquage|mobilit[äa]t/i, 'Assistance / Mobilité'],
  [/corrosion|perforation|peinture|carrosserie|durchrostung/i, 'Carrosserie / Anticorrosion'],
];

const WARRANTY_POLICY_LABEL_RE =
  /(?:n[°o]\s*(?:de\s+|d['’])?(?:police|contrat|garantie|certificat|r[ée]f[ée]rence|dossier)|num[ée]ro\s+(?:de\s+|d['’])?(?:police|contrat|garantie|certificat)|(?:police|contrat|garantie|certificat)\s*(?:n[°o]|nr\.?|:)|garantie-?nr\.?|policen-?nr\.?|vertrags-?nr\.?|policy\s*(?:no\.?|number|#)|warranty\s*(?:no\.?|number|#))\s*[:.#-]?\s*([^\n]+)/i;

const WARRANTY_POLICY_HEADER_RE =
  /^(?:n[°o]\s*(?:de\s+|d['’])?(?:police|contrat|garantie|certificat|r[ée]f[ée]rence)|num[ée]ro\s+(?:de\s+|d['’])?(?:police|contrat|garantie|certificat)|garantie-?nr\.?|policen-?nr\.?|vertrags-?nr\.?|policy\s*(?:no\.?|number)|warranty\s*(?:no\.?|number))\s*[:.#-]?$/i;

function isLikelyPersonalMobilePhone(phone: string): boolean {
  const compact = phone.replace(/[\s().-]/g, '');
  return (
    /^(?:\+41|0041|0)7[6-9]\d{7}$/.test(compact) ||
    /^(?:\+33|0033|0)[67]\d{8}$/.test(compact)
  );
}

function cleanWarrantyPolicyId(
  raw: string,
  knownPlateNumber?: string
): string | null {
  const firstCol = raw.split(/\s{2,}|[|;\t]/)[0]?.trim() ?? '';
  const stripped = firstCol.replace(/^(?:n[°o]\.?|nr\.?|[:.\-#\s])+/i, '').trim();
  if (!stripped) return null;
  const words = stripped.split(/\s+/);
  const picked: string[] = [];
  for (let i = 0; i < words.length && picked.length < 3; i += 1) {
    const tok = (words[i] ?? '').replace(/[,;:]+$/, '');
    if (!tok) break;
    if (/^\d{1,2}[./-]\d{1,2}[./-]\d{2,4}$/.test(tok)) break;
    if (picked.length === 0) {
      if (!/^[A-Z0-9][A-Z0-9'’\-/.]*$/i.test(tok)) break;
      if (!/\d/.test(tok) && !/^[A-Z]{1,4}[-/.]?$/i.test(tok)) break;
      picked.push(tok);
    } else if (/^[A-Z0-9\-/.]{1,10}$/i.test(tok) && /\d/.test(tok)) {
      picked.push(tok);
    } else {
      break;
    }
  }
  const cand = picked.join(' ').replace(/[.\-/]+$/, '').trim();
  if (cand.length < 4 || cand.length > 36) return null;
  const digitCount = (cand.match(/\d/g) ?? []).length;
  if (digitCount < 4) return null;
  if (/^(?:\+|00)\d|^0(?:800|848|844|58|44|21|22|31)\s?\d/.test(cand)) return null;
  if (isLikelyLicensePlate(cand, knownPlateNumber)) return null;
  return cand;
}

/**
 * Template-driven parser for manufacturer, extended, battery, and parts warranties.
 * Targets: startDate, policyNumber, coverages/coverageSummary, and reporting procedure / phone.
 */
export function parseWarrantyCertificate(
  ocr: DocumentOcrResult,
  options?: {
    countryCode?: CountryCode;
    knownPlateNumber?: string;
    filename?: string;
  }
): WarrantyExtraction {
  const fullText = ocr.pages.map((p) => p.rawText).join('\n');

  let title = emptyField<string>();
  let provider = emptyField<string>();
  let policyNumber = emptyField<string>();
  let startDate = emptyField<string>();
  let endDate = emptyField<string>();
  let maxKm = emptyField<number>();
  let coverageSummary = emptyField<string>();
  let claimsPhone = emptyField<string>();
  let claimsEmail = emptyField<string>();

  const lower = fullText.toLowerCase();
  let inferredCategory: WarrantyCategory = 'other';
  if (/batterie|haute\s+tension|hv\s+battery/.test(lower)) {
    inferredCategory = 'battery';
  } else if (/extension\s+de\s+garantie|prolongation|garantie\s+occasion|quality1|real\s+garant/i.test(lower)) {
    inferredCategory = 'extended';
  } else if (/garantie\s+constructeur|usine|manufacturer/.test(lower)) {
    inferredCategory = 'manufacturer';
  } else if (/pi[èe]ces|pneus/.test(lower)) {
    inferredCategory = 'parts';
  }

  // Table lookup for warranty policy/contract number
  const tblPolicy = findValueInPdfTables(ocr.pages, WARRANTY_POLICY_HEADER_RE);
  if (tblPolicy?.value) {
    const cleaned = cleanWarrantyPolicyId(
      tblPolicy.value,
      options?.knownPlateNumber
    );
    if (cleaned) {
      policyNumber = makeField(
        cleaned,
        0.92,
        tblPolicy.pageNumber,
        tblPolicy.quote
      );
    }
  }

  const detectedCoverageLabels: string[] = [];
  let explicitCoverageLine: { text: string; pageNumber: number } | null = null;
  let fallbackPhone: { phone: string; pageNumber: number; line: string } | null =
    null;

  for (const page of ocr.pages) {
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
      if (!line) continue;

      if (!title.value && /garantie|warranty/i.test(line)) {
        title = makeField(line.slice(0, 120), 0.82, page.pageNumber, line);
      }

      if (
        !provider.value &&
        /(?:prestataire|organisme|constructeur|fournisseur|assureur|garant|provider)\s*[:.]?\s*(.{3,80})/i.test(
          line
        )
      ) {
        const m = line.match(
          /(?:prestataire|organisme|constructeur|fournisseur|assureur|garant|provider)\s*[:.]?\s*(.{3,80})/i
        );
        if (m?.[1]) {
          provider = makeField(m[1].trim(), 0.86, page.pageNumber, line);
        }
      }

      if (!policyNumber.value) {
        const inlinePol = line.match(WARRANTY_POLICY_LABEL_RE);
        const cand = inlinePol?.[1]
          ? cleanWarrantyPolicyId(inlinePol[1], options?.knownPlateNumber)
          : WARRANTY_POLICY_HEADER_RE.test(line) && nextLine
            ? cleanWarrantyPolicyId(nextLine, options?.knownPlateNumber)
            : null;
        if (cand) {
          policyNumber = makeField(cand, 0.91, page.pageNumber, line);
        }
      }

      // Period range or individual start/end dates
      if (!startDate.value || !endDate.value) {
        const range = line.match(
          /(?:du|validit[ée]|valable\s+du|p[ée]riode|d[ée]but|dur[ée]e|von)\s*[:.]?\s*(\d{1,2}[./-]\d{1,2}[./-]\d{4}|\d{4}-\d{2}-\d{2})\s*(?:au|[àa]|bis|[–—-])\s*(\d{1,2}[./-]\d{1,2}[./-]\d{4}|\d{4}-\d{2}-\d{2})/i
        );
        if (range?.[1] && range[2]) {
          const s = parseFlexibleDate(range[1]);
          const e = parseFlexibleDate(range[2]);
          if (s && !startDate.value) {
            startDate = makeField(s, 0.92, page.pageNumber, line);
          }
          if (e && !endDate.value) {
            endDate = makeField(e, 0.92, page.pageNumber, line);
          }
        } else {
          if (
            !startDate.value &&
            /d[ée]but|date\s+d['’]effet|valable\s+d[èe]s|\bdu\b|beginn|start/i.test(
              line
            )
          ) {
            const d =
              parseFlexibleDate(line) ??
              (nextLine ? parseFlexibleDate(nextLine) : null);
            if (d) startDate = makeField(d, 0.88, page.pageNumber, line);
          }

          if (
            !endDate.value &&
            /fin|jusqu['’]au|[ée]ch[ée]ance|expiration|ablauf|end/i.test(line)
          ) {
            const d =
              parseFlexibleDate(line) ??
              (nextLine ? parseFlexibleDate(nextLine) : null);
            if (d) endDate = makeField(d, 0.88, page.pageNumber, line);
          }
        }
      }

      if (!maxKm.value) {
        const km = line.match(
          /(?:max\.?|plafond|limite|jusqu['’][àa])\s*[:.]?\s*(\d[\d'’.\s]*)\s*km/i
        );
        if (km?.[1]) {
          const val = parseAmount(km[1]);
          if (val !== null) {
            maxKm = makeField(Math.round(val), 0.9, page.pageNumber, line);
          }
        }
      }

      // Structured coverage detection + explicit coverage description line
      for (const [re, label] of WARRANTY_COVERAGE_MATCHERS) {
        if (re.test(line) && !detectedCoverageLabels.includes(label)) {
          detectedCoverageLabels.push(label);
        }
      }
      if (
        !explicitCoverageLine &&
        /(?:couverture|prestations?\s+couvertes?|organes?\s+couverts?|objet\s+de\s+la\s+garantie|coverage)/i.test(
          line
        )
      ) {
        const cleaned = line
          .replace(
            /^(?:couverture|prestations?\s+couvertes?|organes?\s+couverts?|objet\s+de\s+la\s+garantie|coverage)\s*[:.]?\s*/i,
            ''
          )
          .trim();
        const body = cleaned.length >= 6 ? cleaned : nextLine;
        if (body.length >= 6) {
          explicitCoverageLine = {
            text: body.slice(0, 240),
            pageNumber: page.pageNumber,
          };
        }
      }

      // Reporting / claims phone & email
      const phones = extractPhones(line);
      for (const rawPhone of phones) {
        if (isLikelyPersonalMobilePhone(rawPhone)) continue;
        const normalized =
          /^00[1-9]/.test(rawPhone) && !/^00800/.test(rawPhone)
            ? `+${rawPhone.slice(2)}`
            : rawPhone;
        if (
          /(?:sinistre|garantie|panne|urgence|assistance|signalement|d[ée]claration|service|hotline|t[ée]l|schaden|claims)/i.test(
            line
          ) &&
          !claimsPhone.value
        ) {
          claimsPhone = makeField(normalized, 0.9, page.pageNumber, line);
        } else if (!fallbackPhone) {
          fallbackPhone = {
            phone: normalized,
            pageNumber: page.pageNumber,
            line,
          };
        }
      }

      if (!claimsEmail.value) {
        const email = extractEmail(line);
        if (email) {
          claimsEmail = makeField(email, 0.9, page.pageNumber, line);
        }
      }
    }
  }

  if (!claimsPhone.value && fallbackPhone) {
    claimsPhone = makeField(
      fallbackPhone.phone,
      0.76,
      fallbackPhone.pageNumber,
      fallbackPhone.line
    );
  }
  if (
    claimsPhone.value &&
    isInternationalCoverageText(fullText, options?.filename) &&
    !claimsPhone.value.startsWith('+')
  ) {
    claimsPhone = makeField(
      formatPhoneToInternational(claimsPhone.value, options?.countryCode ?? 'CH'),
      claimsPhone.confidence,
      claimsPhone.provenance?.pageNumber ?? 1,
      claimsPhone.provenance?.quote
    );
  }

  // Merge detected structured coverages and explicit coverage line into a crisp summary
  if (explicitCoverageLine && detectedCoverageLabels.length > 0) {
    const joined = `${explicitCoverageLine.text} (${detectedCoverageLabels.join(', ')})`.slice(
      0,
      400
    );
    coverageSummary = makeField(joined, 0.86, explicitCoverageLine.pageNumber);
  } else if (explicitCoverageLine) {
    coverageSummary = makeField(
      explicitCoverageLine.text,
      0.84,
      explicitCoverageLine.pageNumber
    );
  } else if (detectedCoverageLabels.length > 0) {
    coverageSummary = makeField(detectedCoverageLabels.join(' · '), 0.82, 1);
  }

  const claimsProcedure = extractClaimsProcedureFromPages(ocr);

  return {
    title,
    provider,
    policyNumber,
    category: makeField(inferredCategory, 0.84, 1),
    startDate,
    endDate,
    maxKm,
    coverageSummary,
    claimsPhone,
    claimsEmail,
    claimsProcedure,
  };
}
