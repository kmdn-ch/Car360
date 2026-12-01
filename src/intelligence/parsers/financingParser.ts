import type { FinancingContractExtraction } from '../../domain/schemas';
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

type ScheduleRow =
  FinancingContractExtraction['amortizationSchedule']['rows'][number];

function extractNumericTokens(line: string): number[] {
  const matches = line.match(/\b\d{1,3}(?:['’]\d{3})+(?:[.,]\d{1,2})?|\b\d+(?:[.,]\d{1,2})?\b/g) ?? [];
  const nums: number[] = [];
  for (const token of matches) {
    const val = parseAmount(token);
    if (val !== null) nums.push(val);
  }
  return nums;
}

/**
 * Extracts multi-row amortization / early-buyout schedule tables deterministically
 * from both PDF table blocks and whitespace-aligned text rows.
 */
function parseAmortizationSchedule(
  ocr: DocumentOcrResult
): FinancingContractExtraction['amortizationSchedule'] {
  const rowsByMonth = new Map<number, ScheduleRow>();
  let firstPage = 1;
  let quote: string | undefined;

  for (const page of ocr.pages) {
    const lines = page.rawText.split(/\r?\n/);
    let inScheduleBlock = false;
    let hasBuyoutColumn = false;
    let hasPrincipalInterestColumns = false;

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;

      if (
        /tableau\s+d['’]amortissement|valeur\s+de\s+rachat|r[ée]siliation\s+anticip[ée]e|amortisationstabelle|capital\s+restant/i.test(
          line
        )
      ) {
        inScheduleBlock = true;
        firstPage = page.pageNumber;
        if (!quote) quote = line.slice(0, 180);
      }

      if (inScheduleBlock) {
        if (/rachat|r[ée]siliation|buyout|abl[öo]se/i.test(line)) {
          hasBuyoutColumn = true;
        }
        if (/int[ée]r[êe]t|zins/i.test(line) && /capital|amortissement|tilgung/i.test(line)) {
          hasPrincipalInterestColumns = true;
        }
      }

      // Match tabular row starting with a month index (1..240)
      const rowMatch = line.match(/^(?:mois\s*)?(\d{1,3})\s*(?:[|;,\t]|\s{1,})(.+)$/i);
      if (!rowMatch?.[1] || !rowMatch[2]) continue;
      if (!inScheduleBlock && !/[|;\t]/.test(line)) continue;

      const monthIndex = Number.parseInt(rowMatch[1], 10);
      if (monthIndex < 1 || monthIndex > 240) continue;

      const rest = rowMatch[2];
      const dueDate = parseFlexibleDate(rest) ?? undefined;
      const restWithoutDate = dueDate
        ? rest.replace(/\d{4}-\d{2}-\d{2}|\d{1,2}[./-]\d{1,2}[./-]\d{4}/, ' ')
        : rest;

      const nums = extractNumericTokens(restWithoutDate);
      if (nums.length === 0) continue;

      const row: ScheduleRow = { monthIndex, dueDate };

      if (hasPrincipalInterestColumns && nums.length >= 4) {
        // Standard loan table: Monthly | Principal | Interest | Remaining Balance [| Buyout]
        row.monthlyPayment = nums[0];
        row.principalAmount = nums[1];
        row.interestAmount = nums[2];
        row.remainingBalance = nums[3];
        if (nums[4] !== undefined) {
          row.earlyBuyoutValue = nums[4];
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
      } else if (nums.length >= 2) {
        row.remainingBalance = nums[0];
        row.earlyBuyoutValue = nums[1];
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

function extractAmountAfterLabel(line: string, labelRe: RegExp): number | null {
  const match = line.match(labelRe);
  if (!match || match.index === undefined) return null;
  const after = line.slice(match.index + match[0].length);
  const m = after.match(
    /(?:CHF|EUR|Fr\.?|€)?\s*(\d[\d'’.,\s]*(?:–|-)?)/i
  );
  if (!m?.[1]) return null;
  return parseAmount(m[1]);
}

/**
 * Deterministic extractor for Leasing and Auto Credit contracts,
 * including amortization & early-buyout schedules.
 */
export function parseFinancingContract(
  ocr: DocumentOcrResult
): FinancingContractExtraction {
  const fullText = ocr.pages.map((p) => p.rawText).join('\n');

  const isLeasing = /leasing|valeur\s+r[ée]siduelle|restwert|bailleur/i.test(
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
    const lines = page.rawText.split(/\r?\n/);

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;

      if (!lenderName.value) {
        const m = line.match(
          /(?:bailleur|soci[ée]t[ée]\s+de\s+leasing|donneur\s+de\s+leasing|organisme\s+de\s+cr[ée]dit|leasinggeber|lender)\s*[:.]?\s*(.{3,90})/i
        );
        if (m?.[1]) {
          lenderName = makeField(m[1].trim(), 0.9, page.pageNumber, line);
        }
      }

      if (!contractNumber.value) {
        const m = line.match(
          /(?:n[°o]\s*(?:de\s*)?contrat|contrat\s*n[°o]|vertrags-?nr\.?|contract\s*(?:no|number))\s*[:.]?\s*([A-Z0-9'’\-/ ]{4,32})/i
        );
        if (m?.[1]) {
          contractNumber = makeField(m[1].trim(), 0.93, page.pageNumber, line);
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

      if (!signatureDate.value && /signature|sign[ée]\s+le|unterschrift/i.test(line)) {
        const d = parseFlexibleDate(line);
        if (d) signatureDate = makeField(d, 0.9, page.pageNumber, line);
      }

      if (!startDate.value && /d[ée]but\s+du\s+(?:contrat|leasing)|prise\s+d['’]effet|vertragsbeginn|start\s*date/i.test(line)) {
        const d = parseFlexibleDate(line);
        if (d) startDate = makeField(d, 0.92, page.pageNumber, line);
      }

      if (!endDate.value && /fin\s+du\s+(?:contrat|leasing)|[ée]ch[ée]ance|vertragsende|end\s*date/i.test(line)) {
        const d = parseFlexibleDate(line);
        if (d) endDate = makeField(d, 0.92, page.pageNumber, line);
      }

      if (!durationMonths.value) {
        const dur = line.match(/(?:dur[ée]e|laufzeit|duration)\s*[:.]?\s*(\d{1,3})\s*(?:mois|monate?|months?)/i);
        if (dur?.[1]) {
          durationMonths = makeField(
            Number.parseInt(dur[1], 10),
            0.93,
            page.pageNumber,
            line
          );
        }
      }

      if (!netVehiclePrice.value) {
        const val = extractAmountAfterLabel(
          line,
          /prix\s+(?:net|d['’]achat|catalogue|du\s+v[ée]hicule)|kaufpreis|vehicle\s+price\s*[:.]?/i
        );
        if (val !== null) {
          netVehiclePrice = makeField(val, 0.9, page.pageNumber, line);
        }
      }

      if (!downPayment.value) {
        const val = extractAmountAfterLabel(
          line,
          /(?:1er\s+loyer|premier\s+loyer|acompte|apport\s+initial|sonderzahlung|down\s+payment)\s*[:.]?/i
        );
        if (val !== null) {
          downPayment = makeField(val, 0.9, page.pageNumber, line);
        }
      }

      if (!securityDeposit.value) {
        const val = extractAmountAfterLabel(
          line,
          /(?:caution|d[ée]p[ôo]t\s+de\s+garantie|kaution|security\s+deposit)\s*[:.]?/i
        );
        if (val !== null) {
          securityDeposit = makeField(val, 0.88, page.pageNumber, line);
        }
      }

      if (!monthlyPayment.value) {
        const val = extractAmountAfterLabel(
          line,
          /(?:redevance\s+mensuelle|mensualit[ée]|loyer\s+mensuel|monatsrate|monthly\s+payment)\s*[:.]?/i
        );
        if (val !== null) {
          monthlyPayment = makeField(val, 0.94, page.pageNumber, line);
        }
      }

      if (!nominalRatePct.value) {
        const m = line.match(
          /taux\s+(?:d['’]int[ée]r[êe]t\s+)?nominal|nominalzins[^0-9]{0,12}(\d{1,2}[.,]\d{1,3})\s*%/i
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
        const m = line.match(/taux\s+(?:annuel\s+)?effectif|effektivzins|taeg/i);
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
          /(?:valeur\s+r[ée]siduelle|restwert|residual\s+value)\s*[:.]?/i
        );
        if (val !== null) {
          residualValue = makeField(val, 0.93, page.pageNumber, line);
        }
      }

      if (!annualKmAllowance.value) {
        const km = line.match(
          /(?:kilom[ée]trage\s+annuel|plafond\s+km|laufleistung\s+pro\s+jahr|annual\s+mileage)\s*[:.]?\s*([\d'’.\s]+)\s*km/i
        );
        if (km?.[1]) {
          const parsedKm = parseAmount(km[1]);
          if (parsedKm !== null) {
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
          /(?:seuil\s+de\s+d[ée]claration(?:\s+sinistre)?|d[ée]g[âa]ts?\s+sup[ée]rieurs?\s+[àa]|schadenmeldung\s+ab)\s*[:.]?/i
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
