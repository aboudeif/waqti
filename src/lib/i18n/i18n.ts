import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import en from './locales/en.json'
import ar from './locales/ar.json'

/**
 * i18n setup (doc 03 §8, FR-E4).
 *
 * - English is the default language; Arabic is fully translated.
 * - Namespaces: 'common', 'timeline', 'pomodoro', 'reminders', 'prayer',
 *   'settings', 'notifications'. This stream owns the locale JSON files; other streams use
 *   t('timeline:…') etc. with English defaultValues until their keys land.
 * - Dates/times are NOT formatted by i18next: callers use Intl with the
 *   locale returned by localeForLanguage() and the configured IANA zone.
 *
 * Arabic numerals: the default Arabic locale is 'ar-EG', which renders
 * Eastern Arabic numerals (٠١٢٣) — the doc 03 §8 default. If Abdullah
 * prefers Western digits (0123) in Arabic UI, switch this to
 * 'ar-u-nu-latn' (or 'ar-EG-u-nu-latn').
 */

export const SUPPORTED_LANGUAGES = ['en', 'ar'] as const
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number]

export const NAMESPACES = [
  'common',
  'timeline',
  'pomodoro',
  'reminders',
  'prayer',
  'settings',
  'notifications',
] as const

export function isSupportedLanguage(
  value: unknown,
): value is SupportedLanguage {
  return value === 'en' || value === 'ar'
}

/** BCP 47 locale used with Intl for a given app language. */
export function localeForLanguage(lng: string): string {
  return lng === 'ar' ? 'ar-EG' : 'en'
}

const LANG_STORAGE_KEY = 'waqti:lang'

export function detectInitialLanguage(): SupportedLanguage {
  try {
    const stored = window.localStorage.getItem(LANG_STORAGE_KEY)
    if (isSupportedLanguage(stored)) return stored
  } catch {
    // Storage unavailable — fall through to navigator detection.
  }
  if (typeof navigator !== 'undefined') {
    const nav = navigator.language ?? ''
    if (nav.toLowerCase().startsWith('ar')) return 'ar'
  }
  return 'en'
}

/** Keep <html lang> / <html dir> in sync with the active language. */
export function syncDocumentAttrs(lng: string): void {
  if (typeof document === 'undefined') return
  document.documentElement.lang = lng
  document.documentElement.dir = i18n.dir(lng)
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, lng)
  } catch {
    // Storage unavailable — the in-memory language still applies.
  }
}

/** Change language and sync the document attributes. */
export async function setLanguage(lng: SupportedLanguage): Promise<void> {
  await i18n.changeLanguage(lng)
  syncDocumentAttrs(lng)
}

void i18n.use(initReactI18next).init({
  resources: {
    en: en as unknown as Record<string, Record<string, unknown>>,
    ar: ar as unknown as Record<string, Record<string, unknown>>,
  },
  lng: detectInitialLanguage(),
  fallbackLng: 'en',
  ns: [...NAMESPACES],
  defaultNS: 'common',
  interpolation: { escapeValue: false },
})

i18n.on('languageChanged', syncDocumentAttrs)
syncDocumentAttrs(i18n.language)

export default i18n
