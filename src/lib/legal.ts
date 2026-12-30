import { Linking } from 'react-native';
import type { LanguageCode } from '@/i18n';

const SITE_URL = 'https://wensch.github.io/lumi';

/** Páginas publicadas a partir da pasta site/. */
const LEGAL_PATHS = {
  privacy: { pt: 'privacidade', en: 'privacy' },
  terms: { pt: 'termos', en: 'terms' },
} satisfies Record<string, Record<LanguageCode, string>>;

/** Abre a página no navegador; devolve false se o aparelho não conseguiu abrir o link. */
async function openLegalPage(
  page: keyof typeof LEGAL_PATHS,
  language: LanguageCode,
): Promise<boolean> {
  try {
    await Linking.openURL(`${SITE_URL}/${LEGAL_PATHS[page][language]}/`);
    return true;
  } catch {
    return false;
  }
}

export const openPrivacyPolicy = (language: LanguageCode) => openLegalPage('privacy', language);
export const openTermsOfUse = (language: LanguageCode) => openLegalPage('terms', language);
