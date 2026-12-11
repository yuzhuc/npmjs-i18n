import type { I18n } from './core.js'
import type { MessageTree } from './internal/types.js'
import { resolveLocaleParam } from './internal/params.js'
import { localeParams } from './render.js'
import {
  LOCALE_COOKIE,
  negotiateLocale,
  normalizeLocalePath,
  planDomainRedirect,
  planLocaleRedirect,
  readLocaleCookie,
  serializeLocaleCookie,
  stripBasePath,
  stripLocale,
  type LocaleDomain,
  type RedirectOptions,
} from './routing.js'
import type { TranslatorFor, Widen } from './internal/types.js'
import {
  buildPageMetadata,
  type DomainSeoOptions,
  type HreflangMap,
  type OgLocaleMap,
  type PageMetadataInput,
  type TrailingSlash,
} from './seo.js'

/** `params` as Next.js hands it to a layout: `{ language: string }`, possibly a Promise. */
export type NextParams =
  | Promise<Record<string, string | string[]>>
  | Record<string, string | string[]>

export type ParamOptions = {
  /** Route segment name. Defaults to `'locale'`; use `'language'` for `app/[language]/…`. */
  param?: string
}

/**
 * Builds the `generateStaticParams` implementation for the root segment.
 *
 * ```ts
 * // app/[language]/layout.tsx
 * export const generateStaticParams = i18nStaticParams(i18n, { param: 'language' })
 * ```
 */
export function i18nStaticParams<
  L extends string,
  M extends { readonly [K in L]: MessageTree },
  D extends L,
>(
  i18n: I18n<L, M, D>,
  options: ParamOptions = {}
): () => Array<Record<string, L>> {
  // Same source as `createRenderPlan('ssg')` in /render, so the two agree.
  return () => localeParams(i18n, options) as Array<Record<string, L>>
}

/**
 * Everything a server component needs, keyed off the default locale's shape:
 * the resolved locale, a `t()` bound to it, and the raw dictionary.
 *
 * ```ts
 * const { t, locale, dictionary } = await getI18n(params, i18n)
 * ```
 */
export async function getI18n<
  L extends string,
  M extends { readonly [K in L]: MessageTree },
  D extends L,
>(
  params: NextParams,
  i18n: I18n<L, M, D>,
  options: ParamOptions = {}
): Promise<{
  locale: L
  // `ReturnType<…['createTranslator']>` would lose the generic namespace
  // parameter and collapse to `never`, so spell the root-level translator out.
  t: TranslatorFor<M[D], undefined>
  /** The current locale's dictionary. */
  dictionary: Widen<M[D]>
}> {
  const raw = await resolveLocaleParam(params, options.param ?? 'locale')
  const locale = i18n.resolveLocale(raw)
  const dictionary = i18n.getMessages(locale)
  return {
    locale,
    t: i18n.createTranslator(locale),
    dictionary,
  }
}

/** Just the resolved locale, for layouts that only need `<html lang>`. */
export async function getI18nLocale<
  L extends string,
  M extends { readonly [K in L]: MessageTree },
  D extends L,
>(
  params: NextParams,
  i18n: I18n<L, M, D>,
  options: ParamOptions = {}
): Promise<L> {
  return i18n.resolveLocale(await resolveLocaleParam(params, options.param ?? 'locale'))
}

/** The locale in `params`, or `null` when it is not declared. */
export async function getI18nLocaleOrNull<
  L extends string,
  M extends { readonly [K in L]: MessageTree },
  D extends L,
>(
  params: NextParams,
  i18n: I18n<L, M, D>,
  options: ParamOptions = {}
): Promise<L | null> {
  const raw = await resolveLocaleParam(params, options.param ?? 'locale')
  return i18n.hasLocale(raw) ? raw : null
}

/**
 * Why callers should check `getI18nLocaleOrNull` before `getI18n`:
 *
 * `resolveLocale` falls back on purpose — locale input often comes from a
 * browser or a URL, and a default beats a crash. In a route that fallback is a
 * trap: with Cache Components a URL missing from `generateStaticParams` is
 * rendered on demand and **stored in the ISR cache**, so `/fr` would serve the
 * default locale's content, cached under a URL that claims to be French.
 *
 * ```ts
 * const locale = await getI18nLocaleOrNull(params, i18n, { param: 'lang' })
 * if (locale === null) notFound()
 * ```
 *
 * The package does not call `notFound()` itself: that would make `next` a
 * runtime dependency of this entry.
 */

