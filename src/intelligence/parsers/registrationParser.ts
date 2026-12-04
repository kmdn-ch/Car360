import {
  getVehicleMakePresets,
  splitKnownVehicleMakeAndModel,
} from '../../domain/presets/vehicles';
import type { FuelType, VehicleRegistrationExtraction } from '../../domain/schemas';
import { findValueInPdfTables } from '../documentTemplates';
import {
  emptyField,
  extractPlateNumber,
  extractVin,
  isLikelyLicensePlate,
  makeField,
  normalizePlateToken,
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

function parseGrossWeightKg(raw: string): number | null {
  // Supports Swiss/EU weights: "2'150 kg", "2 150", "1.980 kg", "2150"
  const withUnit = raw.match(/\b(\d{1,2}['’\s.]?\d{3}|\d{3,5})\s*kg\b/i);
  const candidate = withUnit?.[1] ?? raw.match(/\b(\d{1,2}['’\s.]?\d{3}|\d{3,5})\b/)?.[1];
  if (!candidate) return null;
  const digits = candidate.replace(/['’\s.]/g, '');
  const val = Number.parseInt(digits, 10);
  if (!Number.isFinite(val) || val < 400 || val > 44000) return null;
  return val;
}

function parseSeatsCount(raw: string): number | null {
  // Supports "5", "5 places", "5 (avant: 2)", "Total 7"
  const clean = cleanColumnFragment(raw);
  const m = clean.match(/\b(\d{1,2})\b/);
  if (!m?.[1]) return null;
  const val = Number.parseInt(m[1], 10);
  if (!Number.isFinite(val) || val < 1 || val > 60) return null;
  return val;
}

function parsePowerKwValue(raw: string): number | null {
  const withUnit = raw.match(/(\d{2,4}(?:[.,]\d{1,2})?)\s*kW\b/i);
  if (withUnit?.[1]) {
    const val = Number.parseFloat(withUnit[1].replace(',', '.'));
    if (Number.isFinite(val) && val >= 10 && val <= 1600) return val;
  }
  const bare = raw.match(/\b(\d{2,4}(?:[.,]\d{1,2})?)\b/);
  if (bare?.[1]) {
    const val = Number.parseFloat(bare[1].replace(',', '.'));
    if (Number.isFinite(val) && val >= 10 && val <= 1600) return val;
  }
  return null;
}

function extractMostRecentDate(raw: string): string | null {
  const dateMatches =
    raw.match(
      /\b(?:\d{4}\s*-\s*\d{2}\s*-\s*\d{2}|\d{1,2}\s*[./-]\s*\d{1,2}\s*[./-]\s*\d{2,4})\b/g
    ) ?? [];
  const parsed: string[] = [];
  for (const token of dateMatches) {
    const iso = parseFlexibleDate(token, true);
    if (iso) parsed.push(iso);
  }
  if (parsed.length === 0) return parseFlexibleDate(raw, true);
  parsed.sort();
  return parsed[parsed.length - 1] ?? null;
}

const STANDALONE_VEHICLE_GENRE_RE =
  /\b(voiture\s+de\s+tourisme|voiture\s+de\s+livraison|voiture\s+automobile(?:\s+l[ée]g[èe]re|\s+lourde)?|personenwagen|lieferwagen|autovettura|motocycle|quadricycle|fourgon(?:nette)?|camionnette|camping[- ]car)\b/i;

const STANDALONE_COLOR_LINE_RE =
  /^(?:26\s+)?(noir|blanc(?:he)?|gris(?:e)?|argent(?:[ée]e?)?|bleu(?:e)?|rouge|vert(?:e)?|jaune|orange|brun(?:e)?|beige|violet(?:te)?|bordeaux|anthracite|dor[ée]e?|ivoire|champagne|schwarz|weiss|weiß|grau|silber|blau|rot|gr[üu]n|gelb|braun|violett|nero|bianco|grigio|argento|blu|rosso|verde)(?:\s+(?:m[ée]tallis[ée]e?|m[ée]t\.?|fonc[ée]e?|clair(?:e)?|mat(?:e)?|nacr[ée]e?|dunkel|hell|metallic))?$/i;

function detectKnownMakeOnUnlabeledLine(
  line: string
): { make: string; model?: string } | null {
  // Skip lines that clearly describe addresses, insurers, cantons, or legal prose
  if (
    /(?:assurance|versicherung|canton|service\s+des\s+automobiles|office\s+de\s+la\s+circulation|rue|avenue|route|strasse|chemin|ch-|www\.|http|@)/i.test(
      line
    )
  ) {
    return null;
  }
  const cleaned = cleanColumnFragment(line)
    .replace(/^(?:21|D\.1)\s*[:.-]?\s*/i, '')
    .trim();
  if (cleaned.length < 2 || cleaned.length > 70) return null;

  // 1. Direct prefix match ("VOLKSWAGEN GOLF 1.5 TSI", "Mercedes-Benz Classe C")
  const direct = splitKnownVehicleMakeAndModel(cleaned);
  if (direct) {
    return {
      make: direct.make,
      model: direct.model || undefined,
    };
  }

  // 2. Make embedded after a short OCR prefix token (e.g. "2l VOLKSWAGEN GOLF")
  const normalizedLine = cleaned
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  for (const preset of getVehicleMakePresets()) {
    const normMake = preset.make
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const escaped = normMake.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`, 'i');
    const m = normalizedLine.match(re);
    if (m && m.index !== undefined && m.index <= 12) {
      const rest = cleaned
        .slice(m.index + normMake.length)
        .replace(/^[\s:/,-]+/, '')
        .trim();
      return {
        make: preset.make,
        model: rest.length >= 2 ? rest : undefined,
      };
    }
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

function isValidRegistrationSerial(
  candidate: string,
  knownPlate?: string | null
): boolean {
  const trimmed = candidate.trim();
  if (!trimmed) return false;
  if (isLikelyLicensePlate(trimmed, knownPlate ?? undefined)) return false;
  if (
    knownPlate &&
    normalizePlateToken(trimmed) === normalizePlateToken(knownPlate)
  ) {
    return false;
  }
  const digits = trimmed.replace(/\D/g, '');
  return digits.length >= 6 && digits.length <= 14;
}

export interface CodedRegistrationSegment {
  code: string;
  value: string;
  pageNumber: number;
  rawLine: string;
}

const EU_DOTTED_CODE_PATTERN =
  'C\\.4a|C\\.4\\.1|C\\.1|C\\.3|D\\.2\\.1|D\\.1|D\\.2|D\\.3|F\\.1|F\\.2|F\\.3|G\\.1|J\\.1|J\\.2|J\\.3|O\\.1|P\\.1|P\\.2|P\\.3|P\\.6|S\\.1|S\\.2|U\\.1|U\\.2|V\\.7|V\\.9|X\\.1';
const CH_NUMERIC_CODE_PATTERN =
  '01|02|03|04|05|06|14|15|17|18|19|21|23|24|25|26|27|30|31|32|33|35|36|37|39|55|72|76|78';
const EU_SINGLE_LETTER_PATTERN = 'A|B|E|G|I|J|K|Q|R';

const SEGMENT_START_CODE_RE = new RegExp(
  `^(?:(?:champ|point|pos\\.?)\\s*)?(${EU_DOTTED_CODE_PATTERN}|${CH_NUMERIC_CODE_PATTERN}|${EU_SINGLE_LETTER_PATTERN})(?:\\s*[:.)-]|\\s+|$)(.*)$`
);

const KNOWN_FIELD_LABEL_PREFIX_RE =
  /^(?:plaques?(?:\s+d['’]immatriculation|\s+de\s+contr[ôo]le)?|kontrollschild|targa|n[°o]\s*(?:de\s*)?matricule|num[ée]ro\s+de\s+matricule|matricule|stammnummer|genre\s+de\s+v[ée]hicule|art\s+des\s+fahrzeugs|carrosserie|karosserie|marque\s+et\s+type|marke\s+und\s+typ|marque|marke|d[ée]nomination\s+commerciale|mod[èe]le|n[°o]\s*de\s*ch[âa]ssis|ch[âa]ssis|fahrgestell(?:nummer|-?nr\.?)?|couleur|farbe|colore|places(?:\s+assises)?|nombre\s+de\s+places|pl[äa]tze|poids\s+total|gesamtgewicht|1[èe]re\s+mise\s+en\s+circulation|1\.?\s*inverkehrsetzung|cylindr[ée]e|hubraum|expertises?|pr[üu]fungen?|puissance|leistung|carburant|[ée]nergie)\s*(?:\([^)]{1,12}\))?\s*[:.-]?\s*/i;

const EXCLUDED_NON_EXTRACTED_CODES = new Set([
  '01',
  '02',
  '03',
  '04',
  '05',
  '06',
  '14',
  '17',
  '24',
  '30',
  '31',
  '32',
  '35',
  '55',
  '72',
  '78',
  'C.1',
  'C.3',
  'C.4a',
  'C.4.1',
  'D.2',
  'D.2.1',
  'F.3',
  'G',
  'G.1',
  'I',
  'K',
  'O.1',
  'P.6',
  'Q',
  'S.2',
  'U.1',
  'U.2',
  'V.7',
  'V.9',
]);

/**
 * Splits horizontal multi-code registration lines (e.g. "P.1 1499  P.2 96  P.3 GO"
 * or "30 1520  32 630  33 2150" or "25 Limousine  26 Gris  27 5") into isolated
 * official nomenclature code -> value segments (CH OFROU + EU Directive 1999/37/CE).
 */
export function extractNomenclatureCodedSegments(
  ocr: DocumentOcrResult
): CodedRegistrationSegment[] {
  const segments: CodedRegistrationSegment[] = [];
  // Split columns on 2+ spaces, pipes, tabs, OR right before an unambiguous dotted EU code (e.g. "P.1 1499 P.2 96 P.3 GO")
  const inlineDottedSplitter = new RegExp(
    `\\s+(?=(?:${EU_DOTTED_CODE_PATTERN})(?:\\s|[:.]))`,
    'g'
  );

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
      const line = lines[idx] ?? '';
      const nextLine = lines[idx + 1] ?? '';

      const pieces = line
        .split(/\s{2,}|[|\t]+/)
        .flatMap((chunk) => chunk.split(inlineDottedSplitter))
        .map((c) => c.trim())
        .filter(Boolean);

      for (const piece of pieces) {
        // Standalone header code on its own line (e.g. "21" or "D.1" or "15 Plaques")
        const m = piece.match(SEGMENT_START_CODE_RE);
        if (!m?.[1]) continue;

        const code = m[1];
        const rest = (m[2] ?? '').trim();

        // Guard: reject dates or decimals starting with a Swiss numeric code (e.g. "15.04.2023" or "33.50")
        if (
          /^\d{2}$/.test(code) &&
          /^(?:\d{2}[./-]\d{2,4}|\d{1,2}\b|%|chf|eur)/i.test(
            piece.slice(code.length).replace(/^[./-]/, '')
          ) &&
          /^[./-]/.test(piece.slice(code.length))
        ) {
          continue;
        }
        // Guard: single-letter EU codes must be uppercase and not ordinary French/DE words ("A la", "I am")
        if (/^[A-Z]$/.test(code) && /^[a-zà-ÿ]{2,}\b/.test(rest)) {
          // Allow "B 15/04/2023", "A AB-123-CD", "R gris", "J M1"; skip prose like "A payer..." or "I est..."
          if (code === 'A' && !/^[A-Z0-9]{2}/i.test(rest)) continue;
          if (code === 'B' && !/\d/.test(rest) && !/mise/i.test(rest)) continue;
          if (code === 'I' && !/\d/.test(rest)) continue;
        }

        // If the segment only contains the code or label (e.g. "15", "15 Plaques", "33 Poids total")
        // and this is the only piece on the line, attach nextLine if nextLine doesn't start another code
        const restAfterLabel = rest.replace(KNOWN_FIELD_LABEL_PREFIX_RE, '').trim();
        const nextStartsNewCode = Boolean(
          nextLine && SEGMENT_START_CODE_RE.test(nextLine)
        );
        const value =
          restAfterLabel.length === 0 &&
          pieces.length === 1 &&
          nextLine &&
          !nextStartsNewCode
            ? nextLine
            : rest;
        segments.push({
          code,
          value,
          pageNumber: page.pageNumber,
          rawLine: line,
        });
      }
    }
  }

  return segments;
}

/**
 * Counts how many distinct official Swiss (15, 18, 19, 21, 23, 24, 25, 26, 27, 30, 32, 33, 36, 37, 39, 72, 76)
 * or EU (A, B, C.1, D.1, D.2, D.3, E, F.1, F.2, G.1, J.1, K, P.1, P.2, P.3, S.1, V.7, X.1) registration codes
 * are structurally present in the document, powering assumption-based deduction.
 */
export function countRecognizedRegistrationCodes(
  ocr: DocumentOcrResult
): number {
  const segments = extractNomenclatureCodedSegments(ocr);
  const distinctCodes = new Set(segments.map((s) => s.code));
  return distinctCodes.size;
}

/**
 * Template-driven deterministic parser for Swiss Permis de circulation (Fahrzeugausweis)
 * and European Carte grise (harmonized EU codes A, B, D.1, D.2, D.3, E, F.1/F.2, J, P.1, P.2, P.3, S.1).
 *
 * Extracts: make, model, vehicleType (19/25/J), plateNumber (15/A), registrationSerial (18, distinct from plate),
 * vin (23/E), firstRegistrationDate (36/B), lastInspectionDate (39/X.1), displacementCc (37/P.1),
 * color (26/R), grossWeightKg (33/F.1/F.2), seatsCount (27/S.1), fuelType (P.3), and powerKw (76/P.2).
 */
export function parseVehicleRegistration(
  ocr: DocumentOcrResult
): VehicleRegistrationExtraction {
  let make = emptyField<string>();
  let model = emptyField<string>();
  let vehicleType = emptyField<string>();
  let vin = emptyField<string>();
  let plateNumber = emptyField<string>();
  let firstRegistrationDate = emptyField<string>();
  let lastInspectionDate = emptyField<string>();
  let registrationSerial = emptyField<string>();
  let color = emptyField<string>();
  let fuelType = emptyField<FuelType>();
  let powerKw = emptyField<number>();
  let displacementCc = emptyField<number>();
  let grossWeightKg = emptyField<number>();
  let seatsCount = emptyField<number>();

  // Stage A: Official CH / EU nomenclature code-driven extraction (handles multi-code horizontal rows & strict exclusions!)
  const codedSegments = extractNomenclatureCodedSegments(ocr);
  let bodyworkFallback = emptyField<string>();

  for (const seg of codedSegments) {
    if (EXCLUDED_NON_EXTRACTED_CODES.has(seg.code)) {
      // Explicitly skipped: PII (01-06, C.1/C.3), homologation (24/K/D.2), empty/trailer weights (30/31/32/35/55/G/F.3), kW/kg (78/Q), fiscal HP (P.6), cert date (I)
      continue;
    }

    const strippedVal = seg.value
      .replace(KNOWN_FIELD_LABEL_PREFIX_RE, '')
      .trim();

    switch (seg.code) {
      case '15':
      case 'A': {
        if (!plateNumber.value) {
          const p = extractPlateNumber(`${seg.code} ${strippedVal || seg.value}`);
          if (p) {
            plateNumber = makeField(p, 0.95, seg.pageNumber, seg.rawLine);
          }
        }
        break;
      }
      case '18': {
        if (!registrationSerial.value) {
          const m = (strippedVal || seg.value).match(
            /\b(\d{3}[.\s-]\d{3}[.\s-]\d{3}|\d{7,12})\b/
          );
          if (m?.[1] && isValidRegistrationSerial(m[1], plateNumber.value)) {
            registrationSerial = makeField(
              m[1].trim(),
              0.95,
              seg.pageNumber,
              seg.rawLine
            );
          }
        }
        break;
      }
      case '19':
      case 'J':
      case 'J.1': {
        if (!vehicleType.value && strippedVal.length >= 2) {
          vehicleType = makeField(
            cleanColumnFragment(strippedVal),
            0.92,
            seg.pageNumber,
            seg.rawLine
          );
        }
        break;
      }
      case '25':
      case 'J.2':
      case 'J.3': {
        if (!bodyworkFallback.value && strippedVal.length >= 2) {
          bodyworkFallback = makeField(
            cleanColumnFragment(strippedVal),
            0.86,
            seg.pageNumber,
            seg.rawLine
          );
        }
        break;
      }
      case '21': {
        if (!make.value && strippedVal.length >= 2) {
          const parsed = extractMakeAndModelFromCombined(strippedVal);
          if (parsed) {
            make = makeField(
              parsed.make,
              parsed.confidence,
              seg.pageNumber,
              seg.rawLine
            );
            if (!model.value && parsed.model) {
              model = makeField(
                parsed.model,
                parsed.confidence - 0.04,
                seg.pageNumber,
                seg.rawLine
              );
            }
          }
        }
        break;
      }
      case 'D.1': {
        if (!make.value && strippedVal.length >= 2) {
          const parsed = extractMakeAndModelFromCombined(strippedVal);
          if (parsed) {
            make = makeField(parsed.make, 0.94, seg.pageNumber, seg.rawLine);
            if (!model.value && parsed.model) {
              model = makeField(parsed.model, 0.88, seg.pageNumber, seg.rawLine);
            }
          }
        }
        break;
      }
      case 'D.3': {
        if (!model.value && strippedVal.length >= 2) {
          model = makeField(
            cleanColumnFragment(strippedVal),
            0.93,
            seg.pageNumber,
            seg.rawLine
          );
        }
        break;
      }
      case '23':
      case 'E': {
        if (!vin.value) {
          const v = extractVin(`23 ${strippedVal || seg.value}`);
          if (v) {
            vin = makeField(v, 0.97, seg.pageNumber, seg.rawLine);
          }
        }
        break;
      }
      case '26':
      case 'R': {
        if (
          !color.value &&
          strippedVal.length >= 3 &&
          /^[A-Za-zÀ-ÿ -]{3,40}$/.test(cleanColumnFragment(strippedVal))
        ) {
          color = makeField(
            cleanColumnFragment(strippedVal),
            0.91,
            seg.pageNumber,
            seg.rawLine
          );
        }
        break;
      }
      case '27':
      case 'S.1': {
        if (!seatsCount.value) {
          const s = parseSeatsCount(strippedVal || seg.value);
          if (s !== null) {
            seatsCount = makeField(s, 0.94, seg.pageNumber, seg.rawLine);
          }
        }
        break;
      }
      case '33':
      case 'F.1':
      case 'F.2': {
        if (!grossWeightKg.value) {
          const w = parseGrossWeightKg(strippedVal || seg.value);
          if (w !== null) {
            grossWeightKg = makeField(w, 0.94, seg.pageNumber, seg.rawLine);
          }
        }
        break;
      }
      case '36':
      case 'B': {
        if (!firstRegistrationDate.value) {
          const d = parseFlexibleDate(strippedVal || seg.value, true);
          if (d) {
            firstRegistrationDate = makeField(
              d,
              0.95,
              seg.pageNumber,
              seg.rawLine
            );
          }
        }
        break;
      }
      case '37':
      case 'P.1': {
        if (!displacementCc.value) {
          const cc = parseDisplacementValue(strippedVal || seg.value);
          if (cc !== null) {
            displacementCc = makeField(cc, 0.94, seg.pageNumber, seg.rawLine);
          }
        }
        break;
      }
      case '39':
      case 'X.1': {
        if (!lastInspectionDate.value) {
          const d = extractMostRecentDate(strippedVal || seg.value);
          if (d) {
            lastInspectionDate = makeField(d, 0.94, seg.pageNumber, seg.rawLine);
          }
        }
        break;
      }
      case '76':
      case 'P.2': {
        if (!powerKw.value) {
          const kw = parsePowerKwValue(strippedVal || seg.value);
          if (kw !== null) {
            powerKw = makeField(kw, 0.94, seg.pageNumber, seg.rawLine);
          }
        }
        break;
      }
      case 'P.3': {
        if (!fuelType.value) {
          const f =
            detectEuP3FuelCode(`P.3 ${strippedVal || seg.value}`) ??
            detectFuelType(strippedVal || seg.value);
          if (f) {
            fuelType = makeField(f, 0.95, seg.pageNumber, seg.rawLine);
          }
        }
        break;
      }
    }
  }

  if (!vehicleType.value && bodyworkFallback.value) {
    vehicleType = bodyworkFallback;
  }

  // Geometric PDF table quick hits for structured registration documents
  const tblType = findValueInPdfTables(
    ocr.pages,
    /^(?:19\s+)?(?:genre\s+de\s+v[ée]hicule|type\s+de\s+v[ée]hicule|fahrzeugart|genere\s+di\s+veicolo|J(?:\.1)?)\s*[:.]?$/i
  );
  if (tblType?.value && tblType.value.length >= 2) {
    vehicleType = makeField(tblType.value, 0.9, tblType.pageNumber, tblType.quote);
  }
  const tblWeight = findValueInPdfTables(
    ocr.pages,
    /^(?:33\s+)?(?:poids\s+total|gesamtgewicht|peso\s+totale|F\.?2|F\.?1|ptac)\s*[:.]?$/i
  );
  if (tblWeight?.value) {
    const w = parseGrossWeightKg(tblWeight.value);
    if (w !== null) {
      grossWeightKg = makeField(w, 0.92, tblWeight.pageNumber, tblWeight.quote);
    }
  }
  const tblSeats = findValueInPdfTables(
    ocr.pages,
    /^(?:27\s+)?(?:places(?:\s+assises)?|nombre\s+de\s+places|pl[äa]tze|posti|S\.?1)\s*[:.]?$/i
  );
  if (tblSeats?.value) {
    const s = parseSeatsCount(tblSeats.value);
    if (s !== null) {
      seatsCount = makeField(s, 0.92, tblSeats.pageNumber, tblSeats.quote);
    }
  }
  const tblInsp = findValueInPdfTables(
    ocr.pages,
    /^(?:39\s+)?(?:expertises?|date\s+d['’]expertise|pr[üu]fungen?|collaudi|contr[ôo]le\s+technique|X\.?1)\s*[:.]?$/i
  );
  if (tblInsp?.value) {
    const d = extractMostRecentDate(tblInsp.value);
    if (d) {
      lastInspectionDate = makeField(d, 0.92, tblInsp.pageNumber, tblInsp.quote);
    }
  }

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
      const nextNextLine = lines[idx + 2] ?? '';
      if (!trimmed) continue;

      if (!plateNumber.value) {
        const p =
          extractPlateNumber(trimmed) ??
          (/(?:^|\b)(?:15\b|01\b|plaques?|immatriculation|kontrollschild|targa|\bA\b)/i.test(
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

      // Vehicle type / category (CH field 19 Genre de véhicule / Fahrzeugart, EU J / J.1 / Carrosserie)
      if (!vehicleType.value) {
        const typeInline = trimmed.match(
          /(?:^|\b)(?:19\s+)?(?:genre\s+de\s+v[ée]hicule|type\s+de\s+v[ée]hicule|carrosserie|fahrzeugart|aufbau|genere\s+di\s+veicolo|J\.1(?:\s+genre)?)\s*[:.]?\s*([A-Za-z0-9À-ÿ /.-]{2,60})/i
        );
        const typeHeaderOnly =
          /^(?:19\s+)?(?:genre\s+de\s+v[ée]hicule|type\s+de\s+v[ée]hicule|carrosserie|fahrzeugart|genere\s+di\s+veicolo|J\.1)\s*[:.]?$/i.test(
            trimmed
          );
        const rawType = typeInline?.[1] ?? (typeHeaderOnly ? nextLine : '');
        const cleanType = cleanColumnFragment(rawType);
        if (
          cleanType.length >= 2 &&
          !/^(?:code|champ|r[ée]ception|\d{2}[./-]\d{2}[./-]\d{4})$/i.test(cleanType)
        ) {
          vehicleType = makeField(cleanType, 0.88, page.pageNumber, trimmed);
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
        !/r[ée]ception\s+par\s+type|typengenehmigung|type\s+d['’]assurance|type\s+de\s+(?:carburant|v[ée]hicule)/i.test(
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

      // First registration date (EU code B or CH field 36 — supports DD.MM.YYYY & DD.MM.YY)
      if (!firstRegistrationDate.value) {
        if (
          /(?:1[èe]re\s+mise\s+en\s+circulation|1\.?\s*inverkehrsetzung|erste\s+inverkehrsetzung|prima\s+messa\s+in\s+circolazione|mise\s+en\s+circ|champ\s*36|^\s*36\b|^\s*B[.:]?\s)/i.test(
            trimmed
          ) ||
          /^B[.:]?$/i.test(trimmed)
        ) {
          const d =
            parseFlexibleDate(trimmed, true) ??
            (nextLine ? parseFlexibleDate(nextLine, true) : null) ??
            (nextNextLine ? parseFlexibleDate(nextNextLine, true) : null);
          if (d) {
            firstRegistrationDate = makeField(d, 0.93, page.pageNumber, trimmed);
          }
        }
      }

      // Inspection / Expertise date (CH field 39 Expertises / Prüfungen / Collaudi or CT / MFK)
      if (!lastInspectionDate.value) {
        if (
          /(?:date\s+d['’]expertise|derni[èe]re\s+expertise|prochaine\s+expertise|expertises?|pr[üu]fungen?|collaudi|\bmfk\b|champ\s*39|^\s*39\b|contr[ôo]le\s+technique|\bX\.1\b)/i.test(
            trimmed
          )
        ) {
          const d =
            extractMostRecentDate(trimmed) ??
            (nextLine ? extractMostRecentDate(nextLine) : null) ??
            (nextNextLine ? extractMostRecentDate(nextNextLine) : null);
          if (d) {
            lastInspectionDate = makeField(d, 0.91, page.pageNumber, trimmed);
          }
        }
      }

      // Swiss registration serial (N° matricule / Stammnummer, field 18 — strictly distinct from license plate!)
      if (!registrationSerial.value) {
        const matInline = trimmed.match(
          /(?:n[°o]\s*(?:de\s*)?matricule|num[ée]ro\s+de\s+matricule|matricule|stammnummer|champ\s*18|^\s*18\b)[^0-9]{0,20}(\d{3}[.\s-]\d{3}[.\s-]\d{3}|\d{7,12})/i
        );
        if (
          matInline?.[1] &&
          isValidRegistrationSerial(matInline[1], plateNumber.value)
        ) {
          registrationSerial = makeField(
            matInline[1].trim(),
            0.93,
            page.pageNumber,
            trimmed
          );
        } else if (
          /(?:matricule|stammnummer|champ\s*18|^18\b)/i.test(trimmed) &&
          nextLine
        ) {
          const nextMat = nextLine.match(
            /\b(\d{3}[.\s-]\d{3}[.\s-]\d{3}|\d{7,12})\b/
          );
          if (
            nextMat?.[1] &&
            isValidRegistrationSerial(nextMat[1], plateNumber.value)
          ) {
            registrationSerial = makeField(
              nextMat[1].trim(),
              0.9,
              page.pageNumber,
              `${trimmed} ${nextLine}`
            );
          }
        }
      }

      // Gross total weight in kg (CH field 33 Poids total / Gesamtgewicht / EU F.1 / F.2 / PTAC)
      if (!grossWeightKg.value) {
        const isTotalWeightLine =
          /(?:poids\s+total|polds\s+total|gesamtgewicht|peso\s+totale|champ\s*33|^\s*33\b|\bF\.2\b|\bF\.1\b|\bptac\b|masse\s+(?:en\s+charge\s+)?maximale)/i.test(
            trimmed
          ) && !/poids\s+[àa]\s+vide|leergewicht|charge\s+utile|nutzlast/i.test(trimmed);
        if (isTotalWeightLine) {
          const afterLabel = trimmed.replace(
            /^.*?(?:poids\s+total|polds\s+total|gesamtgewicht|peso\s+totale|champ\s*33|^\s*33\b|\bF\.2\b|\bF\.1\b|\bptac\b|masse\s+(?:en\s+charge\s+)?maximale)\s*(?:\(?\s*kg\s*\)?)?\s*[:.]?\s*/i,
            ''
          );
          const w =
            parseGrossWeightKg(afterLabel) ??
            (nextLine ? parseGrossWeightKg(nextLine) : null) ??
            (nextNextLine && /^(?:kg|total)$/i.test(nextLine)
              ? parseGrossWeightKg(nextNextLine)
              : null);
          if (w !== null) {
            grossWeightKg = makeField(w, 0.91, page.pageNumber, trimmed);
          }
        }
      }

      // Number of seats (CH field 27 Places / Plätze / EU S.1)
      if (!seatsCount.value) {
        const isSeatsLine =
          /(?:nombre\s+de\s+places|places\s+assises|(?:^|\b)(?:27\s+)?places?\b|pl[äa]tze|posti|champ\s*27|^\s*27\b|\bS\.1\b)/i.test(
            trimmed
          ) && !/stationnement|parking/i.test(trimmed);
        if (isSeatsLine) {
          const afterLabel = trimmed.replace(
            /^.*?(?:nombre\s+de\s+places|places\s+assises|(?:27\s+)?places?|pl[äa]tze|posti|champ\s*27|^\s*27\b|\bS\.1\b)\s*(?:total(?:es)?)?\s*[:.]?\s*/i,
            ''
          );
          const seats =
            parseSeatsCount(afterLabel) ??
            (nextLine ? parseSeatsCount(nextLine) : null) ??
            (nextNextLine && /^(?:total|avant|devant)$/i.test(nextLine)
              ? parseSeatsCount(nextNextLine)
              : null);
          if (seats !== null) {
            seatsCount = makeField(seats, 0.9, page.pageNumber, trimmed);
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

  // Unlabeled OCR-resilient fallbacks (critical when smartphone OCR drops faint grey Swiss Permis labels)
  for (const page of ocr.pages) {
    const lines = page.rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    for (const line of lines) {
      if (!make.value) {
        const detected = detectKnownMakeOnUnlabeledLine(line);
        if (detected) {
          make = makeField(detected.make, 0.84, page.pageNumber, line);
          if (!model.value && detected.model) {
            model = makeField(detected.model, 0.8, page.pageNumber, line);
          }
        }
      }

      if (!vehicleType.value) {
        const genreMatch = line.match(STANDALONE_VEHICLE_GENRE_RE);
        if (genreMatch?.[1]) {
          vehicleType = makeField(
            genreMatch[1].trim(),
            0.84,
            page.pageNumber,
            line
          );
        }
      }

      if (!registrationSerial.value) {
        // Swiss Stammnummer format "123.456.789" is highly distinctive even without its field 18 label
        const dottedMatricule = line.match(/\b(\d{3}\.\d{3}\.\d{3})\b/);
        if (
          dottedMatricule?.[1] &&
          isValidRegistrationSerial(dottedMatricule[1], plateNumber.value)
        ) {
          registrationSerial = makeField(
            dottedMatricule[1],
            0.85,
            page.pageNumber,
            line
          );
        }
      }

      if (!color.value) {
        const colorMatch = line.match(STANDALONE_COLOR_LINE_RE);
        if (colorMatch?.[0]) {
          const cleanCol = colorMatch[0].replace(/^26\s+/, '').trim();
          color = makeField(cleanCol, 0.78, page.pageNumber, line);
        }
      }
    }
  }

  // Final safety guard: ensure registrationSerial is NEVER identical to plateNumber
  if (
    registrationSerial.value &&
    !isValidRegistrationSerial(registrationSerial.value, plateNumber.value)
  ) {
    registrationSerial = emptyField<string>();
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
    vehicleType,
    vin,
    plateNumber,
    firstRegistrationDate,
    lastInspectionDate,
    registrationSerial,
    color,
    fuelType,
    powerKw,
    displacementCc,
    grossWeightKg,
    seatsCount,
  };
}
