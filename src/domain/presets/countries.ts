import type { CountryCode, LocaleCode } from '../schemas/common';

export interface CountryProfile {
  code: CountryCode;
  defaultCurrency: string;
  defaultLocale: LocaleCode;
  numberLocale: string;
  policePhone: string;
  medicalPhone: string;
  europeanEmergencyPhone: string;
  inspectionTermKey: string;
  registrationDocTermKey: string;
}

export const COUNTRY_PROFILES: Record<CountryCode, CountryProfile> = {
  CH: {
    code: 'CH',
    defaultCurrency: 'CHF',
    defaultLocale: 'fr',
    numberLocale: 'fr-CH',
    policePhone: '117',
    medicalPhone: '144',
    europeanEmergencyPhone: '112',
    inspectionTermKey: 'country.terms.inspection.ch',
    registrationDocTermKey: 'country.terms.registration.ch',
  },
  FR: {
    code: 'FR',
    defaultCurrency: 'EUR',
    defaultLocale: 'fr',
    numberLocale: 'fr-FR',
    policePhone: '17',
    medicalPhone: '15',
    europeanEmergencyPhone: '112',
    inspectionTermKey: 'country.terms.inspection.fr',
    registrationDocTermKey: 'country.terms.registration.fr',
  },
  DE: {
    code: 'DE',
    defaultCurrency: 'EUR',
    defaultLocale: 'de',
    numberLocale: 'de-DE',
    policePhone: '110',
    medicalPhone: '112',
    europeanEmergencyPhone: '112',
    inspectionTermKey: 'country.terms.inspection.de',
    registrationDocTermKey: 'country.terms.registration.de',
  },
  IT: {
    code: 'IT',
    defaultCurrency: 'EUR',
    defaultLocale: 'it',
    numberLocale: 'it-IT',
    policePhone: '112',
    medicalPhone: '118',
    europeanEmergencyPhone: '112',
    inspectionTermKey: 'country.terms.inspection.it',
    registrationDocTermKey: 'country.terms.registration.it',
  },
  AT: {
    code: 'AT',
    defaultCurrency: 'EUR',
    defaultLocale: 'de',
    numberLocale: 'de-AT',
    policePhone: '133',
    medicalPhone: '144',
    europeanEmergencyPhone: '112',
    inspectionTermKey: 'country.terms.inspection.at',
    registrationDocTermKey: 'country.terms.registration.at',
  },
  BE: {
    code: 'BE',
    defaultCurrency: 'EUR',
    defaultLocale: 'fr',
    numberLocale: 'fr-BE',
    policePhone: '101',
    medicalPhone: '112',
    europeanEmergencyPhone: '112',
    inspectionTermKey: 'country.terms.inspection.fr',
    registrationDocTermKey: 'country.terms.registration.be',
  },
  LU: {
    code: 'LU',
    defaultCurrency: 'EUR',
    defaultLocale: 'fr',
    numberLocale: 'fr-LU',
    policePhone: '113',
    medicalPhone: '112',
    europeanEmergencyPhone: '112',
    inspectionTermKey: 'country.terms.inspection.fr',
    registrationDocTermKey: 'country.terms.registration.be',
  },
  EU_OTHER: {
    code: 'EU_OTHER',
    defaultCurrency: 'EUR',
    defaultLocale: 'en',
    numberLocale: 'en-IE',
    policePhone: '112',
    medicalPhone: '112',
    europeanEmergencyPhone: '112',
    inspectionTermKey: 'country.terms.inspection.eu',
    registrationDocTermKey: 'country.terms.registration.eu',
  },
};

export function getCountryProfile(code: CountryCode): CountryProfile {
  return COUNTRY_PROFILES[code];
}
