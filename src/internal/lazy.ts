import type {
  DictionaryParity,
  LazyI18n,
  LocaleLabel,
  MessageReport,
  MessageTree,
  MissingKeyInfo,
  PlaceholderMismatch,
  TranslatorFor,
  Widen,
} from './types.js'
import { makeLocaleResolver } from './locale.js'
import {
  checkDictionaries,
  isMessageTree,
  missingKeysIn,
  placeholderMismatches,
  resolveMessage,
} from './dictionary.js'
import { buildTranslator } from './translator.js'
import { deepFreeze } from './createI18n.js'

/**
 * Declares locales whose dictionaries load on demand.
 *
 * `L` is every declared locale, `M` the dictionaries available up front: the
 * default locale's plus whichever others ship with the bundle. A declared
 * locale with no entry in `messages` is lazy: reading it before
 * `registerMessages` throws an actionable error instead of rendering the key.
 *
 * Key types come from `M[D]`, the default dictionary, exactly like
 * `defineI18n`. Locales registered later are checked at runtime (dev warnings)
 * and by `yuc-i18n check` in CI.
 */
export function defineLazyI18n<
  const L extends string,
  const M extends { readonly [K in string]: MessageTree },
  const D extends Extract<keyof M, string> & L,
>(
  config: {
    locales: readonly L[]
    defaultLocale: D
    messages: M
    /** Optional display names for a language picker. */
    displayNames?: Partial<Record<L, LocaleLabel>>
    /**
     * Called once per missing key per translator. A key that falls back to the
     * default locale is not reported: only keys missing everywhere are missing.
     */
    onMissing?: (info: MissingKeyInfo) => void
  } & DictionaryParity<M, D>,
): LazyI18n<L, M, D> {
  const { locales, defaultLocale, messages } = config

  if (!locales.includes(defaultLocale)) {
    throw new Error(`[i18n] defaultLocale "${defaultLocale}" is not listed in locales.`)
  }
  // The container stays unfrozen: `registerMessages` adds locales to it later.
  // Each dictionary is frozen on arrival instead.
  const loaded = messages as Record<string, MessageTree | undefined>
  if (loaded[defaultLocale] === undefined) {
    throw new Error(`[i18n] no messages provided for the default locale "${defaultLocale}".`)
  }
  for (const locale of locales) {
    const dict = loaded[locale]
    if (dict === undefined) continue
    if (isMessageTree(dict) === false) {
      throw new Error(`[i18n] messages for "${locale}" is not a dictionary of strings.`)
    }
    deepFreeze(dict)
  }

  const fallbackMessages = loaded[defaultLocale] as MessageTree
  const resolveLocale = makeLocaleResolver<L>(locales, defaultLocale)

  const hasLocale = (value: string): value is L => locales.includes(value as L)

  const isLoaded = (locale: string): boolean => loaded[locale] !== undefined

  const need = (locale: string): MessageTree => {
    const dict = loaded[locale]
    if (dict === undefined) {
      throw new Error(
        `[i18n] "${locale}" is not loaded yet; call registerMessages("${locale}", messages) first.`,
      )
    }
    return dict
  }

  const rawMessages = (locale: string): MessageTree => need(resolveLocale(locale))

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
    checkDictionaries(locales, defaultLocale, messageReport, placeholderReport, isLoaded)
  }

  const getLocaleLabel = (locale: string): LocaleLabel => {
    const resolved = resolveLocale(locale)
    return config.displayNames?.[resolved] ?? { native: resolved, english: resolved }
  }

  const getLocaleName = (locale: string): string => {
    const resolved = resolveLocale(locale)
    return config.displayNames?.[resolved]?.english ?? resolved
  }

  // Same cache as `defineI18n`: same locale + namespace, same closure, and
  // the per-key template cache inside comes along for free. Registering (or
  // re-registering, under HMR) a locale drops that locale's entries.
  const translators = new Map<string, Map<string, unknown>>()

  function createTranslatorFor<NS extends string | undefined = undefined>(
    locale: L,
    namespace?: NS,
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
        resolveLocale(locale),
        config.onMissing,
      )
      perLocale.set(ns, translator)
    }
    return translator as TranslatorFor<M[D], NS>
  }

  function registerMessages(locale: L, dict: MessageTree): void {
    if (!locales.includes(locale)) {
      throw new Error(`[i18n] "${locale}" is not a declared locale.`)
    }
    if (!isMessageTree(dict)) {
      throw new Error(`[i18n] messages for "${locale}" is not a dictionary of strings.`)
    }
    deepFreeze(dict)
    loaded[locale] = dict
    translators.delete(locale)
    // The default locale is the drift reference, so there is nothing to check
    // when it is the one being registered.
    if ((locale as string) === defaultLocale) return
    if (typeof process === 'undefined' || process.env.NODE_ENV !== 'development') return
    const missing = missingKeysIn(fallbackMessages, dict)
    if (missing.length > 0) {
      console.warn(`[i18n] Missing keys in "${locale}": ${missing.join(', ')}`)
    }
    const surplus = missingKeysIn(dict, fallbackMessages)
    if (surplus.length > 0) {
      console.warn(`[i18n] Keys in "${locale}" are absent from "${defaultLocale}": ${surplus.join(', ')}`)
    }
    for (const { key, missing: gone, surplus: extra } of placeholderMismatches(fallbackMessages, dict)) {
      const parts = [
        gone.length === 0 ? '' : `missing ${gone.map((name) => `{${name}}`).join(', ')}`,
        extra.length === 0 ? '' : `unexpected ${extra.map((name) => `{${name}}`).join(', ')}`,
      ].filter((part) => part !== '')
      console.warn(`[i18n] "${key}" in "${locale}" does not match "${defaultLocale}": ${parts.join('; ')}`)
    }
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
    isLoaded,
    registerMessages,
  } as unknown as LazyI18n<L, M, D>
}

