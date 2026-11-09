/**
 * Locale tag handling: normalization, direction, and picking a declared locale
 * out of an arbitrary input. Everything here is pure and locale-table-free apart
 * from the RTL list.
 */

/** 'zh-CN' / 'zh_cn' / 'ZH-CN' all normalize to 'zh-cn'. */
export function normalizeLocaleTag(value: string): string {
  return value.trim().replace(/_/g, '-').toLowerCase()
}

/** Languages written right to left. */
export const rtlLocales = [
  'ar',
  'arc',
  'ckb',
  'dv',
  'fa',
  'he',
  'ku',
  'ps',
  'sd',
  'ug',
  'ur',
  'yi',
] as const

export type RTLLocale = (typeof rtlLocales)[number]

/**
 * The list decides first, so the answer never depends on which ICU version a
 * runtime ships. Anything it does not cover asks the platform: `textInfo` knows
 * scripts added to CLDR after this list was written (N'Ko, Kashmiri, …), and a
 * runtime without it simply answers `false`.
 */
export function isRTL(locale: string): boolean {
  const language = normalizeLocaleTag(locale).split('-')[0]
  if ((rtlLocales as readonly string[]).includes(language)) return true
  try {
    const info = (new Intl.Locale(locale) as { textInfo?: { direction?: string } }).textInfo
    return info?.direction === 'rtl'
  } catch {
    return false
  }
}

export function getLocaleDirection(locale: string): 'ltr' | 'rtl' {
  return isRTL(locale) ? 'rtl' : 'ltr'
}

/**
 * Exact (normalized) match first, then the base language, then the default.
 * `zh-CN` finds a declared `zh`; an undeclared `fr` falls back rather than
 * throwing, because locale input often comes from a browser or a URL.
 */
export function makeLocaleResolver<L extends string>(
  locales: readonly L[],
  defaultLocale: L
): (value?: string | null) => L {
  return (value) => {
    if (value == null) return defaultLocale
    const wanted = normalizeLocaleTag(value)
    const exact = locales.find((locale) => normalizeLocaleTag(locale) === wanted)
    if (exact !== undefined) return exact
    const language = wanted.split('-')[0]
    const byLanguage = locales.find((locale) => normalizeLocaleTag(locale).split('-')[0] === language)
    return byLanguage ?? defaultLocale
  }
}
