import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import type { LocaleCode } from '../domain/schemas';
import de from './locales/de.json';
import en from './locales/en.json';
import fr from './locales/fr.json';
import it from './locales/it.json';

export const SUPPORTED_LOCALES: readonly LocaleCode[] = [
  'fr',
  'de',
  'it',
  'en',
];

export const i18nResources = {
  fr: { translation: fr },
  de: { translation: de },
  it: { translation: it },
  en: { translation: en },
} as const;

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    resources: i18nResources,
    lng: 'fr',
    fallbackLng: 'fr',
    interpolation: {
      escapeValue: false,
    },
  });
}

export default i18n;
