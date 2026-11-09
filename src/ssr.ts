import { AsyncLocalStorage } from 'node:async_hooks'
import type { I18n } from './core.js'
import type { KeysOf, MessageTree, NamespaceOf, TFunction, TranslateOptions, TranslatorFor, Values } from './internal/types.js'

export type RequestScope<L extends string> = {
  locale: L
  messages: MessageTree
}

/**
 * Request-scoped locale resolution. There is deliberately no module-level
 * `currentLocale`: concurrent requests must never share state.
 *
 * Requires `AsyncLocalStorage`, so this entry is Node.js-only (Node runtime
 * routes, not `runtime = 'edge'`). Edge routes are static or pass `locale`
 * explicitly instead.
 */
export function createI18nRuntime<
  L extends string,
  M extends { readonly [K in L]: MessageTree },
  D extends L,
>(
  i18n: I18n<L, M, D>
) {
  if (typeof AsyncLocalStorage !== 'function') {
    throw new Error('[i18n] createI18nRuntime needs AsyncLocalStorage; it cannot run on edge runtime.')
  }
  const storage = new AsyncLocalStorage<RequestScope<L>>()

  function run<A>(locale: string, fn: () => A): A {
    const resolved = i18n.resolveLocale(locale)
    return storage.run({ locale: resolved, messages: i18n.getMessages(resolved) }, fn)
  }

  function getScope(): RequestScope<L> {
    const scope = storage.getStore()
    if (!scope) {
      throw new Error(
        '[i18n] no request scope. Wrap the request in runtime.run(locale, fn) or pass locale explicitly.'
      )
    }
    return scope
  }

  function getLocale(): L {
    return getScope().locale
  }

  // The scope's dictionary never changes, so a translator can be built once
  // per (locale, namespace) instead of on every `t()` call.
  const translators = new Map<string, unknown>()

  function getTranslations<NS extends NamespaceOf<M[D]> | undefined = undefined>(
    namespace?: NS
  ): TranslatorFor<M[D], NS> {
    const locale = getLocale()
    const key = `${locale}|${namespace ?? ''}`
    let translator = translators.get(key)
    if (translator === undefined) {
      translator = i18n.createTranslator(locale, namespace)
      translators.set(key, translator)
    }
    return translator as TranslatorFor<M[D], NS>
  }

  function t(
    key: Parameters<TFunction<KeysOf<M[D]>>>[0],
    values?: Values,
    options?: TranslateOptions
  ): string {
    // The scope translator types its values per key; this wrapper takes them
    // loose, so widen it once here.
    return (getTranslations() as TFunction)(key, values, options)
  }

  return { i18n, run, getScope, getLocale, getTranslations, t }
}

export type I18nRuntime<
  L extends string,
  M extends { readonly [K in L]: MessageTree },
  D extends L,
> = ReturnType<
  typeof createI18nRuntime<L, M, D>
>

/**
 * Re-exported here so `@yuzhuc/i18n/ssr` keeps its surface, but defined in
 * `./internal/params.js` — that module has no `node:async_hooks`, so importing
 * `next.js` (or a barrel that re-exports it) stays safe for client bundles.
 */
export { assertLocaleParam, resolveLocaleParam } from './internal/params.js'
