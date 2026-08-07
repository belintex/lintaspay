import { DEFAULT_LOCALE, isLocale, Locale } from './locales';
import { catalogs, isMessageKey } from './messages';

export type TranslateParams = Record<string, string | number>;

function interpolate(template: string, params?: TranslateParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = params[key];
    return value === undefined || value === null ? match : String(value);
  });
}

export function t(keyOrMessage: string, locale: Locale = DEFAULT_LOCALE, params?: TranslateParams): string {
  const resolvedLocale: Locale = isLocale(locale) ? locale : DEFAULT_LOCALE;

  if (isMessageKey(keyOrMessage)) {
    const template = catalogs[resolvedLocale][keyOrMessage] ?? catalogs[DEFAULT_LOCALE][keyOrMessage];
    return interpolate(template, params);
  }

  return interpolate(keyOrMessage, params);
}

export function extractTranslateParams(data: unknown): TranslateParams | undefined {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return undefined;
  }

  const params: TranslateParams = {};
  let hasParam = false;
  for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
    if (typeof value === 'string' || typeof value === 'number') {
      params[key] = value;
      hasParam = true;
    }
  }
  return hasParam ? params : undefined;
}
