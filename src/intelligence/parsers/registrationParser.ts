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

/**
 * Deterministic parser for Swiss Permis de circulation (Fahrzeugausweis)
 * and European Carte grise (harmonized EU codes A, B, D.1, D.3, E, P.1, P.2, P.3).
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
    const lines = page.rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    for (let idx = 0; idx < lines.length; idx += 1) {
      const trimmed = lines[idx] ?? '';
      const nextLine = lines[idx + 1];
      if (!trimmed) continue;

      if (!plateNumber.value) {
        const p = extractPlateNumber(trimmed);
        if (p) {
          plateNumber = makeField(p, 0.92, page.pageNumber, trimmed);
        }
      }

      if (!vin.value) {
        const v =
          extractVin(trimmed) ??
          (/(?:ch[âa]ssis|vin|fahrgestell|champ\s*23|\bE\b)/i.test(trimmed) &&
          nextLine
            ? extractVin(`${trimmed} ${nextLine}`)
            : null);
        if (v) {
          vin = makeField(v, 0.96, page.pageNumber, trimmed);
        }
      }

      // Swiss field 21 (Marque et type) MUST be checked before standalone EU D.1 (Marque)
      if (!make.value) {
        const ch21Full = trimmed.match(
          /(?:^|\b)(?:21\s+)?marque\s+et\s+type\s*[:.]?\s*(.{3,80})/i
        );
        if (ch21Full?.[1]) {
          const knownSplit = splitKnownVehicleMakeAndModel(ch21Full[1]);
          if (knownSplit) {
            make = makeField(knownSplit.make, 0.94, page.pageNumber, trimmed);
            if (!model.value && knownSplit.model) {
              model = makeField(knownSplit.model, 0.9, page.pageNumber, trimmed);
            }
          } else {
            const fallbackSplit = ch21Full[1]
              .trim()
              .match(/^([A-Za-z0-9À-ÿ-]+)\s+(.{2,60})$/);
            if (fallbackSplit?.[1] && fallbackSplit[2]) {
              make = makeField(
                fallbackSplit[1].trim(),
                0.88,
                page.pageNumber,
                trimmed
              );
              if (!model.value) {
                model = makeField(
                  fallbackSplit[2].trim(),
                  0.85,
                  page.pageNumber,
                  trimmed
                );
              }
            }
          }
        } else {
          const d1 = trimmed.match(
            /(?:^|\b)(?:D\.1(?:\s+(?:marque|marke))?|marque|marke)\s*[:.]?\s*([A-Za-z0-9À-ÿ -]{2,40})/i
          );
          if (d1?.[1]) {
            const val = d1[1].split(/\s{2,}|\bD\.3\b|\bmod[èe]le\b/i)[0]?.trim();
            if (val) {
              const knownSplit = splitKnownVehicleMakeAndModel(val);
              make = makeField(
                knownSplit ? knownSplit.make : val,
                knownSplit ? 0.92 : 0.88,
                page.pageNumber,
                trimmed
              );
              if (!model.value && knownSplit?.model) {
                model = makeField(knownSplit.model, 0.86, page.pageNumber, trimmed);
              }
            }
          }
        }
      }

      if (!model.value) {
        const d3 = trimmed.match(
          /(?:^|\b)(?:D\.3(?:\s+(?:mod[èe]le|type|modell|d[ée]nomination(?:\s+commerciale)?))?|mod[èe]le|type|modell)\s*[:.]?\s*([A-Za-z0-9À-ÿ /.-]{2,60})/i
        );
        if (d3?.[1]) {
          model = makeField(d3[1].trim(), 0.86, page.pageNumber, trimmed);
        }
      }

      // First registration date (EU code B or CH field 36)
      if (!firstRegistrationDate.value) {
        if (
          /(?:1[èe]re\s+mise\s+en\s+circulation|erste\s+inverkehrsetzung|champ\s*36|\b36\b|\bB\b.*mise)/i.test(
            trimmed
          )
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
        const mat = trimmed.match(
          /(?:matricule|stammnummer|champ\s*18|\b18\b)\s*[:.]?\s*(\d{3}[.\s]\d{3}[.\s]\d{3})/i
        );
        if (mat?.[1]) {
          registrationSerial = makeField(
            mat[1].trim(),
            0.92,
            page.pageNumber,
            trimmed
          );
        }
      }

      // Color (field 26)
      if (!color.value) {
        const col = trimmed.match(
          /(?:couleur|farbe|champ\s*26|\b26\b)\s*[:.]?\s*([A-Za-zÀ-ÿ -]{3,40})/i
        );
        if (col?.[1]) {
          color = makeField(col[1].trim(), 0.84, page.pageNumber, trimmed);
        }
      }

      // Fuel type (EU P.3 codes or labeled line)
      if (!fuelType.value) {
        const p3 = detectEuP3FuelCode(trimmed);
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

      // Power kW (EU P.2 / CH field 76)
      if (!powerKw.value) {
        const kw = trimmed.match(
          /(?:puissance|leistung|P\.2|\b76\b)[^0-9]{0,20}(\d{2,4}(?:[.,]\d)?)\s*kW/i
        );
        if (kw?.[1]) {
          powerKw = makeField(
            Number.parseFloat(kw[1].replace(',', '.')),
            0.9,
            page.pageNumber,
            trimmed
          );
        }
      }

      // Displacement cc (EU P.1 / CH field 37)
      if (!displacementCc.value) {
        const cc = trimmed.match(
          /(?:cylindr[ée]e|hubraum|P\.1|\b37\b)[^0-9]{0,20}(\d{3,4})\s*(?:cm3|cm³|cc)?/i
        );
        if (cc?.[1]) {
          displacementCc = makeField(
            Number.parseInt(cc[1], 10),
            0.88,
            page.pageNumber,
            trimmed
          );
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
