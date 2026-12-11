/**
 * Render-mode helpers, independent of any framework.
 *
 * SSG and ISR need the same three things — the locale list as route params, the
 * URLs to prerender, and a way to reject a URL that was never built — and every
 * framework spells them differently. This module gives them one shape, so Next
 * (`generateStaticParams`), Nuxt (`nitro.prerender.routes`) and a hand-written
 * export script all read from the same source.
 *
 * SSR keeps its own entry (`@yuzhuc/i18n/ssr`) because request scoping needs
 * `node:async_hooks`, which must not reach a browser bundle. CSR's store
 * (`createLocaleStore`) lives in this file, since it needs no server APIs.
 *
 * ```ts
 * const plan = createRenderPlan(i18n, 'ssg', { paths: ['/dashboard'], landingPath: '/dashboard' })
 * plan.params       // [{ locale: 'en' }, { locale: 'zh' }]
 * plan.routes       // ['/en/dashboard', '/zh/dashboard']
 * plan.dynamicParams // false
 * ```
 */
import type { I18n } from './core.js'
import type {
  MessageTree,
  TranslateOptions,
  TranslatorFor,
  Values,
} from './internal/types.js'
import {
  LOCALE_COOKIE,
  negotiateLocale,
  normalizeLanding,
  readLocaleCookie,
  withBasePath,
  withTrailingSlash,
  writeLocaleCookie,
  type RedirectOptions,
  type TrailingSlash,
} from './routing.js'

export type RenderMode = 'ssg' | 'isr' | 'ssr' | 'csr' | 'ppr'

export type RenderOptions = {
  /** Route segment name. Defaults to `'locale'`. */
  param?: string
  /** Routes to prerender, without a locale prefix. Defaults to `['/']`. */
  paths?: readonly string[]
  /** Where a bare locale root should land, e.g. `/dashboard`. */
  landingPath?: string
  /** Match `trailingSlash` in the app's config. */
  trailingSlash?: TrailingSlash
  /**
   * `as-needed` serves the default locale without a prefix, so its routes are
   * bare paths. The app serves them through an optional locale segment, whose
   * params need one entry without a locale (e.g. `{}`) that the app adds itself.
   */
  strategy?: RedirectOptions['strategy']
  /**
   * Sub-path deployment (`basePath: '/docs'`). Routes are listed under it:
   * `/docs/en/dashboard`. Params are unaffected: segments never see the base.
   */
  basePath?: string
}

export type RenderPlan<L extends string, Mode extends RenderMode = RenderMode> = {
  mode: Mode
  /**
   * `generateStaticParams` output. Empty for SSR and CSR, which render on demand.
   */
  params: Array<Record<string, string>>
  /**
   * Every locale-prefixed URL for the configured paths. Empty for SSR and CSR.
   * Feed it to Nuxt's `nitro.prerender.routes` or a static export script.
   */
  routes: string[]
  /** Next's `dynamicParams`: ISR renders unlisted URLs, everything else 404s. */
  dynamicParams: Mode extends 'isr' ? true : false
  /**
   * The declared locale for a URL segment. `null` means "not built" — the
   * caller decides whether that is a 404 (SSG) or a redirect (SSR/CSR, where it
   * falls back to `resolveLocale` instead).
   */
  resolveLocale: (raw: string | null | undefined) => L | null
}

/** `{ [param]: locale }` for every declared locale. */
export function localeParams<
  L extends string,
  M extends { readonly [K in L]: MessageTree },
  D extends L = L,
>(i18n: I18n<L, M, D>, options: { param?: string } = {}): Array<Record<string, string>> {
  const param = options.param ?? 'locale'
  return i18n.locales.map((locale) => ({ [param]: locale }))
}

/**
 * Every locale-prefixed URL for these routes, in locale-major order.
 *
 * ```ts
 * localeRoutes(i18n, ['/', '/about'], { landingPath: '/dashboard' })
 * // ['/en/dashboard', '/en/about', '/zh/dashboard', '/zh/about']
 * ```
 */
export function localeRoutes<
  L extends string,
  M extends { readonly [K in L]: MessageTree },
  D extends L = L,
