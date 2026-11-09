'use client'

import {
  cloneElement,
  createContext,
  createElement,
  Fragment,
  isValidElement,
  useContext,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { buildTranslator, getLocaleDirection, type I18n, type MessagesByLocale } from './core.js'
import { createFormatter } from './format.js'
import type {
  KeysOf,
  MessageTree,
  NamespaceOf,
  TFunction,
  TranslatorFor,
  Widen,
} from './internal/types.js'
import { Trans, type TransProps } from './trans.js'

export type MessageTranslator = ReturnType<typeof buildTranslator>

export type I18nContextValue = {
  locale: string
  dir: 'ltr' | 'rtl'
  messages: MessageTree
  translator: (namespace?: string) => MessageTranslator
}

const I18nContext = createContext<I18nContextValue | null>(null)

/**
 * Both halves of an app must build the provider from the *same* source, or the
 * prerendered HTML and the client will disagree:
 *
 * ```tsx
 * // app/[locale]/layout.tsx — the server renders from the real dictionary
 * <I18nProvider locale={locale} messages={i18n.getMessages(locale)}>
 * ```
 */
export function I18nProvider(props: {
  locale: string
  /** The current locale's dictionary. */
  messages?: MessageTree
  /** Alias of `messages`, for call sites that call the dictionary `dictionary`. */
  dictionary?: MessageTree
  /**
   * The default locale's dictionary, used as a per-key fallback.
   *
   * Pass `i18n.defaultMessages`. Without it the client renders a raw key where
   * the server rendered the fallback translation, and the two sides disagree
   * during hydration — pass it whenever the dictionary can be incomplete.
   */
  defaultMessages?: MessageTree
  dir?: 'ltr' | 'rtl'
  children?: ReactNode
}) {
  const messages = props.messages ?? props.dictionary ?? {}

  // Memoized so a page re-render does not hand every consumer a new context
  // value. `translator` caches per namespace for the same reason.
  const value = useMemo<I18nContextValue>(() => {
    const cache = new Map<string, MessageTranslator>()
    return {
      locale: props.locale,
      dir: props.dir ?? getLocaleDirection(props.locale),
      messages,
      translator: (namespace) => {
        const key = namespace ?? ''
        let translator = cache.get(key)
        if (translator === undefined) {
          translator = buildTranslator(messages, namespace, props.defaultMessages, props.locale)
          cache.set(key, translator)
        }
        return translator
      },
    }
  }, [props.locale, messages, props.defaultMessages, props.dir])

  return createElement(I18nContext.Provider, { value }, props.children)
}

function useI18nContext(): I18nContextValue {
  const context = useContext(I18nContext)
  if (!context) throw new Error('[i18n] useTranslations called outside <I18nProvider>.')
  return context
}

export function useLocale<L extends string = string>(): L {
  return useI18nContext().locale as L
}

/**
 * `useTranslations(i18n)` returns keys of the whole dictionary;
 * `useTranslations(i18n, 'home')` returns keys relative to the `home` namespace.
 * `i18n` is only used for its types, so it is usually a type-only import.
 */
export function useTranslations<
  L extends string,
  M extends { readonly [K in L]: MessageTree },
  D extends L,
  NS extends NamespaceOf<M[D]> | undefined = undefined,
>(i18n: I18n<L, M, D>, namespace?: NS): TranslatorFor<M[D], NS> {
  const context = useI18nContext()
  void i18n
  return context.translator(namespace) as TranslatorFor<M[D], NS>
}

/** `useTranslator()` returns `{ t }`, matching the shape server helpers return. */
export function useTranslator<
  L extends string,
  M extends { readonly [K in L]: MessageTree },
  D extends L,
>(
  i18n: I18n<L, M, D>,
  namespace?: NamespaceOf<M[D]>
): { t: TranslatorFor<M[D], undefined> } {
  return { t: useTranslations(i18n, namespace) as TranslatorFor<M[D], undefined> }
}

/**
 * Date/number formatting in the current locale.
 *
 * ```tsx
 * const fmt = useFormatter({ timeZone: 'Asia/Shanghai' })
 * fmt.date(post.publishedAt)          // stable on server and client
 * ```
 *
 * Pass `timeZone` whenever the same timestamp renders on both sides — without
 * it the server formats in the host's zone and the browser in the visitor's.
 */
export function useFormatter(options: { timeZone?: string } = {}) {
  const locale = useLocale()
  const timeZone = options.timeZone
  return useMemo(() => createFormatter(locale, { timeZone }), [locale, timeZone])
}

/** The raw context: locale, its direction, and the dictionary behind it. */
export function useI18n<L extends string = string>(): {
  locale: L
  dir: 'ltr' | 'rtl'
  dictionary: MessageTree
} {
  const context = useI18nContext()
  return { locale: context.locale as L, dir: context.dir, dictionary: context.messages }
}

/**
 * The raw dictionary. Pass `i18n` to keep the dictionary's type; without it the
 * shape is erased to `MessageTree`.
 */
export function useDictionary<
  L extends string,
  M extends { readonly [K in L]: MessageTree },
  D extends L,
>(i18n: I18n<L, M, D>): Widen<M[D]>
export function useDictionary(): MessageTree
export function useDictionary(): MessageTree {
  return useI18nContext().messages
}

/**
 * Client-side rich text: looks the message up through the provider, so the
 * caller passes a plain key rather than a function. A Server Component cannot
 * hand `t` down to a Client Component, so it renders `Trans` from `./trans`
 * directly instead.
 */
export function TransFromContext<K extends string = string>(
  props: Omit<TransProps<K>, 't'> & { namespace?: string }
): ReactNode {
  const context = useI18nContext()
  return Trans({ ...props, t: context.translator(props.namespace) as TFunction<K> })
}

/**
 * Returns a rich-text renderer bound to the provider's dictionary and, when
 * given, one namespace.
 *
 * ```tsx
 * const trans = useTrans(i18n, 'home')
 * trans('intro', { values: { name } })
 * ```
 */
export function useTrans<
  L extends string,
  M extends { readonly [K in L]: MessageTree },
  D extends L,
>(
  i18n: I18n<L, M, D>,
  namespace?: NamespaceOf<M[D]>
): (
  id: Parameters<TranslatorFor<M[D], undefined>>[0],
  options?: Omit<TransProps, 't' | 'id'>
) => ReactNode {
  const translator = useTranslations(i18n, namespace) as TranslatorFor<M[D], undefined>
  return (id, options) =>
    Trans<string>({
      ...(options as Omit<TransProps<string>, 't' | 'id'>),
      t: translator as TFunction<string>,
      id,
    })
}

export type { MessageTree, KeysOf, NamespaceOf, TranslatorFor, TransProps }


/** The slice of `createLocaleStore` (`@yuzhuc/i18n/render`) this hook needs. */
export type LocaleStoreLike = {
  getLocale(): string
  subscribe(listener: () => void): () => void
  setLocale(locale: string): void
  /** Translator bound to the locale the store currently holds. */
  t: unknown
}

/**
 * Subscribes a component to `createLocaleStore`, so a client-only app can
 * switch locale without routing. The store writes the cookie; this hook only
 * re-renders on change.
 *
 * ```tsx
 * const store = createLocaleStore(i18n)
 * const { locale, t, setLocale } = useLocaleStore(store)
 * ```
 */
export function useLocaleStore<S extends LocaleStoreLike>(store: S): {
  locale: ReturnType<S['getLocale']>
  t: S['t']
  setLocale: (locale: string) => void
} {
  const locale = useSyncExternalStore(store.subscribe, store.getLocale, store.getLocale)
  // The store's own return type is narrower than `string`; the snapshot is it.
  return { locale: locale as ReturnType<S['getLocale']>, t: store.t, setLocale: store.setLocale }
}
