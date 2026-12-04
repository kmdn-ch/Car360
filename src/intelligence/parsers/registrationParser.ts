import { splitKnownVehicleMakeAndModel } from '../../domain/presets/vehicles';
import type { FuelType, VehicleRegistrationExtraction } from '../../domain/schemas';
import {
  emptyField,
  extractPlateNumber,
  extractVin,
  makeField,
  parseFlexibleDate,
} from '../primitives';
import type { DocumentOcrResult } from '../types';

function detectFuelType(text: string): FuelType | null {
  const lower = text.toLowerCase();
  if (/hybride\s*rechargeable|plug-?in\s*hybrid|\bphev\b/.test(lower)) {
    return 'phev';
  }
  if (
    /hybride|hybrid|essence\/[ée]lectrique|benzin\/elektro|diesel\/[ée]lectrique/.test(
      lower
    )
  ) {
    return 'hybrid';
  }
  if (/[ée]lectrique|elektro|electric|\bbev\b|\bev\b/.test(lower)) {
    return 'ev';
  }
  if (/\bdiesel\b|\bgazole\b|\bgasoil\b/.test(lower)) {
    return 'diesel';
  }
  if (/essence|benzin|petrol|sans\s*plomb/.test(lower)) {
    return 'petrol';
  }
  if (/hydrog[èe]ne|hydrogen|\bh2\b/.test(lower)) {
    return 'hydrogen';
  }
  if (/\bgpl\b|\blpg\b/.test(lower)) {
    return 'lpg';
  }
  return null;
}

/**
 * Maps official French/EU P.3 energy codes on Carte Grise (e.g. "P.3 ES", "P.3 GO", "P.3 EL").
 */
function detectEuP3FuelCode(line: string): FuelType | null {
  const m = line.match(
    /(?:P\.3(?:\s*(?:carburant|[ée]nergie))?|[ée]nergie|carburant)\s*[:.]?\s*\b(ES|GO|EL|EE|EH|GH|GL|EG|GP|FE|H2)\b/i
  );
  if (!m?.[1]) return null;
  switch (m[1].toUpperCase()) {
    case 'ES':
    case 'FE':
      return 'petrol';
    case 'GO':
      return 'diesel';
    case 'EL':
      return 'ev';
    case 'EE':
    case 'GL':
      return 'phev';
    case 'EH':
    case 'GH':
      return 'hybrid';
    case 'EG':
    case 'GP':
      return 'lpg';
    case 'H2':
      return 'hydrogen';
    default:
      return null;
  }
}

function cleanColumnFragment(raw: string): string {
  return raw.split(/\s{2,}|[|;\t]/)[0]?.trim() ?? '';
}