>(i18n: I18n<L, M, D>, paths: readonly string[], options: RenderOptions = {}): string[] {
  const landing = options.landingPath === undefined ? '' : normalizeLanding(options.landingPath)
  const routes: string[] = []

  const bareDefault = options.strategy === 'as-needed'
  for (const locale of i18n.locales) {
    for (const path of paths) {
      const suffix = path === '/' ? landing : normalizeLanding(path)
      // Under `as-needed` the default locale lives at bare paths; listing it
      // prefixed would prerender URLs that only redirect.
      const route =
        bareDefault && locale === i18n.defaultLocale
          ? suffix === '' ? '/' : suffix
          : `/${locale}${suffix}`
      routes.push(withTrailingSlash(withBasePath(route, options.basePath), options.trailingSlash))
    }
  }

  return routes
}

/**
 * The declared locale behind a URL segment, or `null` when the segment is not
 * one of ours. Unlike `i18n.resolveLocale` this does not fall back: on a
 * prerendered site an unknown prefix means the page was never built.
 */
export function staticLocale<
  L extends string,
  M extends { readonly [K in L]: MessageTree },
  D extends L = L,
>(i18n: I18n<L, M, D>, raw: string | null | undefined): L | null {
  return raw != null && i18n.hasLocale(raw) ? raw : null
}

/** Everything a prerender pass needs for one mode. */
export type BounceHtmlOptions = {
  /** `<html lang>`. Defaults to the target's locale prefix, if it has one. */
  lang?: string
  /** Seconds before the refresh fires. Defaults to 0. */
  delay?: number
}

/**
 * A bounce page for a URL with no content of its own: the `/` root of a
 * static export, or a locale root (`/zh`) that only redirects to a landing
 * page. Meta refresh plus a scripted replace (which keeps the query), a
 * canonical, and `noindex`, so crawlers follow it without indexing it:
 *
 * ```ts
 * // scripts/prerender.ts
 * writeFileSync('out/zh/index.html', bounceHtml('/zh/dashboard'))
 * ```
 */
