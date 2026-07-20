import { LOCALES, LOCALE_LABELS, SUPPORTED_LOCALES } from './catalog';
import type { Locale, MessageKey, Messages } from './types';

export type { Locale, MessageKey, Messages };
export { LOCALE_LABELS, SUPPORTED_LOCALES };

const STORAGE_KEY = 'notizen.locale';

/**
 * Locale padrão: inglês.
 * Só usa valor persistido após o utilizador escolher no onboarding/definições —
 * não deteta o idioma do sistema automaticamente.
 */
export function detectLocale(): Locale {
  if (typeof localStorage !== 'undefined') {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored && isLocale(stored)) {
      return stored;
    }
  }
  return 'en';
}

export function isLocale(value: string): value is Locale {
  return (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

export function persistLocale(locale: Locale): void {
  try {
    localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    /* ignore */
  }
}

export function getMessages(locale: Locale): Messages {
  return LOCALES[locale];
}

/** Interpola `{name}` em strings de mensagem. */
export function formatMessage(
  template: string,
  vars?: Record<string, string | number>,
): string {
  if (!vars) {
    return template;
  }
  return template.replace(/\{(\w+)\}/g, (_, key: string) => {
    const value = vars[key];
    return value === undefined ? `{${key}}` : String(value);
  });
}

export function translate(
  locale: Locale,
  key: MessageKey,
  vars?: Record<string, string | number>,
): string {
  const messages = getMessages(locale);
  return formatMessage(messages[key], vars);
}
