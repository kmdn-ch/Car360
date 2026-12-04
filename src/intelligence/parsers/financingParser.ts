import {
  detectLenderPresetInText,
  findLenderPresetByName,
} from '../../domain/presets/lenders';
import type {
  CountryCode,
  FinancingContractExtraction,
} from '../../domain/schemas';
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

type ScheduleRow =
  FinancingContractExtraction['amortizationSchedule']['rows'][number];

/**
 * Extracts monetary / percentage numeric tokens from a table row while properly
 * keeping space-separated thousands together (e.g. "35 420.50", "12 500,00", "1'245.50").
 * Note: pdfjs-dist separates distinct table columns by 2+ spaces ("  "), whereas
 * thousands separators inside a single number use at most 1 space or apostrophe.
 */
function extractNumericTokens(line: string): number[] {
  // Split on explicit column separators (pipes, tabs, semicolons, or 2+ spaces) first
  const chunks = line
    .replace(/CHF|EUR|Fr\.?|€/gi, '  ')
    .split(/[|;\t]|\s{2,}/)
    .map((c) => c.trim())
    .filter(Boolean);

  const nums: number[] = [];
  const tokenRe =
    /\b\d{1,3}(?:['’ ]\d{3})+(?:[.,]\d{1,2})?(?:[–-])?(?!\d|[.,]\d)|\b\d+(?:[.,]\d{1,2})(?:[–-])?(?!\d|[.,]\d)|\b\d+\b/g;

  for (const chunk of chunks) {
    // Skip pure date tokens and Swiss matricule triplets (e.g. 987.654.321)
    if (
      /^\d{1,2}[./-]\d{1,2}[./-]\d{2,4}$/.test(chunk) ||
      /^\d{3}\.\d{3}\.\d{3}$/.test(chunk)
    ) {
      continue;
    }
    const sanitizedChunk = chunk
      .replace(/\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b/g, ' ')
      .replace(/\b\d{3}\.\d{3}\.\d{3}\b/g, ' ');
    const matches = sanitizedChunk.match(tokenRe) ?? [];
    for (const token of matches) {
      const val = parseAmount(token);
      if (val !== null) nums.push(val);
    }
  }
  return nums;
}

type ColumnRole =
  | 'monthly'
  | 'principal'
  | 'interest'
  | 'balance'
  | 'buyout'
  | 'factor'
  | 'ignore';

function detectHeaderColumnOrder(headerLine: string): ColumnRole[] | null {
  const lower = headerLine.toLowerCase();
  const segments = lower
    .split(/[|;\t]|\s{2,}/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (segments.length < 2) return null;

  const roles: ColumnRole[] = [];
  for (const seg of segments) {
    if (
      /^(?:n[°o]?|mois|p[ée]riode|rang|monat|month|date|[ée]ch[ée]ance|datum)\b/.test(
        seg
      )
    ) {
      continue;
    }
    if (/rachat|r[ée]siliation|buyout|abl[öo]se|solde\s+de\s+r[ée]siliation/.test(seg)) {
      roles.push('buyout');
    } else if (/mensualit|loyer|redevance|rate|payment|annuit/.test(seg)) {
      roles.push('monthly');
    } else if (/int[ée]r[êe]t|zins|interest/.test(seg)) {
      roles.push('interest');
    } else if (
      /capital\s+restant|solde\s+restant|solde|restschuld|restkapital|balance|encours/.test(
        seg
      )
    ) {
      roles.push('balance');
    } else if (/amortissement|capital|tilgung|principal/.test(seg)) {
      roles.push('principal');
    } else if (/facteur|%|pct|taux|quote/.test(seg)) {
      roles.push('factor');
    } else if (/tva|mwst|assurance/.test(seg)) {
      roles.push('ignore');
    }
  }

  return roles.length >= 1 ? roles : null;
}

/**
 * Extracts multi-row amortization / early-buyout schedule tables deterministically
 * from PDF native text rows, PDF table blocks, and OCR text rows.
 * Supports both month-indexed tables ("1  01.02.2026  ...") and date-first tables ("01.02.2026  ...").
 */
function parseAmortizationSchedule(
  ocr: DocumentOcrResult
): FinancingContractExtraction['amortizationSchedule'] {
  const fullText = ocr.pages.map((p) => p.rawText).join('\n');
  const hasAnyFinancingContext =
    /\b(?:amortissement|rachat|r[ée]siliation|solde\s+restant|capital\s+restant|mensualit[ée]s?|loyer|redevance|leasing|cr[ée]dit|restwert|monatsrate|tilgung|zins|CHF|EUR)\b|Fr\.\s*\d|€/i.test(
      fullText
    );
  const rowsByMonth = new Map<number, ScheduleRow>();
  let firstPage = 1;
  let quote: string | undefined;
  let autoDateRowCounter = 0;

  // Carry table state across multi-page amortization schedules!
  let inScheduleBlock = false;
  let hasBuyoutColumn = false;
  let hasPrincipalInterestColumns = false;
  let hasMonthlyColumn = false;
  let detectedRoles: ColumnRole[] | null = null;

  for (const page of ocr.pages) {
    const rawLines = page.rawText.split(/\r?\n/);
    const geometricTableLines = (page.tables ?? []).flatMap((tbl) =>
      tbl.map((row) => row.join('  |  '))
    );
    const lines = [...geometricTableLines, ...rawLines];

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;

      const isHeaderLine =
        /tableau\s+d['’]amortissement|plan\s+d['’]amortissement|plan\s+de\s+remboursement|[ée]ch[ée]ancier|valeur\s+de\s+rachat|r[ée]siliation\s+anticip[ée]e|amortisationstabelle|capital\s+restant|solde\s+restant/i.test(
          line
        ) ||
        (/mois|p[ée]riode|date|[ée]ch[ée]ance|n[°o]/i.test(line) &&
          /solde|capital|rachat|amortissement|mensualit|loyer|redevance|int[ée]r[êe]t|restschuld|restwert/i.test(
            line
          ));

      if (isHeaderLine) {
        inScheduleBlock = true;
        if (rowsByMonth.size === 0) firstPage = page.pageNumber;
        if (!quote) quote = line.slice(0, 180);

        if (/rachat|r[ée]siliation|buyout|abl[öo]se/i.test(line)) {
          hasBuyoutColumn = true;
        }
        if (
          /int[ée]r[êe]t|zins|interest/i.test(line) &&
          /capital|amortissement|tilgung|principal/i.test(line)
        ) {
          hasPrincipalInterestColumns = true;
        }
        if (/mensualit|loyer|redevance|rate|payment/i.test(line)) {
          hasMonthlyColumn = true;
        }
        const roles = detectHeaderColumnOrder(line);
        if (roles) detectedRoles = roles;
        continue;
      }

      // Pattern 1: row starting with month index (e.g. "1  01.03.2026  ...", "1.  ...", "Mois 12  ...", "1/48  ...")
      let monthIndex: number | null = null;
      let rest = '';

      const indexedMatch = line.match(
        /^(?:mois\s*|n[°o]\s*)?(\d{1,3})(?:\/\d{1,3}|\.)?\s*(?:[|;,\t]|\s{1,})(.+)$/i
      );
      if (indexedMatch?.[1] && indexedMatch[2]) {
        const candidateIdx = Number.parseInt(indexedMatch[1], 10);
        // Reject years like "2026" or invalid month numbers
        if (candidateIdx >= 1 && candidateIdx <= 240) {
          // Ensure the remainder actually looks like monetary/date columns (not Swiss Permis codes like "15 GE 334455  18 987.654.321" or "30 1520  32 580")
          const looksLikeMonetaryColumn =
            /(?:\bCHF\b|\bEUR\b|Fr\.\s*\d|€|\b\d+[.,]\d{2}(?:[–-])?(?!\d|[.,]\d)|\b\d{1,3}['’]\d{3}(?:[.,]\d{2})?(?!\d|[.,]\d))/i.test(
              indexedMatch[2]
            );
          const looksLikeData =
            looksLikeMonetaryColumn ||
            (inScheduleBlock &&
              /(?:\b\d{1,3}\s\d{3}(?:[.,]\d{2})?(?!\d|[.,]\d)|\b\d{1,2}[./-]\d{1,2}[./-]\d{4}\b)/.test(
                indexedMatch[2]
              ));
          if (
            looksLikeData &&
            (inScheduleBlock ||
              (hasAnyFinancingContext &&
                looksLikeMonetaryColumn &&
                /[|;\t]|\s{2,}/.test(line)))
          ) {
            monthIndex = candidateIdx;
            rest = indexedMatch[2];
          }
        }
      }

      // Pattern 2: date-first schedule row (e.g. "01.03.2026  549.00  38 400.00  39 200.00")
      if (monthIndex === null) {
        const dateFirst = line.match(
          /^(\d{4}-\d{2}-\d{2}|\d{1,2}[./-]\d{1,2}[./-]\d{4})\s*(?:[|;,\t]|\s{1,})(.+)$/
        );
        if (dateFirst?.[1] && dateFirst[2]) {
          const looksMonetary =
            /\d+[.,]\d{2}|\d{1,3}['’ ]\d{3}|CHF|EUR|Fr\.?|€/i.test(dateFirst[2]);
          if (looksMonetary && (inScheduleBlock || rowsByMonth.size > 0 || extractNumericTokens(dateFirst[2]).length >= 2)) {
            inScheduleBlock = true;
            if (rowsByMonth.size === 0) firstPage = page.pageNumber;
            autoDateRowCounter += 1;
            monthIndex = autoDateRowCounter;
            rest = `${dateFirst[1]}  ${dateFirst[2]}`;
          }
        }
      }

      if (monthIndex === null || !rest) continue;

      const dueDate = parseFlexibleDate(rest) ?? undefined;
      const restWithoutDate = dueDate
        ? rest.replace(/\d{4}-\d{2}-\d{2}|\d{1,2}[./-]\d{1,2}[./-]\d{4}/, '  ')
        : rest;

      const nums = extractNumericTokens(restWithoutDate);
      if (nums.length === 0) continue;

      // Skip obvious non-schedule lines that have huge text prose
      const alphaCount = (restWithoutDate.match(/[A-Za-zÀ-ÿ]/g) ?? []).length;
      if (alphaCount > 28 && !/CHF|EUR/i.test(restWithoutDate)) continue;

      const row: ScheduleRow = { monthIndex, dueDate };

      if (detectedRoles && detectedRoles.length === nums.length) {
        for (let idx = 0; idx < detectedRoles.length; idx += 1) {
          const role = detectedRoles[idx];
          const val = nums[idx];
          if (val === undefined) continue;
          if (role === 'monthly') row.monthlyPayment = val;
          else if (role === 'principal') row.principalAmount = val;
          else if (role === 'interest') row.interestAmount = val;
          else if (role === 'balance') row.remainingBalance = val;
          else if (role === 'buyout') row.earlyBuyoutValue = val;
          else if (role === 'factor' && val <= 120) {
            row.earlyTerminationFactorPct = val;
          }
        }
      } else if (hasPrincipalInterestColumns && nums.length >= 4) {
        // Monthly | Principal | Interest | Remaining Balance [| Buyout]
        row.monthlyPayment = nums[0];
        row.principalAmount = nums[1];
        row.interestAmount = nums[2];
        row.remainingBalance = nums[3];
        if (nums[4] !== undefined) {
          row.earlyBuyoutValue = nums[4];
        }
      } else if (hasMonthlyColumn && hasBuyoutColumn && nums.length >= 3) {
        row.monthlyPayment = nums[0];
        row.remainingBalance = nums[1];
        row.earlyBuyoutValue = nums[2];
      } else if (hasMonthlyColumn && nums.length === 2) {
        // Monthly Payment | Remaining Balance (or Buyout)
        row.monthlyPayment = nums[0];
        if (hasBuyoutColumn) {
          row.earlyBuyoutValue = nums[1];
          row.remainingBalance = nums[1];
        } else {
          row.remainingBalance = nums[1];
        }
      } else if (hasBuyoutColumn && nums.length >= 2) {
        // Leasing buyout table: Remaining Balance | Early Buyout Value [| Factor %]
        row.remainingBalance = nums[0];
        row.earlyBuyoutValue = nums[1];
        if (nums[2] !== undefined && nums[2] <= 120) {
          row.earlyTerminationFactorPct = nums[2];
        }
      } else if (nums.length === 1) {
        row.remainingBalance = nums[0];
      } else if (nums.length === 2) {
        // Heuristic: if first number is much smaller than second (e.g. 540 vs 32000), first is monthlyPayment
        const first = nums[0] ?? 0;
        const second = nums[1] ?? 0;
        if (first > 0 && first < 3_500 && second > first * 4) {
          row.monthlyPayment = first;
          row.remainingBalance = second;
        } else {
          row.remainingBalance = first;
          row.earlyBuyoutValue = second;
        }
      } else if (nums.length >= 3) {
        // Heuristic for 3+ columns without explicit headers
        const first = nums[0] ?? 0;
        const second = nums[1] ?? 0;
        const third = nums[2] ?? 0;
        if (first > 0 && first < 3_500 && (second > first * 3 || third > first * 3)) {
          row.monthlyPayment = first;
          row.remainingBalance = second;
          row.earlyBuyoutValue = third;
        } else {
          row.remainingBalance = first;
          row.earlyBuyoutValue = second;
          if (third <= 120) row.earlyTerminationFactorPct = third;
        }
      }

      if (
        row.remainingBalance === undefined &&
        row.earlyBuyoutValue !== undefined
      ) {
        row.remainingBalance = row.earlyBuyoutValue;
      }

      rowsByMonth.set(monthIndex, row);
    }
  }

  const rows = [...rowsByMonth.values()].sort(
    (a, b) => a.monthIndex - b.monthIndex
  );

  return {
    rows,
    confidence: rows.length >= 2 ? 0.92 : rows.length === 1 ? 0.7 : 0,
    provenance:
      rows.length > 0
        ? {
            pageNumber: firstPage,
            quote,
            extractor: 'deterministic',
          }
        : undefined,
  };
}

function extractAmountAfterLabel(
  line: string,
  labelRe: RegExp,
  nextLine?: string
): number | null {
  const match = line.match(labelRe);
  if (!match || match.index === undefined) return null;
  const after = line.slice(match.index + match[0].length);
  const amtRe = /(?:CHF|EUR|Fr\.?|€)?\s*(\d{1,3}(?:['’ ]\d{3})+(?:[.,]\d{1,2})?(?:[–-])?|\d+(?:[.,]\d{1,2})?(?:[–-])?)/i;
  const m = after.match(amtRe);
  if (m?.[1]) {
    const val = parseAmount(m[1]);
    if (val !== null) return val;
  }
  // Multi-line PDF/OCR fallback when label is on one line and value is directly on the next line
  if (nextLine && after.trim().length <= 6) {
    const mNext = nextLine.trim().match(amtRe);
    if (mNext?.[1]) {
      return parseAmount(mNext[1]);
    }
  }
  return null;
}

function computeMedian(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? null;
}

/**
 * Deterministic extractor for Leasing and Auto Credit contracts,
 * including amortization & early-buyout schedules and schedule-derived inference.
 */
export function parseFinancingContract(
  ocr: DocumentOcrResult,
  options?: {
    countryCode?: CountryCode;
    filename?: string;
    knownPlateNumber?: string;
  }
): FinancingContractExtraction {
  const fullText = ocr.pages.map((p) => p.rawText).join('\n');
  const matchedLenderPreset = detectLenderPresetInText(
    fullText,
    options?.countryCode,
    options?.filename
  );

  const isLeasing =
    /leasing|valeur\s+r[ée]siduelle|restwert|bailleur|redevance\s+mensuelle|loyer\s+mensuel/i.test(
      fullText
    );
  const financingType = makeField<'leasing' | 'loan'>(
    isLeasing ? 'leasing' : 'loan',
    0.92,
    1
  );

  const detectedCurrency = detectCurrency(fullText);
  const currency = detectedCurrency
    ? makeField(detectedCurrency, 0.9, 1)
    : emptyField<string>();

  let lenderName = emptyField<string>();
  let contractNumber = emptyField<string>();
  let lenderPhone = emptyField<string>();
  let lenderEmail = emptyField<string>();
  let dealerName = emptyField<string>();
  let signatureDate = emptyField<string>();
  let startDate = emptyField<string>();
  let endDate = emptyField<string>();
  let durationMonths = emptyField<number>();
  let netVehiclePrice = emptyField<number>();
  let downPayment = emptyField<number>();
  let securityDeposit = emptyField<number>();
  let monthlyPayment = emptyField<number>();
  let nominalRatePct = emptyField<number>();
  let effectiveRatePct = emptyField<number>();
  let residualValue = emptyField<number>();
  let annualKmAllowance = emptyField<number>();
  let excessKmFee = emptyField<number>();
  let earlyTerminationNoticeDays = emptyField<number>();
  let damageNotificationThreshold = emptyField<number>();
  const optionsList: string[] = [];

  for (const page of ocr.pages) {
    const lines = page.rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    for (let idx = 0; idx < lines.length; idx += 1) {
      const line = lines[idx] ?? '';
      const nextLine = lines[idx + 1];
      if (!line) continue;

      if (!lenderName.value) {
        const m =
          line.match(
            /(?:bailleur|soci[ée]t[ée]\s+de\s+leasing|donneur\s+de\s+leasing|organisme\s+de\s+(?:cr[ée]dit|financement)|leasinggeber|lender)\s*[:.]?\s*([A-Za-zÀ-ÿ0-9].{2,88})/i
          ) ??
          line.match(/\bbanque\s*:\s*([A-Za-zÀ-ÿ0-9].{2,88})/i);
        if (m?.[1]) {
          lenderName = makeField(m[1].trim(), 0.9, page.pageNumber, line);
        }
      }

      if (!contractNumber.value) {
        const m = line.match(
          /(?:n[°o]\s*(?:de\s*)?(?:contrat|leasing|dossier)|contrat\s*n[°o]|vertrags-?nr\.?|contract\s*(?:no|number))\s*[:.]?\s*([^\n]+)/i
        );
        if (m?.[1]) {
          const firstCol = m[1].split(/\s{2,}|[|;\t]/)[0]?.trim() ?? '';
          const tokenMatch = firstCol.match(
            /^([A-Z0-9'’\-/.]+(?:[ -][A-Z0-9'’\-/.]+){0,3})/i
          );
          const candidate = tokenMatch?.[1]?.trim() ?? '';
          if (
            candidate.length >= 4 &&
            /\d/.test(candidate) &&
            !isLikelyLicensePlate(candidate, options?.knownPlateNumber)
          ) {
            contractNumber = makeField(candidate, 0.93, page.pageNumber, line);
          }
        }
      }

      if (!dealerName.value) {
        const m = line.match(
          /(?:concessionnaire|fournisseur|vendeur|garage|h[äa]ndler|dealer)\s*[:.]?\s*(.{3,90})/i
        );
        if (m?.[1]) {
          dealerName = makeField(m[1].trim(), 0.86, page.pageNumber, line);
        }
      }

      if (!lenderPhone.value) {
        const phones = extractPhones(line);
        if (phones[0] && /t[ée]l|phone|contact|bailleur|service/i.test(line)) {
          lenderPhone = makeField(phones[0], 0.88, page.pageNumber, line);
        }
      }

      if (!lenderEmail.value) {
        const email = extractEmail(line);
        if (email) {
          lenderEmail = makeField(email, 0.9, page.pageNumber, line);
        }
      }

      if (
        !signatureDate.value &&
        /signature|sign[ée]\s+le|unterschrift/i.test(line)
      ) {
        const d = parseFlexibleDate(line);
        if (d) signatureDate = makeField(d, 0.9, page.pageNumber, line);
      }

      if (
        !startDate.value &&
        /d[ée]but(?:\s+du\s+(?:contrat|leasing))?|prise\s+d['’]effet|date\s+d['’]effet|vertragsbeginn|start\s*date/i.test(
          line
        )
      ) {
        const d =
          parseFlexibleDate(line) ??
          (nextLine ? parseFlexibleDate(nextLine) : null);
        if (d) startDate = makeField(d, 0.92, page.pageNumber, line);
      }

      if (
        !endDate.value &&
        /fin\s+du\s+(?:contrat|leasing)|date\s+de\s+fin|[ée]ch[ée]ance\s+finale|vertragsende|end\s*date/i.test(
          line
        )
      ) {
        const d =
          parseFlexibleDate(line) ??
          (nextLine ? parseFlexibleDate(nextLine) : null);
        if (d) endDate = makeField(d, 0.92, page.pageNumber, line);
      }

      if (!durationMonths.value) {
        const dur =
          line.match(
            /(?:dur[ée]e(?:\s+du\s+(?:contrat|leasing))?|nombre\s+de\s+(?:mensualit[ée]s|loyers|redevances)|laufzeit|duration)\s*[:.]?\s*(\d{1,3})\s*(?:mois|mensualit[ée]s|loyers|monate?|months?)?/i
          ) ?? line.match(/\b(\d{2,3})\s*(?:mensualit[ée]s|loyers\s+mensuels|redevances\s+mensuelles)\b/i);
        if (dur?.[1]) {
          const parsedDur = Number.parseInt(dur[1], 10);
          if (parsedDur >= 6 && parsedDur <= 120) {
            durationMonths = makeField(parsedDur, 0.93, page.pageNumber, line);
          }
        }
      }

      if (!netVehiclePrice.value) {
        const val = extractAmountAfterLabel(
          line,
          /(?:prix\s+(?:net|d['’]achat|catalogue|du\s+v[ée]hicule|comptant)|montant\s+(?:financ[ée]|du\s+pr[êe]t|du\s+cr[ée]dit)|capital\s+emprunt[ée]|kaufpreis|vehicle\s+price)\s*[:.]?/i,
          nextLine
        );
        if (val !== null && val >= 1_000) {
          netVehiclePrice = makeField(val, 0.9, page.pageNumber, line);
        }
      }

      if (!downPayment.value) {
        const val = extractAmountAfterLabel(
          line,
          /(?:1er\s+loyer(?:\s+major[ée])?|premier\s+loyer|acompte|apport(?:\s+initial)?|sonderzahlung|down\s+payment)\s*[:.]?/i,
          nextLine
        );
        if (val !== null) {
          downPayment = makeField(val, 0.9, page.pageNumber, line);
        }
      }

      if (!securityDeposit.value) {
        const val = extractAmountAfterLabel(
          line,
          /(?:caution|d[ée]p[ôo]t\s+de\s+garantie|kaution|security\s+deposit)\s*[:.]?/i,
          nextLine
        );
        if (val !== null) {
          securityDeposit = makeField(val, 0.88, page.pageNumber, line);
        }
      }

      if (!monthlyPayment.value) {
        const val = extractAmountAfterLabel(
          line,
          /(?:redevance(?:\s+de\s+leasing)?(?:\s+mensuelle)?|mensualit[ée](?:\s+(?:ttc|leasing|totale))?|loyer\s+mensuel(?:\s+ttc)?|monatsrate|leasingrate|monthly\s+payment)\s*[:.]?/i,
          nextLine
        );
        if (val !== null && val > 0 && val < 20_000) {
          monthlyPayment = makeField(val, 0.94, page.pageNumber, line);
        }
      }

      if (!nominalRatePct.value) {
        const m = line.match(
          /taux\s+(?:d['’]int[ée]r[êe]t\s+)?nominal|taux\s+d['’]int[ée]r[êe]t|nominalzins/i
        );
        if (m) {
          const pct = line.match(/(\d{1,2}[.,]\d{1,3})\s*%/);
          if (pct?.[1]) {
            nominalRatePct = makeField(
              Number.parseFloat(pct[1].replace(',', '.')),
              0.92,
              page.pageNumber,
              line
            );
          }
        }
      }

      if (!effectiveRatePct.value) {
        const m = line.match(
          /taux\s+(?:annuel\s+)?effectif|effektivzins|\btaeg\b/i
        );
        if (m) {
          const pct = line.match(/(\d{1,2}[.,]\d{1,3})\s*%/);
          if (pct?.[1]) {
            effectiveRatePct = makeField(
              Number.parseFloat(pct[1].replace(',', '.')),
              0.92,
              page.pageNumber,
              line
            );
          }
        }
      }

      if (!residualValue.value) {
        const val = extractAmountAfterLabel(
          line,
          /(?:valeur\s+r[ée]siduelle(?:\s+calcul[ée]e)?|option\s+d['’]achat|restwert|residual\s+value)\s*[:.]?/i,
          nextLine
        );
        if (val !== null) {
          residualValue = makeField(val, 0.93, page.pageNumber, line);
        }
      }

      if (!annualKmAllowance.value) {
        const km = line.match(
          /(?:kilom[ée]trage\s+annuel|plafond\s+km|km\s*(?:\/|par)\s*an|laufleistung\s+pro\s+jahr|annual\s+mileage)\s*[:.]?\s*([\d'’.\s]+)\s*(?:km)?/i
        );
        if (km?.[1]) {
          const parsedKm = parseAmount(km[1]);
          if (parsedKm !== null && parsedKm >= 1_000) {
            annualKmAllowance = makeField(
              Math.round(parsedKm),
              0.93,
              page.pageNumber,
              line
            );
          }
        }
      }

      if (!excessKmFee.value) {
        const fee = line.match(
          /(?:km\s+exc[ée]dentaire|kilom[èe]tre\s+suppl[ée]mentaire|mehrkilometer|excess\s+km)[^0-9]{0,25}(?:CHF|EUR|Fr\.?|€)?\s*(\d+[.,]\d{1,3})/i
        );
        if (fee?.[1]) {
          excessKmFee = makeField(
            Number.parseFloat(fee[1].replace(',', '.')),
            0.9,
            page.pageNumber,
            line
          );
        }
      }

      if (!earlyTerminationNoticeDays.value) {
        const days = parseNoticeDays(line);
        if (days !== null) {
          earlyTerminationNoticeDays = makeField(
            days,
            0.86,
            page.pageNumber,
            line
          );
        }
      }

      if (!damageNotificationThreshold.value) {
        const val = extractAmountAfterLabel(
          line,
          /(?:seuil\s+de\s+d[ée]claration(?:\s+sinistre)?|d[ée]g[âa]ts?\s+sup[ée]rieurs?\s+[àa]|schadenmeldung\s+ab)\s*[:.]?/i,
          nextLine
        );
        if (val !== null) {
          damageNotificationThreshold = makeField(
            val,
            0.88,
            page.pageNumber,
            line
          );
        }
      }

      if (/^option(?:s)?\s+incluse(?:s)?\s*[:.]?/i.test(line)) {
        const rawOpts = line
          .replace(/^option(?:s)?\s+incluse(?:s)?\s*[:.]?/i, '')
          .split(/[,;•]/)
          .map((s) => s.trim())
          .filter((s) => s.length >= 2);
        optionsList.push(...rawOpts);
      }
    }
  }

  const includedOptions =
    optionsList.length > 0
      ? makeField(optionsList, 0.82, 1)
      : emptyField<string[]>();

  const amortizationSchedule = parseAmortizationSchedule(ocr);
  const rows = amortizationSchedule.rows;

  // Infer missing contract summary fields deterministically from the amortization table!
  if (rows.length >= 2) {
    const firstRow = rows[0];
    const lastRow = rows[rows.length - 1];

    if (!durationMonths.value && lastRow && lastRow.monthIndex >= 6) {
      durationMonths = makeField(
        lastRow.monthIndex,
        0.86,
        amortizationSchedule.provenance?.pageNumber ?? 1,
        `Déduit du tableau d'amortissement (${lastRow.monthIndex} mois)`
      );
    }

    if (!monthlyPayment.value) {
      const paymentCandidates = rows
        .map((r) => {
          if (r.monthlyPayment && r.monthlyPayment > 0) return r.monthlyPayment;
          if (
            r.principalAmount !== undefined &&
            r.interestAmount !== undefined &&
            r.principalAmount + r.interestAmount > 0
          ) {
            return Math.round((r.principalAmount + r.interestAmount) * 100) / 100;
          }
          return null;
        })
        .filter((v): v is number => v !== null);
      const medianPayment = computeMedian(paymentCandidates);
      if (medianPayment !== null) {
        monthlyPayment = makeField(
          medianPayment,
          0.86,
          amortizationSchedule.provenance?.pageNumber ?? 1,
          `Déduit du tableau d'amortissement (${medianPayment})`
        );
      }
    }

    if (!startDate.value && firstRow?.dueDate) {
      startDate = makeField(
        firstRow.dueDate,
        0.84,
        amortizationSchedule.provenance?.pageNumber ?? 1,
        `1re échéance du tableau (${firstRow.dueDate})`
      );
    }

    if (!endDate.value && lastRow?.dueDate) {
      endDate = makeField(
        lastRow.dueDate,
        0.84,
        amortizationSchedule.provenance?.pageNumber ?? 1,
        `Dernière échéance du tableau (${lastRow.dueDate})`
      );
    }

    if (
      !residualValue.value &&
      lastRow?.remainingBalance !== undefined &&
      firstRow?.remainingBalance !== undefined &&
      lastRow.remainingBalance > 0 &&
      lastRow.remainingBalance < firstRow.remainingBalance
    ) {
      residualValue = makeField(
        lastRow.remainingBalance,
        0.8,
        amortizationSchedule.provenance?.pageNumber ?? 1,
        `Solde final du tableau (${lastRow.remainingBalance})`
      );
    }
  }

  // Enrich from country-preloaded lenders directory (text/filename match or extracted lender name)
  const resolvedLenderPreset =
    matchedLenderPreset ??
    (lenderName.value
      ? findLenderPresetByName(lenderName.value, options?.countryCode)
      : null);

  if (resolvedLenderPreset) {
    if (!lenderName.value || lenderName.confidence < 0.85) {
      lenderName = makeField(
        resolvedLenderPreset.name,
        0.95,
        1,
        `Annuaire organismes (${resolvedLenderPreset.countryCode})`
      );
    }
    if (!lenderPhone.value) {
      lenderPhone = makeField(
        resolvedLenderPreset.phone,
        0.92,
        1,
        `Service client officiel (${resolvedLenderPreset.name})`
      );
    }
  }

  return {
    financingType,
    lenderName,
    contractNumber,
    lenderPhone,
    lenderEmail,
    dealerName,
    currency,
    signatureDate,
    startDate,
    endDate,
    durationMonths,
    netVehiclePrice,
    downPayment,
    securityDeposit,
    monthlyPayment,
    nominalRatePct,
    effectiveRatePct,
    residualValue,
    annualKmAllowance,
    excessKmFee,
    earlyTerminationNoticeDays,
    damageNotificationThreshold,
    includedOptions,
    amortizationSchedule,
  };
}
