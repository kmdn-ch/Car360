import type {
  CountryCode,
  DocumentKind,
  InsurancePolicyExtraction,
  VehicleRegistrationExtraction,
  WarrantyExtraction,
} from '../domain/schemas';
import { emptyField, makeField, type ExtractedFieldValue } from './primitives';
import type { AnyExtractionEnvelope, DocumentOcrResult } from './types';

export interface DocumentTemplateFieldSpec {
  id: string;
  labelKey: string;
  countryCodes?: readonly CountryCode[];
  officialCodes?: string;
}

export interface DocumentExtractionTemplate {
  kind: DocumentKind;
  titleKey: string;
  fields: readonly DocumentTemplateFieldSpec[];
}

/**
 * Explicit structured extraction templates guiding sorting & validation for
 * vehicle registration certificates, scanned insurance policies, and warranties.
 */
export const DOCUMENT_EXTRACTION_TEMPLATES: Partial<
  Record<DocumentKind, DocumentExtractionTemplate>
> = {
  vehicle_registration: {
    kind: 'vehicle_registration',
    titleKey: 'vault.templates.vehicle_registration',
    fields: [
      { id: 'make', labelKey: 'onboarding.makeLabel', officialCodes: '21 / D.1' },
      { id: 'vehicleType', labelKey: 'vehicle.typeLabel', officialCodes: '19 / J.1' },
      { id: 'plateNumber', labelKey: 'onboarding.plateLabel', officialCodes: '15 / A' },
      { id: 'registrationSerial', labelKey: 'vehicle.registrationSerialLabel', officialCodes: '18' },
      { id: 'vin', labelKey: 'onboarding.vinLabel', officialCodes: '23 / E' },
      { id: 'firstRegistrationDate', labelKey: 'onboarding.firstRegLabel', officialCodes: '36 / B' },
      { id: 'displacementCc', labelKey: 'vehicle.displacementCcLabel', officialCodes: '37 / P.1' },
      { id: 'color', labelKey: 'vehicle.colorLabel', officialCodes: '26 / R' },
      { id: 'grossWeightKg', labelKey: 'vehicle.grossWeightLabel', officialCodes: '33 / F.2' },
      { id: 'seatsCount', labelKey: 'vehicle.seatsLabel', officialCodes: '27 / S.1' },
      {
        id: 'lastInspectionDate',
        labelKey: 'vehicle.inspectionDateLabel',
        countryCodes: ['CH'],
        officialCodes: '39 / X.1',
      },
    ],
  },
  insurance_policy: {
    kind: 'insurance_policy',
    titleKey: 'vault.templates.insurance_policy',
    fields: [
      { id: 'startDate', labelKey: 'insurance.form.startDate' },
      { id: 'policyNumber', labelKey: 'insurance.form.policyNumber' },
      { id: 'coverages', labelKey: 'insurance.coveragesTitle' },
      { id: 'claimsContact', labelKey: 'insurance.form.claimsContactOrProcedure' },
    ],
  },
  warranty_certificate: {
    kind: 'warranty_certificate',
    titleKey: 'vault.templates.warranty_certificate',
    fields: [
      { id: 'startDate', labelKey: 'insurance.form.startDate' },
      { id: 'policyNumber', labelKey: 'insurance.form.policyNumber' },
      { id: 'coverageSummary', labelKey: 'insurance.coveragesTitle' },
      { id: 'claimsContact', labelKey: 'insurance.form.claimsContactOrProcedure' },
    ],
  },
};

export interface TemplateCompletionSummary {
  templateTitleKey: string;
  matchedCount: number;
  totalCount: number;
  missingLabelKeys: string[];
}

