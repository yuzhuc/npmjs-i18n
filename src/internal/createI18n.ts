import type {
  DictionaryParity,
  I18nConfig,
  I18n,
  LocaleLabel,
  LocaleParams,
  MessageReport,
  MessageTree,
  PlaceholderMismatch,
  TranslatorFor,
  Widen,
} from './types.js'
import { makeLocaleResolver } from './locale.js'
import { missingKeysIn, placeholderMismatches, resolveMessage } from './dictionary.js'
import { buildTranslator } from './translator.js'

/**
 * Declares locales and dictionaries.
 *
 * `M` is the map of dictionaries and `D` the **default** locale. Key types come
 * from `M[D]`: indexing the whole union would distribute `KeysOf` over every
 * dictionary and admit keys that exist only in another locale.
 */
export function defineI18n<
  const M extends { readonly [K in string]: MessageTree },
  const D extends keyof M & string = keyof M & string,
>(config: I18nConfig<M, D> & DictionaryParity<M, D>): I18n<keyof M & string, M, D> {
  type Locale = keyof M & string
  const { locales, defaultLocale, messages } = config

  if (!locales.includes(defaultLocale)) {
    throw new Error(`[i18n] defaultLocale "${defaultLocale}" is not listed in locales.`)
  }
  for (const locale of locales) {
    if (messages[locale] === undefined) {
      throw new Error(`[i18n] no messages provided for locale "${locale}".`)
    }
  }

  // Every cache in this package is keyed on message strings and assumes the
  // dictionary never changes. Freezing makes that a guarantee instead of a
  // comment: a mutation throws here, not as stale text somewhere else.
  for (const locale of locales) deepFreeze(messages[locale])
  Object.freeze(messages)

  const fallbackMessages = messages[defaultLocale]
  const resolveLocale = makeLocaleResolver<Locale>(locales, defaultLocale)

  const hasLocale = (value: string): value is Locale => locales.includes(value as Locale)

  // The raw lookup keeps its loose type for the identity comparison below;
  // `getMessages` is the public, widened view.
  const rawMessages = (locale: string): MessageTree => messages[resolveLocale(locale)]

  const getMessages = (locale: string): Widen<M[D]> => rawMessages(locale) as unknown as Widen<M[D]>

  const hasKey = (locale: string, key: string): boolean =>
    resolveMessage(rawMessages(resolveLocale(locale)), key) !== undefined

  const missingKeys = (locale: string): string[] => missingKeysIn(fallbackMessages, getMessages(locale))

  const surplusKeys = (locale: string): string[] => missingKeysIn(getMessages(locale), fallbackMessages)

  const messageReport = (locale: string): MessageReport => ({
    missing: missingKeys(locale),
    surplus: surplusKeys(locale),
  })

  const placeholderReport = (locale: string): PlaceholderMismatch[] =>
    placeholderMismatches(fallbackMessages, getMessages(locale))

  function checkMessages(): void {
    if (typeof process === 'undefined' || process.env.NODE_ENV !== 'development') return
    for (const locale of locales) {
      // The default locale is the reference; reporting it against itself would
      // always be empty and would hide a genuinely empty dictionary.
      if (locale === defaultLocale) continue
      const { missing, surplus } = messageReport(locale)
      if (missing.length > 0) {
        console.warn(`[i18n] Missing keys in "${locale}": ${missing.join(', ')}`)
      }
      if (surplus.length > 0) {
        console.warn(`[i18n] Keys in "${locale}" are absent from "${defaultLocale}": ${surplus.join(', ')}`)
      }
      for (const { key, missing: gone, surplus: extra } of placeholderReport(locale)) {
        const parts = [
          gone.length === 0 ? '' : `missing ${gone.map((name) => `{${name}}`).join(', ')}`,
          extra.length === 0 ? '' : `unexpected ${extra.map((name) => `{${name}}`).join(', ')}`,
        ].filter((part) => part !== '')
        console.warn(`[i18n] "${key}" in "${locale}" does not match "${defaultLocale}": ${parts.join('; ')}`)
      }
    }
  }

  const getLocaleLabel = (locale: string): LocaleLabel => {
    const resolved = resolveLocale(locale)
    return config.displayNames?.[resolved] ?? { native: resolved, english: resolved }
  }

  const getLocaleName = (locale: string): string => {
    const resolved = resolveLocale(locale)
    return config.displayNames?.[resolved]?.english ?? resolved
  }

  // A page builds a translator per component, and the work is pure: same
  // locale + namespace, same closure. Sharing them also shares the per-key
  // template cache each translator keeps internally.
  const translators = new Map<string, Map<string, unknown>>()

  function createTranslatorFor<NS extends string | undefined = undefined>(
    locale: Locale,
    namespace?: NS
  ): TranslatorFor<M[D], NS> {
    const ns = namespace ?? ''
    let perLocale = translators.get(locale)
    if (perLocale === undefined) {
      perLocale = new Map()
      translators.set(locale, perLocale)
    }

    let translator = perLocale.get(ns)
    if (translator === undefined) {
      const current = rawMessages(locale)
      translator = buildTranslator(
        current,
        namespace,
        current === fallbackMessages ? undefined : fallbackMessages,
        resolveLocale(locale)
      )
      perLocale.set(ns, translator)
    }
    return translator as TranslatorFor<M[D], NS>
  }

  return {
    locales,
    defaultLocale,
    defaultMessages: fallbackMessages,
    messages,
    hasLocale,
    resolveLocale,
    getMessages,
    hasKey,
    missingKeys,
    surplusKeys,
    messageReport,
    placeholderReport,
    checkMessages,
    getLocaleLabel,
    getLocaleName,
    createTranslator: createTranslatorFor,
  }
}

function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value
  Object.freeze(value)
  for (const key of Object.keys(value)) deepFreeze((value as Record<string, unknown>)[key])
  return value
}

export type { LocaleParams }
