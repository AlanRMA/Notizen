import type { Locale } from './types';

const ONBOARDING_KEY = 'notizen.onboarding-complete';
const MIGRATION_KEY = 'notizen.migration-welcome-v1';
const LOCALE_KEY = 'notizen.locale';
const LAST_PAGE_KEY = 'notizen.last-page';

const LEGACY_BROWSER_KEYS = [
  'notizen.browser-preview.v1',
  'notizen.browser-preview.v2',
  'notizen.browser-preview.v3',
] as const;

/** Bandeiras emoji para identificação visual no seletor de idioma. */
export const LOCALE_FLAGS: Record<Locale, string> = {
  en: '🇺🇸',
  'pt-BR': '🇧🇷',
  es: '🇪🇸',
  de: '🇩🇪',
  fr: '🇫🇷',
  zh: '🇨🇳',
  ja: '🇯🇵',
};

export function isOnboardingComplete(): boolean {
  if (typeof localStorage === 'undefined') {
    return true;
  }
  return localStorage.getItem(ONBOARDING_KEY) === '1';
}

export function markOnboardingComplete(): void {
  try {
    localStorage.setItem(ONBOARDING_KEY, '1');
  } catch {
    /* ignore */
  }
}

/**
 * Uma vez por instalação: apaga dados de teste locais e força o popup de idioma.
 * Depois disso, respeita onboarding e workspace do utilizador.
 */
export function runFirstRunMigration(): void {
  if (typeof localStorage === 'undefined') {
    return;
  }
  try {
    if (localStorage.getItem(MIGRATION_KEY) === '1') {
      return;
    }
    for (const key of LEGACY_BROWSER_KEYS) {
      localStorage.removeItem(key);
    }
    localStorage.removeItem(LAST_PAGE_KEY);
    localStorage.removeItem(LOCALE_KEY);
    localStorage.removeItem(ONBOARDING_KEY);
    localStorage.setItem(MIGRATION_KEY, '1');
  } catch {
    /* ignore */
  }
}