export function evaluateTemplateCompletion(
  envelope: AnyExtractionEnvelope,
  countryCode: CountryCode = 'CH'
): TemplateCompletionSummary | null {
  const template = DOCUMENT_EXTRACTION_TEMPLATES[envelope.detectedKind];
  if (!template) return null;

  const activeFields = template.fields.filter(
    (f) => !f.countryCodes || f.countryCodes.includes(countryCode)
  );

  const isFieldFilled = (fieldId: string): boolean => {
    if (envelope.detectedKind === 'vehicle_registration') {
      const p = envelope.payload as VehicleRegistrationExtraction;
      switch (fieldId) {
        case 'make':
          return Boolean(p.make.value);
        case 'vehicleType':
          return Boolean(p.vehicleType.value || p.model.value);
        case 'plateNumber':
          return Boolean(p.plateNumber.value);
        case 'registrationSerial':
          return Boolean(p.registrationSerial.value);
        case 'vin':
          return Boolean(p.vin.value);
        case 'firstRegistrationDate':
          return Boolean(p.firstRegistrationDate.value);
        case 'displacementCc':
          return p.displacementCc.value !== null;
        case 'color':
          return Boolean(p.color.value);
        case 'grossWeightKg':
          return p.grossWeightKg.value !== null;
        case 'seatsCount':
          return p.seatsCount.value !== null;
        case 'lastInspectionDate':
          return Boolean(p.lastInspectionDate.value);
        default:
          return false;
      }
    }
    if (envelope.detectedKind === 'insurance_policy') {
      const p = envelope.payload as InsurancePolicyExtraction;
      switch (fieldId) {
        case 'startDate':
          return Boolean(p.startDate.value);
        case 'policyNumber':
          return Boolean(p.policyNumber.value);
        case 'coverages':
          return p.coverages.length > 0;
        case 'claimsContact':
          return Boolean(
            p.emergencyPhoneLocal.value ||
              p.emergencyPhoneAbroad.value ||
              p.claimsProcedure.value ||
              p.claimsEmail.value
          );
        default:
          return false;
      }
    }
    if (envelope.detectedKind === 'warranty_certificate') {
      const p = envelope.payload as WarrantyExtraction;
      switch (fieldId) {
        case 'startDate':
          return Boolean(p.startDate.value);
        case 'policyNumber':
          return Boolean(p.policyNumber.value);
        case 'coverageSummary':
          return Boolean(p.coverageSummary.value);
        case 'claimsContact':
          return Boolean(
            p.claimsPhone.value ||
              p.claimsProcedure.value ||
              p.claimsEmail.value
          );
        default:
          return false;
      }
    }
    return false;
  };

  let matchedCount = 0;
  const missingLabelKeys: string[] = [];
  for (const field of activeFields) {
    if (isFieldFilled(field.id)) {
      matchedCount += 1;
    } else {
      missingLabelKeys.push(field.labelKey);
    }
  }

  return {
    templateTitleKey: template.titleKey,
    matchedCount,
    totalCount: activeFields.length,
    missingLabelKeys,
  };
}

/**
 * Looks up a matching header cell in geometric PDF tables and returns the
 * adjacent right-hand cell or directly-below column cell.
 */
export function findValueInPdfTables(
  pages: DocumentOcrResult['pages'],
  headerRegex: RegExp
): { value: string; pageNumber: number; quote: string } | null {
  for (const page of pages) {
    if (!page.tables) continue;
    for (const table of page.tables) {
      for (let r = 0; r < table.length; r += 1) {
        const row = table[r] ?? [];
        for (let c = 0; c < row.length; c += 1) {
          const cell = (row[c] ?? '').trim();
          if (!cell || !headerRegex.test(cell)) continue;
          const right = row[c + 1]?.trim();
          if (right) {
            return {
              value: right,
              pageNumber: page.pageNumber,
              quote: `${cell}: ${right}`,
            };
          }
          const below = table[r + 1]?.[c]?.trim();
          if (below) {
            return {
              value: below,
              pageNumber: page.pageNumber,
              quote: `${cell}: ${below}`,
            };
          }
        }
      }
    }
  }
  return null;
}