export function bounceHtml(target: string, options: BounceHtmlOptions = {}): string {
  const safe = target.replace(/"/g, '&quot;')
  const lang = (options.lang ?? target.split('/')[1] ?? '').replace(/"/g, '&quot;')
  const delay = options.delay ?? 0
  return [
    '<!DOCTYPE html>',
    `<html lang="${lang}">`,
    '<head>',
    '<meta charset="UTF-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    '<meta name="robots" content="noindex" />',
    `<meta http-equiv="refresh" content="${delay};url=${safe}" />`,
    `<link rel="canonical" href="${safe}" />`,
    `<title>${safe}</title>`,
    '</head>',
    `<body><a href="${safe}">${safe}</a></body>`,
    '</html>',
    '',
  ].join('\n')
}
export function createRenderPlan<
  L extends string,
  M extends { readonly [K in L]: MessageTree },
  D extends L = L,
  Mode extends RenderMode = RenderMode,
>(i18n: I18n<L, M, D>, mode: Mode, options: RenderOptions = {}): RenderPlan<L, Mode> {
  const prerendered = mode === 'ssg' || mode === 'isr' || mode === 'ppr'

  return {
    mode,
    dynamicParams: (mode === 'isr') as RenderPlan<L, Mode>['dynamicParams'],
    params: prerendered ? localeParams(i18n, options) : [],
    routes: prerendered ? localeRoutes(i18n, options.paths ?? ['/'], options) : [],
    resolveLocale: prerendered
      ? (raw) => staticLocale(i18n, raw)
      : (raw) => i18n.resolveLocale(raw),
  }
}

// --- per-mode plans ------------------------------------------------------
// One file, one implementation: the modes differ only in what the caller does
// with the plan. SSR keeps its own entry (`/ssr`) because request scoping needs
// `node:async_hooks`, which must never reach a browser bundle.

export type SsgPlan<L extends string> = RenderPlan<L, 'ssg'>

/** Static generation: prerender everything, unknown locales have no page. */
export function createSsgPlan<
  L extends string,
  M extends { readonly [K in L]: MessageTree },
  D extends L = L,
>(i18n: I18n<L, M, D>, options: RenderOptions = {}): SsgPlan<L> {
  return createRenderPlan(i18n, 'ssg', options)
}

export type IsrPlan<L extends string> = RenderPlan<L, 'isr'>

/**
 * Incremental regeneration: same pages as SSG, but an unlisted URL is rendered
 * on demand and then cached. Guard it with `staticLocale`, or `/fr` caches the
 * default locale's page under a French URL.
 */
export function createIsrPlan<
  L extends string,
  M extends { readonly [K in L]: MessageTree },
  D extends L = L,
>(i18n: I18n<L, M, D>, options: RenderOptions = {}): IsrPlan<L> {
  return createRenderPlan(i18n, 'isr', options)
}

export type PprPlan<L extends string> = RenderPlan<L, 'ppr'>

/**
 * Partial prerendering: the shell is built per locale, the holes stream later.
 * The locale must come from the route segment — a hole that reads `headers()`
 * turns the shell dynamic.
 */
export function createPprPlan<
  L extends string,
  M extends { readonly [K in L]: MessageTree },
  D extends L = L,
>(i18n: I18n<L, M, D>, options: RenderOptions = {}): PprPlan<L> {
  return createRenderPlan(i18n, 'ppr', options)
}

// --- client-side state ---------------------------------------------------

type LooseTranslator = (key: string, values?: Values, options?: TranslateOptions) => string

export type LocaleStoreOptions = {
  /** Locale to start from. Wins over the stored preference. */
  locale?: string
  /** Cookie name; defaults to `NEXT_LOCALE`. */
  cookie?: string
  /** Write the choice back to the cookie. Defaults to true. */
  persist?: boolean
  /**
   * Negotiate the starting locale from the browser's languages when no
   * explicit locale or stored choice exists. Client-only.
   */
  detect?: boolean
}

/**
 * Client-side locale state for a pure CSR app — no framework involved. Reads
 * the stored preference, keeps the current locale, and notifies subscribers, so
 * React's `useSyncExternalStore` and Vue's `shallowRef` can both sit on it:
 *
 * ```ts
 * const store = createLocaleStore(i18n)
 * const locale = useSyncExternalStore(store.subscribe, store.getLocale, store.getLocale)
 * ```
 */
/** `navigator.languages` as an Accept-Language header, on the client only. */
// Same three lines as vue.ts: this module stays framework-free.
function browserLanguages(): string | null {
  if (typeof navigator === 'undefined') return null
  return navigator.languages.length > 0 ? navigator.languages.join(',') : navigator.language
}

export function createLocaleStore<
  L extends string,
  M extends { readonly [K in L]: MessageTree },
  D extends L,
>(i18n: I18n<L, M, D>, options: LocaleStoreOptions = {}) {
  const cookie = options.cookie ?? LOCALE_COOKIE
  const stored =
    options.locale ??
    (typeof document === 'undefined' ? undefined : readLocaleCookie(document.cookie, cookie))
  const detected = stored ?? (options.detect === true ? negotiateLocale(i18n, browserLanguages()) : undefined)

  let current = i18n.resolveLocale(detected)
  const listeners = new Set<() => void>()

  function setLocale(locale: string): void {
    const resolved = i18n.resolveLocale(locale)
    if (resolved === current) return
    current = resolved
    if (options.persist !== false) writeLocaleCookie(resolved, { name: cookie })
    for (const listener of listeners) listener()
  }

  return {
    getLocale: (): L => current,
    setLocale,
    /** Returns an unsubscribe function, which is what useSyncExternalStore wants. */
    subscribe(listener: () => void): () => void {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    t: ((key: string, values?: Values, translateOptions?: TranslateOptions) => {
      const translate = i18n.createTranslator(current) as unknown as LooseTranslator
      return translate(key, values, translateOptions)
    }) as TranslatorFor<M[D], undefined>,
  }
}

export type LocaleStore<
  L extends string,
  M extends { readonly [K in L]: MessageTree },
  D extends L,
> = ReturnType<typeof createLocaleStore<L, M, D>>
