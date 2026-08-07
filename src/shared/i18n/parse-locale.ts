import { DEFAULT_LOCALE, Locale } from './locales';

export function parseAcceptLanguage(header?: string): Locale {
  if (!header) return DEFAULT_LOCALE;
  const preferred = header
    .split(',')
    .map((part) => part.trim().split(';')[0]?.toLowerCase())
    .find((lang) => lang === 'id' || lang?.startsWith('id-') || lang === 'en' || lang?.startsWith('en-'));

  if (!preferred) return DEFAULT_LOCALE;
  if (preferred === 'id' || preferred.startsWith('id-')) return 'id';
  return 'en';
}