const CLAIMS_HEADING_RE =
  /(?:en\s+cas\s+de\s+(?:sinistre|dommage|panne|accident|d[ée]faut|vol|litige)|d[ée]claration\s+(?:de\s+|d['’]un\s+)?sinistre|proc[ée]dure\s+(?:de\s+signalement|de\s+d[ée]claration|sinistre|en\s+cas\s+de)|annoncer\s+un\s+sinistre|signaler\s+un\s+(?:sinistre|dommage|d[ée]faut)|faire\s+valoir\s+(?:la|votre)\s+garantie|recours\s+en\s+garantie|marche\s+[àa]\s+suivre|comment\s+d[ée]clarer|schadenmeldung|im\s+schadenfall|garantiefall|claims?\s+procedure|how\s+to\s+claim|in\s+caso\s+di\s+sinistro)/i;

const ACTIONABLE_PROCEDURE_LINE_RE =
  /(?:d[ée]clarer|signaler|annoncer|contacter|appeler|avant\s+toute\s+r[ée]paration|accord\s+pr[ée]alable|sous\s+\d+\s*(?:h|heures|jours)|portail|plateforme|en\s+ligne|formulaire|carnet\s+d['’]entretien|devis|t[ée]l[ée]phone|hotline|centrale|24\s*h|24\/7|https?:\/\/|www\.|@|melde|rufen\s+sie)/i;

const SECTION_STOP_RE =
  /^(?:conditions\s+g[ée]n[ée]rales|primes?\s+et\s+paiement|tableau|signature|annexe|exclusions?|couvertures?\s+incluses?)\b/i;

/**
 * Shared deterministic extractor for claims/reporting procedures on scanned
 * insurance contracts and warranty certificates.
 */
export function extractClaimsProcedureFromPages(
  ocr: DocumentOcrResult
): ExtractedFieldValue<string> {
  const collected: string[] = [];
  let sourcePage = 1;
  let sourceQuote = '';

  for (const page of ocr.pages) {
    const lines = page.rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i] ?? '';
      if (!CLAIMS_HEADING_RE.test(line)) continue;

      if (!sourceQuote) {
        sourcePage = page.pageNumber;
        sourceQuote = line;
      }

      // If the heading line itself contains inline instructions after ":" / "-" / ".", keep the body
      const inlineBody = line
        .replace(
          /^.*?(?:sinistre|dommage|panne|d[ée]faut|signalement|garantie|suivre|schadenmeldung|garantiefall|procedure|claim)\s*[:.–-]\s*/i,
          ''
        )
        .trim();
      if (inlineBody.length >= 12 && inlineBody !== line) {
        collected.push(inlineBody);
      }

      // Collect up to 3 concise follow-up instruction lines right under the heading
      for (let j = i + 1; j < Math.min(lines.length, i + 4); j += 1) {
        const next = lines[j] ?? '';
        if (!next || SECTION_STOP_RE.test(next)) break;
        if (next.length < 6) continue;
        if (
          collected.length === 0 ||
          ACTIONABLE_PROCEDURE_LINE_RE.test(next) ||
          /^[•\-*\d]/.test(next)
        ) {
          collected.push(next.replace(/^[-•*]\s*/, ''));
        } else {
          break;
        }
      }

      if (collected.length > 0) break;
    }

    if (collected.length > 0) break;
  }

  // Fallback: single-line actionable reporting instruction if no explicit section heading was present
  if (collected.length === 0) {
    for (const page of ocr.pages) {
      const lines = page.rawText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      for (const line of lines) {
        if (
          /(?:avant\s+toute\s+r[ée]paration|d[ée]clarer\s+(?:le|tout|un)\s+(?:sinistre|dommage|d[ée]faut)|signaler\s+(?:le|tout|un)\s+(?:sinistre|dommage|d[ée]faut)|annoncer\s+(?:le|tout|un)\s+sinistre|service\s+garantie)/i.test(
            line
          )
        ) {
          sourcePage = page.pageNumber;
          sourceQuote = line;
          collected.push(line);
          break;
        }
      }
      if (collected.length > 0) break;
    }
  }

  if (collected.length === 0) {
    return emptyField<string>();
  }

  const deduped = Array.from(new Set(collected));
  const summary = deduped.join(' ').replace(/\s+/g, ' ').trim().slice(0, 480);
  return makeField(summary, 0.86, sourcePage, sourceQuote);
}