/**
 * Loads locale dictionaries on demand and registers them, so the app stops
 * hand-writing the dynamic-import dance. Concurrent loads of the same locale
 * share one import; an already-loaded locale resolves without touching the
 * importer; a failed load can be retried. Accepts both a bare dictionary and
 * an `import()` namespace (its `default` is used).
 *
 * ```ts
 * const loadLocale = createLocaleLoader(i18n, (locale) => import(`./dictionaries/${locale}.json`))
 * await loadLocale('zh')
 * ```
 */
/**
 * `import()` hands over a namespace; a hand-written importer may hand over
 * the dictionary itself. A namespace holds nothing but `default`, so that
 * shape unwraps, and everything else passes through to `registerMessages`,
 * which validates it.
 */
function unwrapModule(mod: MessageTree | { default: MessageTree }): MessageTree {
  if (Object.keys(mod).length === 1) {
    const only = (mod as { default?: unknown }).default
    if (only !== undefined && isMessageTree(only)) return only
  }
  return mod as MessageTree
}

export function createLocaleLoader<L extends string>(
  i18n: {
    isLoaded(locale: string): boolean
    registerMessages(locale: L, messages: MessageTree): void
  },
  importer: (locale: L) => Promise<MessageTree | { default: MessageTree }>
): (locale: L) => Promise<L> {
  const flying = new Map<L, Promise<L>>()

  return (locale: L): Promise<L> => {
    if (i18n.isLoaded(locale)) return Promise.resolve(locale)
    let pending = flying.get(locale)
    if (pending === undefined) {
      pending = importer(locale).then(
        (mod) => {
          flying.delete(locale)
          i18n.registerMessages(locale, unwrapModule(mod))
          return locale
        },
        (error: unknown) => {
          flying.delete(locale)
          throw error
        }
      )
      flying.set(locale, pending)
    }
    return pending
  }
}

export type LocaleSwitchState<L extends string> = {
  /** The current locale: still the old one while a switch is loading. */
  locale: L
  isLoading: boolean
}

export type LocaleSwitch<L extends string> = {
  /** The current state; the reference only changes on transition. */
  getState(): LocaleSwitchState<L>
  /** Returns an unsubscribe function, which is what `useSyncExternalStore` wants. */
  subscribe(listener: () => void): () => void
  /**
   * Switches locale, awaiting the load. Resolves false when a newer switch
   * started meanwhile (latest wins); rethrows a load failure after resetting
   * `isLoading`, so the UI never sticks on a spinner.
   */
  switchLocale(locale: L): Promise<boolean>
}

/**
 * Async locale transitions with latest-wins: rapid switches resolve in order
 * and only the newest applies, so the UI can never land on a stale locale.
 * The `locale` state flips only after the load, so bindings derive their
 * messages from it directly instead of juggling two pieces of state.
 */
export function createLocaleSwitch<L extends string>(options: {
  /** Must already be loaded; the switch starts here. */
  initialLocale: L
  loadLocale: (locale: L) => Promise<L>
}): LocaleSwitch<L> {
  let state: LocaleSwitchState<L> = { locale: options.initialLocale, isLoading: false }
  const listeners = new Set<() => void>()
  let token = 0

  function setState(next: LocaleSwitchState<L>): void {
    state = next
    for (const listener of listeners) listener()
  }

  async function switchLocale(target: L): Promise<boolean> {
    const mine = ++token
    // Same locale: nothing to transition to, but still ensure it is loaded.
    if (target === state.locale) {
      await options.loadLocale(target)
      return true
    }
    setState({ locale: state.locale, isLoading: true })
    let loaded: L
    try {
      loaded = await options.loadLocale(target)
    } catch (error) {
      if (mine === token) setState({ locale: state.locale, isLoading: false })
      throw error
    }
    if (mine !== token) return false
    setState({ locale: loaded, isLoading: false })
    return true
  }

  return {
    getState: () => state,
    subscribe(listener: () => void): () => void {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    switchLocale,
  }
}
