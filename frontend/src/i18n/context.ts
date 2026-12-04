import { createContext, useContext } from 'react'
import { translations } from './translations'
import type { Dict, Lang } from './translations'
import { createFormatters } from '../utils/format'
import type { Formatters } from '../utils/format'

export interface I18n {
  lang: Lang
  setLang: (lang: Lang) => void
  t: Dict
  f: Formatters
}

const LANG_KEY = 'immolens.lang'

export function initialLang(): Lang {
  try {
    const stored = localStorage.getItem(LANG_KEY)
    if (stored === 'de' || stored === 'en') return stored
  } catch {
    // ignore
  }
  return 'de'
}

export function persistLang(lang: Lang): void {
  try {
    localStorage.setItem(LANG_KEY, lang)
  } catch {
    // ignore
  }
}

export function buildI18n(lang: Lang, setLang: (lang: Lang) => void, currency = 'EUR'): I18n {
  const t = translations[lang]
  return { lang, setLang, t, f: createFormatters(t.locale, currency) }
}

export const I18nContext = createContext<I18n>(buildI18n('de', () => {}))

export function useI18n(): I18n {
  return useContext(I18nContext)
}

/** Region names are German city names; only the national fallback is translated. */
export function regionLabel(name: string, t: Dict): string {
  return name === 'Deutschland' ? t.germany : name
}
