import { z } from 'zod';

export const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const VIN_REGEX = /^[A-HJ-NPR-Z0-9]{17}$/;

export const IdSchema = z.string().min(1).max(128);

export const IsoDateSchema = z
  .string()
  .regex(ISO_DATE_REGEX, 'Expected ISO date YYYY-MM-DD');

export const IsoDateTimeSchema = z.string().min(10).max(64);

export const CurrencyCodeSchema = z
  .string()
  .regex(/^[A-Z]{3}$/, 'Expected 3-letter ISO-4217 currency code');

export const CountryCodeSchema = z.enum([
  'CH',
  'FR',
  'DE',
  'IT',
  'AT',
  'BE',
  'LU',
  'EU_OTHER',
]);
export type CountryCode = z.infer<typeof CountryCodeSchema>;

export const LocaleCodeSchema = z.enum(['fr', 'de', 'it', 'en']);
export type LocaleCode = z.infer<typeof LocaleCodeSchema>;

export const FieldProvenanceSchema = z.object({
  pageNumber: z.number().int().min(1),
  quote: z.string().max(240).optional(),
  extractor: z.enum(['deterministic', 'local_slm', 'hybrid']),
});
export type FieldProvenance = z.infer<typeof FieldProvenanceSchema>;

export function createExtractedFieldSchema<T extends z.ZodTypeAny>(
  valueSchema: T
) {
  return z.object({
    value: valueSchema.nullable(),
    confidence: z.number().min(0).max(1),
    provenance: FieldProvenanceSchema.optional(),
  });
}