export type NextLocaleOptions = {
  /** Cookie that stores the visitor's choice. */
  cookie?: string
}

/**
 * The locale for a request: cookie first, then `Accept-Language`, then
 * `defaultLocale`. Takes a standard `Request`, so it runs in middleware, in a
 * Route Handler, and on the edge.
 */
export function localeFromRequest<
  L extends string,
  M extends { readonly [K in L]: MessageTree },
  D extends L = L,
>(i18n: I18n<L, M, D>, request: Request, options: NextLocaleOptions = {}): L {
  const cookie = options.cookie ?? LOCALE_COOKIE
  return negotiateLocale(i18n, request.headers.get('accept-language'), {
    preference: readLocaleCookie(request.headers.get('cookie'), cookie),
  })
}

export type LocaleMetadataOptions<L extends string, Dict> = ParamOptions & DomainSeoOptions<L> & {
  /** Route without a locale prefix, e.g. `/home`. */
  path: string
  /**
   * Return no metadata for a locale that is not declared, instead of building
   * it for the default locale. Use it on ISR routes, where `/fr` must 404
   * rather than advertise English metadata under a French URL.
   */
  strict?: boolean
  baseUrl?: string
  siteName?: string
  image?: PageMetadataInput<L>['image']
  ogLocaleMap?: OgLocaleMap<L>
  hreflangMap?: HreflangMap<L>
  trailingSlash?: TrailingSlash
  /** Already-translated strings; receives the resolved locale and translator. */
  build?: (context: {
    locale: L
    t: TranslatorFor<Dict, undefined>
    dictionary: Widen<Dict>
  }) => { title?: string; description?: string }
}

/**
 * The whole `generateMetadata` body: resolves the locale from `params`, builds
 * canonical/hreflang/OG, and lets the caller translate the title.
 *
 * ```ts
 * export async function generateMetadata({ params }) {
 *   return localeMetadata(i18n, params, {
 *     param: 'language',
 *     path: '/dashboard',
 *     baseUrl,
 *     siteName: 'My Site',
 *     build: ({ t }) => ({ title: t('site.title'), description: t('site.description') }),
 *   })
 * }
 * ```
 */
export async function localeMetadata<
  L extends string,
  M extends { readonly [K in L]: MessageTree },
  D extends L,
>(
  i18n: I18n<L, M, D>,
  params: NextParams,
  options: LocaleMetadataOptions<L, M[D]>
): Promise<Partial<ReturnType<typeof buildPageMetadata>>> {
  const raw = await resolveLocaleParam(params, options.param ?? 'locale')
  if (options.strict === true && !i18n.hasLocale(raw)) return {}

  const locale = i18n.resolveLocale(raw)
  const dictionary = i18n.getMessages(locale)
  const strings = options.build?.({
    locale,
    t: i18n.createTranslator(locale) as TranslatorFor<M[D], undefined>,
    dictionary,
  })

  return buildPageMetadata(i18n, {
    locale,
    path: options.path,
    baseUrl: options.baseUrl,
    siteName: options.siteName,
    image: options.image,
    ogLocaleMap: options.ogLocaleMap,
    hreflangMap: options.hreflangMap,
    trailingSlash: options.trailingSlash,
    domains: options.domains,
    protocol: options.protocol,
    strategy: options.strategy,
    basePath: options.basePath,
    title: strings?.title,
    description: strings?.description,
  })
}

export type LocaleMiddlewareOptions = {
  /** Where a locale root should land, e.g. `/dashboard`. */
  landingPath?: string
  /**
   * Sub-path deployment (`basePath: '/docs'` in `next.config`). Redirects
   * stay under the base, and the `ignore` check runs on the path inside it.
   */
  basePath?: string
  /** Cookie that stores the visitor's choice. */
  cookie?: string
  trailingSlash?: 'never' | 'always'
  /** Paths left alone. Defaults to Next's assets, `/api` and dotted paths. */
  ignore?: RegExp
  /** Redirect status. `307` keeps the method; `308` may be cached by a CDN. */
  status?: number
  /**
   * `as-needed` serves the default locale without a prefix: an unprefixed
   * path stays as-is, and a default-prefixed one redirects to the bare path.
   * The app must serve those bare paths (an optional locale segment).
   */
  strategy?: RedirectOptions['strategy']
  /**
   * Persist the negotiated locale in a cookie on redirect, so the next visit
   * skips `Accept-Language`. Only set when the redirect came from negotiation,
   * never on a prefix repair. Defaults to true.
   */
  setCookie?: boolean
  /** Secure flag for that cookie. Defaults to the request protocol. */
  secure?: boolean
  /**
   * Host-to-locale map for domain routing (`en.example.com` serves English
   * at bare paths). A visitor whose negotiated locale lives on another host
   * is sent there before path routing runs; unknown hosts (localhost,
   * preview deploys) fall through to path routing.
   */
  domains?: readonly LocaleDomain<string>[]
  /** URL scheme for cross-host redirects. Defaults to `'https://'`. */
  protocol?: string
}

