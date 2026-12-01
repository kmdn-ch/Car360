import type {
  MaintenanceCategory,
  MaintenanceInvoiceExtraction,
  WarrantyCategory,
  WarrantyExtraction,
} from '../../domain/schemas';
import {
  detectCurrency,
  emptyField,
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

export function parseWarrantyCertificate(
  ocr: DocumentOcrResult
): WarrantyExtraction {
  const fullText = ocr.pages.map((p) => p.rawText).join('\n');

  let title = emptyField<string>();
  let provider = emptyField<string>();
  let startDate = emptyField<string>();
  let endDate = emptyField<string>();
  let maxKm = emptyField<number>();
  let coverageSummary = emptyField<string>();

  const lower = fullText.toLowerCase();
  let inferredCategory: WarrantyCategory = 'other';
  if (/batterie|haute\s+tension|hv\s+battery/.test(lower)) {
    inferredCategory = 'battery';
  } else if (/extension\s+de\s+garantie|prolongation/.test(lower)) {
    inferredCategory = 'extended';
  } else if (/garantie\s+constructeur|usine|manufacturer/.test(lower)) {
    inferredCategory = 'manufacturer';
  } else if (/pi[èe]ces|pneus/.test(lower)) {
    inferredCategory = 'parts';
  }

  for (const page of ocr.pages) {
    const lines = page.rawText.split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;

      if (!title.value && /garantie|warranty/i.test(line)) {
        title = makeField(line.slice(0, 120), 0.82, page.pageNumber, line);
      }

      if (!provider.value && /(?:prestataire|organisme|constructeur|fournisseur|provider)\s*[:.]?\s*(.{3,80})/i.test(line)) {
        const m = line.match(/(?:prestataire|organisme|constructeur|fournisseur|provider)\s*[:.]?\s*(.{3,80})/i);
        if (m?.[1]) provider = makeField(m[1].trim(), 0.86, page.pageNumber, line);
      }

      if (!startDate.value && /d[ée]but|du|start/i.test(line)) {
        const d = parseFlexibleDate(line);
        if (d) startDate = makeField(d, 0.88, page.pageNumber, line);
      }

      if (!endDate.value && /fin|jusqu['’]au|[ée]ch[ée]ance|end/i.test(line)) {
        const d = parseFlexibleDate(line);
        if (d) endDate = makeField(d, 0.88, page.pageNumber, line);
      }

      if (!maxKm.value) {
        const km = line.match(/(?:max\.?|plafond|limite|jusqu['’][àa])\s*[:.]?\s*(\d[\d'’.\s]*)\s*km/i);
        if (km?.[1]) {
          const val = parseAmount(km[1]);
          if (val !== null) {
            maxKm = makeField(Math.round(val), 0.9, page.pageNumber, line);
          }
        }
      }

      if (!coverageSummary.value && /couverture|objet|coverage/i.test(line)) {
        coverageSummary = makeField(line.slice(0, 200), 0.78, page.pageNumber, line);
      }
    }
  }

  return {
    title,
    provider,
    category: makeField(inferredCategory, 0.84, 1),
    startDate,
    endDate,
    maxKm,
    coverageSummary,
  };
}
