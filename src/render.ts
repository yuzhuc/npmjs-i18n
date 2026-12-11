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
  normalizeBasePath,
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

export type RootRedirectScriptOptions = {
  /** Where a bare locale root should land, e.g. `/dashboard`. */
  landingPath?: string
  /** Cookie that stores the visitor's choice. Defaults to `NEXT_LOCALE`. */
  cookie?: string
  /**
   * `as-needed` serves the default locale without a prefix, so its target is
   * the bare landing path.
   */
  strategy?: RedirectOptions['strategy']
  /** Path prefix the app is served under, e.g. `/docs`. */
  basePath?: string
}

/**
 * A blocking script for the `/` shell of a static export: cookie, then
 * browser languages, then the default locale, `location.replace` before
 * first paint. Render it ahead of any visible content, keep the link for
 * no-JS, and visitors never see the shell:
 *
 * ```tsx
 * // Next.js: a server component, no client JS needed.
 * <script dangerouslySetInnerHTML={{ __html: rootRedirectScript(i18n, { landingPath }) }} />
 * ```
 *
 * ```ts
 * // Nuxt: useHead renders it into <head> by default.
 * useHead({ script: [{ innerHTML: rootRedirectScript(i18n, { landingPath }) }] })
 * ```
 *
 * The matching is prefix-only (exact tag, then the first same-language
 * locale): enough for a fast path, while the hydrated page keeps full
 * `planLocaleRedirect` semantics for exotic tags. Needs `unsafe-inline` for
 * scripts; without it nothing runs and the link is the way through. Safe to
 * inline: every interpolated value escapes `<`, so no config value can
 * break out of the script element. Targets are slashless.
 */
export function rootRedirectScript(
  input: { readonly locales: readonly string[]; readonly defaultLocale: string },
  options: RootRedirectScriptOptions = {}
): string {
  // JSON first (quoting), then `<` (no `</script>` breakout via config values).
  const json = (value: string): string => JSON.stringify(value).replace(/</g, '\\u003c')
  const landing = options.landingPath === undefined ? '' : normalizeLanding(options.landingPath)
  const base = normalizeBasePath(options.basePath)
  const head =
    'var L=[' + input.locales.map(json).join(',') + '],' +
    'D=' + json(input.defaultLocale) + ',' +
    'P=' + json(landing) + ',' +
    'C=' + json(options.cookie ?? LOCALE_COOKIE) + ',' +
    'B=' + json(base) + ',' +
    'A=' + (options.strategy === 'as-needed' ? 'true' : 'false') + ';'
  return (
    'try{(function(){' +
    head +
    'function nn(s){return String(s).toLowerCase().replace(/_/g,"-")}' +
    'function ex(v){v=nn(v);for(var i=0;i<L.length;i++){if(nn(L[i])===v)return L[i]}return null}' +
    'function px(v){var b=nn(v).split("-")[0];for(var j=0;j<L.length;j++){if(nn(L[j]).split("-")[0]===b)return L[j]}return null}' +
    'var ck=null,parts=document.cookie.split(";");' +
    'for(var p=0;p<parts.length;p++){' +
    'var e=parts[p].indexOf("=");if(e<0){continue}' +
    'if(parts[p].slice(0,e).trim()!==C){continue}' +
    'var v=parts[p].slice(e+1).trim();' +
    'try{ck=decodeURIComponent(v)}catch(x){ck=v}break}' +
    'var loc=ck?(ex(ck)||px(ck)):null;' +
    'if(!loc){var ls=(navigator.languages&&navigator.languages.length)?navigator.languages:[navigator.language||""];' +
    'for(var k=0;k<ls.length&&!loc;k++){var t=ls[k]||"";if(!t){continue}' +
    'loc=ex(t)||px(t)}}' +
    'if(!loc){loc=D}' +
    'var path=(A&&loc===D)?(P||"/"):("/"+loc+P);' +
    'var tgt=(path==="/")?(B||"/"):(B+path);' +
    'location.replace(tgt+location.search)' +
    '})()}catch(e){}'
  )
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
// Same gate as vue.ts, kept local so this module stays framework-free:
// Node 21+ has a navigator with the server OS locale, so `window`
// (absent there) is the real client signal, not `navigator`.
function browserLanguages(): string | null {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return null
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