function parseDisplacementValue(raw: string): number | null {
  // Supports Swiss/EU thousands separators: "1'498", "1’984", "1 498", "1.498", "1498"
  const m = raw.match(/\b(\d(?:['’\s.]?\d{3})|\d{3,4})\b/);
  if (!m?.[1]) return null;
  const digits = m[1].replace(/['’\s.]/g, '');
  const val = Number.parseInt(digits, 10);
  if (!Number.isFinite(val) || val < 50 || val > 9500) return null;
  return val;
}

function parsePowerKwValue(raw: string): number | null {
  // Prefer explicit "kW" value first
  const withUnit = raw.match(/(\d{2,4}(?:[.,]\d{1,2})?)\s*kW\b/i);
  if (withUnit?.[1]) {
    const val = Number.parseFloat(withUnit[1].replace(',', '.'));
    if (Number.isFinite(val) && val >= 10 && val <= 1600) return val;
  }
  // Fallback for labeled lines like "76 Puissance (kW): 110.5" or "P.2 96"
  const bare = raw.match(/\b(\d{2,4}(?:[.,]\d{1,2})?)\b/);
  if (bare?.[1]) {
    const val = Number.parseFloat(bare[1].replace(',', '.'));
    if (Number.isFinite(val) && val >= 10 && val <= 1600) return val;
  }
  return null;
}

function extractMakeAndModelFromCombined(
  rawValue: string
): { make: string; model?: string; confidence: number } | null {
  const cleaned = cleanColumnFragment(rawValue).replace(/^[:.\-\s]+/, '').trim();
  if (cleaned.length < 2) return null;

  const knownSplit = splitKnownVehicleMakeAndModel(cleaned);
  if (knownSplit) {
    return {
      make: knownSplit.make,
      model: knownSplit.model || undefined,
      confidence: 0.94,
    };
  }

  const fallbackSplit = cleaned.match(/^([A-Za-z0-9À-ÿ-]+)\s+(.{2,60})$/);
  if (fallbackSplit?.[1] && fallbackSplit[2]) {
    return {
      make: fallbackSplit[1].trim(),
      model: fallbackSplit[2].trim(),
      confidence: 0.88,
    };
  }
  return { make: cleaned, confidence: 0.82 };
}

/**
 * Deterministic parser for Swiss Permis de circulation (Fahrzeugausweis)
 * and European Carte grise (harmonized EU codes A, B, D.1, D.3, E, P.1, P.2, P.3),
 * supporting both native PDF tables and multi-line smartphone photo OCR.
 */
export function parseVehicleRegistration(
  ocr: DocumentOcrResult
): VehicleRegistrationExtraction {
  let make = emptyField<string>();
  let model = emptyField<string>();
  let vin = emptyField<string>();
  let plateNumber = emptyField<string>();
  let firstRegistrationDate = emptyField<string>();
  let registrationSerial = emptyField<string>();
  let color = emptyField<string>();
  let fuelType = emptyField<FuelType>();
  let powerKw = emptyField<number>();
  let displacementCc = emptyField<number>();

  for (const page of ocr.pages) {
    const rawLines = page.rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const tableLines = (page.tables ?? []).flatMap((tbl) =>
      tbl.map((row) => row.join('  '))
    );
    const lines = Array.from(new Set([...rawLines, ...tableLines]));

    for (let idx = 0; idx < lines.length; idx += 1) {
      const trimmed = lines[idx] ?? '';
      const nextLine = lines[idx + 1] ?? '';
      if (!trimmed) continue;

      if (!plateNumber.value) {
        const p =
          extractPlateNumber(trimmed) ??
          (/(?:^|\b)(?:01\b|plaque|immatriculation|kontrollschild|targa|\bA\b)/i.test(
            trimmed
          ) && nextLine
            ? extractPlateNumber(`${trimmed} ${nextLine}`)
            : null);
        if (p) {
          plateNumber = makeField(p, 0.92, page.pageNumber, trimmed);
        }
      }

      if (!vin.value) {
        const v =
          extractVin(trimmed) ??
          (/(?:ch[âa]ssis|vin|fahrgestell|champ\s*23|\b23\b|\bE\b)/i.test(
            trimmed
          ) && nextLine
            ? extractVin(`${trimmed} ${nextLine}`)
            : null);
        if (v) {
          vin = makeField(v, 0.96, page.pageNumber, trimmed);
        }
      }

      // Swiss field 21 (Marque et type / Marke und Typ / Marca e tipo) MUST be checked before standalone EU D.1
      if (!make.value) {
        const ch21Inline = trimmed.match(
          /(?:^|\b)(?:21\s+)?(?:marque\s+et\s+type|marke\s+und\s+typ|marca\s+e\s+tipo)\s*[:.]?\s*(.{2,80})/i
        );
        const ch21HeaderOnly =
          /^(?:21\s+)?(?:marque\s+et\s+type|marke\s+und\s+typ|marca\s+e\s+tipo)\s*[:.]?$/i.test(
            trimmed
          );

        if (ch21Inline?.[1]) {
          const parsed = extractMakeAndModelFromCombined(ch21Inline[1]);
          if (parsed) {
            make = makeField(parsed.make, parsed.confidence, page.pageNumber, trimmed);
            if (!model.value && parsed.model) {
              model = makeField(parsed.model, parsed.confidence - 0.04, page.pageNumber, trimmed);
            }
          }
        } else if (ch21HeaderOnly && nextLine) {
          const parsed = extractMakeAndModelFromCombined(nextLine);
          if (parsed) {
            make = makeField(
              parsed.make,
              parsed.confidence - 0.03,
              page.pageNumber,
              `${trimmed} ${nextLine}`
            );
            if (!model.value && parsed.model) {
              model = makeField(
                parsed.model,
                parsed.confidence - 0.06,
                page.pageNumber,
                `${trimmed} ${nextLine}`
              );
            }
          }
        } else {
          const d1Inline = trimmed.match(
            /(?:^|\b)(?:D\.1(?:\s+(?:marque|marke|marca))?|marque|marke|marca)\s*[:.]?\s*([A-Za-z0-9À-ÿ -]{2,40})/i
          );
          const d1HeaderOnly =
            /^(?:D\.1(?:\s+(?:marque|marke|marca))?|marque|marke)\s*[:.]?$/i.test(
              trimmed
            );
          const rawVal = d1Inline?.[1] ?? (d1HeaderOnly ? nextLine : '');
          if (rawVal) {
            const val = rawVal
              .split(/\s{2,}|\bD\.2\b|\bD\.3\b|\bmod[èe]le\b/i)[0]
              ?.trim();
            if (val && !/^(?:et\s+type|und\s+typ|e\s+tipo)$/i.test(val)) {
              const knownSplit = splitKnownVehicleMakeAndModel(val);
              make = makeField(
                knownSplit ? knownSplit.make : val,
                knownSplit ? 0.92 : 0.88,
                page.pageNumber,
                trimmed
              );
              if (!model.value && knownSplit?.model) {
                model = makeField(
                  knownSplit.model,
                  0.86,
                  page.pageNumber,
                  trimmed
                );
              }
            }
          }
        }
      }

      // Model (EU D.3 or explicit Modèle — never hijack Swiss field 24 "Réception par type")
      if (
        !model.value &&
        !/r[ée]ception\s+par\s+type|typengenehmigung|type\s+d['’]assurance|type\s+de\s+carburant/i.test(
          trimmed
        )
      ) {
        const d3Inline = trimmed.match(
          /(?:^|\b)(?:D\.3(?:\s+(?:mod[èe]le|type|modell|d[ée]nomination(?:\s+commerciale)?))?|mod[èe]le|modell|d[ée]nomination\s+commerciale)\s*[:.]?\s*([A-Za-z0-9À-ÿ /.-]{2,60})/i
        );
        const d3HeaderOnly =
          /^(?:D\.3(?:\s+(?:mod[èe]le|modell|d[ée]nomination(?:\s+commerciale)?))?|mod[èe]le|modell)\s*[:.]?$/i.test(
            trimmed
          );
        const rawModel = d3Inline?.[1] ?? (d3HeaderOnly ? nextLine : '');
        const cleanModel = cleanColumnFragment(rawModel);
        if (cleanModel.length >= 2) {
          model = makeField(cleanModel, 0.86, page.pageNumber, trimmed);
        }
      }

      // First registration date (EU code B or CH field 36)
      if (!firstRegistrationDate.value) {
        if (
          /(?:1[èe]re\s+mise\s+en\s+circulation|1\.?\s*inverkehrsetzung|erste\s+inverkehrsetzung|prima\s+messa\s+in\s+circolazione|champ\s*36|\b36\b|^\s*B[.:]?\s)/i.test(
            trimmed
          ) ||
          /^B[.:]?$/i.test(trimmed)
        ) {
          const d =
            parseFlexibleDate(trimmed) ??
            (nextLine ? parseFlexibleDate(nextLine) : null);
          if (d) {
            firstRegistrationDate = makeField(d, 0.93, page.pageNumber, trimmed);
          }
        }
      }

      // Swiss registration serial (N° matricule / Stammnummer, field 18)
      if (!registrationSerial.value) {
        const matInline = trimmed.match(
          /(?:matricule|stammnummer|champ\s*18|\b18\b)[^0-9]{0,20}(\d{3}[.\s-]\d{3}[.\s-]\d{3})/i
        );
        if (matInline?.[1]) {
          registrationSerial = makeField(
            matInline[1].trim(),
            0.92,
            page.pageNumber,
            trimmed
          );
        } else if (
          /(?:matricule|stammnummer|champ\s*18|^18\b)/i.test(trimmed) &&
          nextLine
        ) {
          const nextMat = nextLine.match(/\b(\d{3}[.\s-]\d{3}[.\s-]\d{3})\b/);
          if (nextMat?.[1]) {
            registrationSerial = makeField(
              nextMat[1].trim(),
              0.89,
              page.pageNumber,
              `${trimmed} ${nextLine}`
            );
          }
        }
      }

      // Color (CH field 26)
      if (!color.value) {
        const colInline = trimmed.match(
          /(?:^|\b)(?:26\s+)?(?:couleur|farbe|colore|champ\s*26)\s*[:.]?\s*([A-Za-zÀ-ÿ -]{3,40})/i
        );
        const colHeaderOnly =
          /^(?:26\s+)?(?:couleur|farbe|colore|champ\s*26)\s*[:.]?$/i.test(
            trimmed
          );
        const rawColor = colInline?.[1] ?? (colHeaderOnly ? nextLine : '');
        const cleanColor = cleanColumnFragment(rawColor);
        if (
          cleanColor.length >= 3 &&
          /^[A-Za-zÀ-ÿ -]{3,40}$/.test(cleanColor) &&
          !/^(?:code|champ|v[ée]hicule|carrosserie)$/i.test(cleanColor)
        ) {
          color = makeField(cleanColor, 0.85, page.pageNumber, trimmed);
        }
      }

      // Fuel type (EU P.3 codes or labeled line)
      if (!fuelType.value) {
        const p3 =
          detectEuP3FuelCode(trimmed) ??
          (/^P\.3\b/i.test(trimmed) && nextLine
            ? detectEuP3FuelCode(`P.3 ${nextLine}`)
            : null);
        if (p3) {
          fuelType = makeField(p3, 0.92, page.pageNumber, trimmed);
        } else if (
          /(?:carburant|[ée]nergie|treibstoff|antrieb|P\.3|motorisation|propulsion)/i.test(
            trimmed
          )
        ) {
          const detected =
            detectFuelType(trimmed) ??
            (nextLine ? detectFuelType(nextLine) : null);
          if (detected) {
            fuelType = makeField(detected, 0.88, page.pageNumber, trimmed);
          }
        }
      }

      // Power kW (EU P.2 / CH field 76 — supports both "110 kW" and labeled "76 Puissance (kW): 110.5")
      if (!powerKw.value) {
        const isPowerLabel = /(?:puissance|leistung|potenza|\bP\.2\b|champ\s*76|\b76\b)/i.test(
          trimmed
        );
        if (isPowerLabel) {
          const afterLabel = trimmed.replace(
            /^.*?(?:puissance|leistung|potenza|\bP\.2\b|champ\s*76|\b76\b)\s*(?:\(?\s*kW\s*\)?)?\s*[:.]?\s*/i,
            ''
          );
          const val =
            parsePowerKwValue(afterLabel) ??
            (nextLine ? parsePowerKwValue(nextLine) : null);
          if (val !== null) {
            powerKw = makeField(val, 0.9, page.pageNumber, trimmed);
          }
        } else if (/\b\d{2,4}(?:[.,]\d{1,2})?\s*kW\b/i.test(trimmed)) {
          const val = parsePowerKwValue(trimmed);
          if (val !== null) {
            powerKw = makeField(val, 0.86, page.pageNumber, trimmed);
          }
        }
      }

      // Displacement cc (EU P.1 / CH field 37 — supports "1'498", "1 984", "1498 cm³", same-line or next-line)
      if (!displacementCc.value) {
        const isDispLabel = /(?:cylindr[ée]e|hubraum|cilindrata|\bP\.1\b|champ\s*37|\b37\b)/i.test(
          trimmed
        );
        if (isDispLabel) {
          const afterLabel = trimmed.replace(
            /^.*?(?:cylindr[ée]e|hubraum|cilindrata|\bP\.1\b|champ\s*37|\b37\b)\s*(?:\(?\s*(?:cm3|cm³|cc)\s*\)?)?\s*[:.]?\s*/i,
            ''
          );
          const val =
            parseDisplacementValue(afterLabel) ??
            (nextLine ? parseDisplacementValue(nextLine) : null);
          if (val !== null) {
            displacementCc = makeField(val, 0.89, page.pageNumber, trimmed);
          }
        } else if (/\b\d(?:['’\s.]?\d{3})\s*(?:cm3|cm³|ccm)\b/i.test(trimmed)) {
          const val = parseDisplacementValue(trimmed);
          if (val !== null) {
            displacementCc = makeField(val, 0.85, page.pageNumber, trimmed);
          }
        }
      }
    }
  }

  // Document-level fallback for fuelType (e.g. Swiss permis where "Essence" / "Électrique" stands alone)
  if (!fuelType.value) {
    const fullText = ocr.pages.map((p) => p.rawText).join('\n');
    const fallbackFuel = detectFuelType(fullText);
    if (fallbackFuel) {
      fuelType = makeField(fallbackFuel, 0.78, 1);
    }
  }

  return {
    make,
    model,
    vin,
    plateNumber,
    firstRegistrationDate,
    registrationSerial,
    color,
    fuelType,
    powerKw,
    displacementCc,
  };
}