/** `_next`, the API and anything with an extension. */
const DEFAULT_IGNORE = /^\/(?:_next|api)(?=[/._]|$)|\.[^/]+$/

/**
 * The middleware body, as a plain `Request → Response | undefined` function:
 * the decision, the `Vary` header and the `307` all come from the package, so
 * the app only declares the matcher.
 *
 * ```ts
 * // proxy.ts
 * import { createLocaleMiddleware } from '@yuzhuc/i18n/next'
 *
 * export const proxy = createLocaleMiddleware(i18n, { landingPath: '/dashboard' })
 *
 * export const config = {
 *   matcher: ['/((?!api|_next|favicon.ico|.*\..*).*)'],
 * }
 * ```
 *
 * Next.js accepts a standard `Response` from middleware, which is why this
 * entry does not import `next`.
 */
export function createLocaleMiddleware<
  L extends string,
  M extends { readonly [K in L]: MessageTree },
  D extends L = L,
>(i18n: I18n<L, M, D>, options: LocaleMiddlewareOptions = {}) {
  const cookie = options.cookie ?? LOCALE_COOKIE
  const ignore = options.ignore ?? DEFAULT_IGNORE
  const status = options.status ?? 307

  return function localeMiddleware(request: Request): Response | undefined {
    const url = new URL(request.url)
    // Outside the base the app does not serve: leave alone.
    const inner = stripBasePath(url.pathname, options.basePath)
    if (inner === null) return
    if (ignore.test(inner)) return

    const acceptLanguage = request.headers.get('accept-language')
    const preference = readLocaleCookie(request.headers.get('cookie'), cookie)
    if (options.domains !== undefined) {
      const crossHost = planDomainRedirect(i18n, url.hostname, url.pathname, acceptLanguage, {
        preference,
        domains: options.domains as readonly LocaleDomain<L>[],
        protocol: options.protocol,
      })
      // Absolute already; the query is reattached, but no cookie: without a
      // Domain attribute it would never reach the other host.
      if (crossHost !== null) return redirect(`${crossHost}${url.search}`, status)
    }

    const target = planLocaleRedirect(i18n, url.pathname, acceptLanguage, {
      preference,
      basePath: options.basePath,
      landingPath: options.landingPath,
      trailingSlash: options.trailingSlash,
      strategy: options.strategy,
    })
    if (target === null) return

    // A relative `Location` makes Next throw "Invalid URL" when it processes
    // the response, so resolve it against the request.
    const location = new URL(`${target}${url.search}`, url).toString()
    // A negotiated redirect is the one moment the server knows the visitor's
    // locale better than the cookie does; a prefix repair must not clobber it.
    const negotiated =
      stripLocale(i18n, url.pathname, options) === null &&
      normalizeLocalePath(i18n, url.pathname, options) === null
    return redirect(
      location,
      status,
      options.setCookie !== false && negotiated
        ? serializeLocaleCookie(stripLocale(i18n, target, options)?.locale ?? i18n.defaultLocale, {
            name: cookie,
            secure: options.secure ?? url.protocol === 'https:',
          })
        : undefined
    )
  }
}

/**
 * A redirect answer with the headers every locale redirect needs: `Vary`
 * names both inputs, and the per-visitor response is never cached.
 */
function redirect(location: string, status: number, setCookie?: string): Response {
  return new Response(null, {
    status,
    headers: {
      location,
      // The redirect reads the cookie too; without naming it, a shared cache
      // could serve one visitor's redirect to another.
      vary: 'Accept-Language, Cookie',
      // Per-visitor by construction: never let a shared cache store it.
      'cache-control': 'no-store',
      ...(setCookie === undefined ? {} : { 'set-cookie': setCookie }),
    },
  })
}
