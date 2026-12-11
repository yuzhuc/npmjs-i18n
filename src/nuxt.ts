/**
 * Nuxt bindings. Deliberately free of a `nuxt` import: the pieces Nuxt would
 * provide (`useRequestHeaders`, `useCookie`, `defineNuxtPlugin`) are
 * auto-imported inside an app, not importable from a package. So this file
 * takes the event/nuxt-app as a structural argument and returns a plugin the
 * app registers itself:
 *
 * ```ts
 * // plugins/i18n.ts
 * import { defineNuxtPlugin } from '#imports'
 * import { createNuxtI18nPlugin } from '@yuzhuc/i18n/nuxt'
 * import { i18n } from '~/i18n'
 *
 * export default defineNuxtPlugin(createNuxtI18nPlugin(i18n))
 * ```
 */
import type { App } from 'vue'
import type { I18n } from './core.js'
import type { MessageTree } from './internal/types.js'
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
import { createI18nPlugin, type RouterLike } from './vue.js'

/** Node's header object, a `Headers` instance, or H3's getter — all accepted. */
export type HeadersLike =
  | { get(name: string): string | null }
  | Record<string, string | string[] | undefined>

/** Reads one header from either shape. */
export function headerValue(headers: HeadersLike, name: string): string | null {
  if (typeof (headers as { get?: unknown }).get === 'function') {
    return (headers as { get(name: string): string | null }).get(name)
  }
  const raw = (headers as Record<string, string | string[] | undefined>)[name.toLowerCase()]
  if (Array.isArray(raw)) return raw[0] ?? null
  return raw ?? null
}

export type RequestLike = { headers: HeadersLike }

export type NuxtLocaleOptions = {
  /** Cookie that stores the visitor's choice. */
  cookie?: string
}

/**
 * The locale for a request: cookie first, then `Accept-Language`, then
 * `defaultLocale`. Works on an H3 event (`event.node.req.headers`) or on a
 * fetch `Request`.
 */
export function localeFromRequest<
  L extends string,
  M extends { readonly [K in L]: MessageTree },
  D extends L = L,
>(i18n: I18n<L, M, D>, request: RequestLike, options: NuxtLocaleOptions = {}): L {
  const cookie = options.cookie ?? LOCALE_COOKIE
  return negotiateLocale(i18n, headerValue(request.headers, 'accept-language'), {
    preference: readLocaleCookie(headerValue(request.headers, 'cookie'), cookie),
  })
}

/** The slice of an H3 event this module reads headers from. */
export type H3EventLike = {
  /** Present on some adapters; H3 itself does not expose it. */
  headers?: HeadersLike
  /** What H3 actually gives you: Node's request. */
  node?: { req?: { headers?: HeadersLike } }
  /** The web-standard request, when the runtime provides one. */
  web?: { request?: { headers?: HeadersLike } }
  /** h3 v2: the web-standard request lives on the event itself. */
  req?: { headers?: HeadersLike }
}

/** Finds the headers on an H3 event, whichever layer carries them. */
export function eventHeaders(event: H3EventLike): HeadersLike | undefined {
  return event.headers ?? event.node?.req?.headers ?? event.web?.request?.headers ?? event.req?.headers
}

/** The slice of a Nuxt app this plugin touches. */
export type NuxtAppLike = {
  vueApp: App
  ssrContext?: { event?: H3EventLike } | null
  /** The app router, used to guard client-side navigation unless disabled. */
  $router?: RouterLike
}

export type NuxtPluginOptions = NuxtLocaleOptions & {
  /** Explicit locale. Wins over the route, the request, and the cookie. */
  locale?: string
  /** Route segment name. Defaults to `'locale'`. */
  param?: string
  /** Where a bare locale root should land, e.g. `/dashboard`. */
  landingPath?: string
  /** Match the router's history mode. */
  trailingSlash?: 'never' | 'always'
  /** `as-needed` serves the default locale without a prefix (guard only). */
  strategy?: RedirectOptions['strategy']
  /**
   * Client-navigation guard. Defaults to the app's own router
   * (`nuxtApp.$router`); pass `false` to disable.
   */
  router?: RouterLike | false
}

/** The request URL on an H3 event, for reading the locale prefix. */
function eventUrl(event: H3EventLike): string | undefined {
  const nodeUrl = (event.node?.req as { url?: unknown } | undefined)?.url
  if (typeof nodeUrl === 'string') return nodeUrl
  const webUrl = (event.web?.request as { url?: unknown } | undefined)?.url
  if (typeof webUrl === 'string') return webUrl
  // h3 v2: the event request is a web-standard `Request` with a string `url`.
  const reqUrl = (event.req as { url?: unknown } | undefined)?.url
  return typeof reqUrl === 'string' ? reqUrl : undefined
}

/** The current path on the client, for reading the locale prefix. */
function clientPath(): string | undefined {
  return typeof location === 'undefined' ? undefined : location.pathname
}

/** `navigator.languages` as an Accept-Language header, on the client only. */
// Same gate as vue.ts, kept local so this module stays decoupled from it:
// Node 21+ has a navigator with the server OS locale, so `window`
// (absent there) is the real client signal, not `navigator`.
function browserLanguages(): string | null {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return null
  return navigator.languages.length > 0 ? navigator.languages.join(',') : navigator.language
}

/**
 * The locale the URL itself carries, or undefined when the path has no usable
 * prefix. The URL is the source of truth when it has one: rendering anything
 * else under a `/zh/...` address is how a site serves English as Chinese.
 */
function urlLocale<
  L extends string,
  M extends { readonly [K in L]: MessageTree },
  D extends L = L,
>(i18n: I18n<L, M, D>, rawUrl: string | undefined): L | undefined {
  if (rawUrl === undefined) return undefined
  // h3 v2 hands over an absolute URL; v1 only the path and query.
  const url = rawUrl.startsWith('/') ? rawUrl : stripOrigin(rawUrl)
  const queryAt = url.indexOf('?')
  return stripLocale(i18n, queryAt === -1 ? url : url.slice(0, queryAt))?.locale
}

/**
 * Returns the Nuxt plugin body. Precedence: the explicit `locale` option,
 * then the URL prefix, then the request (cookie, `Accept-Language`) on the
 * server or the browser on the client. The app router guards client-side
 * navigation, so switching route keeps the locale in sync.
 */
export function createNuxtI18nPlugin<
  L extends string,
  M extends { readonly [K in L]: MessageTree },
  D extends L,
>(i18n: I18n<L, M, D>, options: NuxtPluginOptions = {}) {
  return (nuxtApp: NuxtAppLike): void => {
    const cookie = options.cookie ?? LOCALE_COOKIE
    const event = nuxtApp.ssrContext?.event

    // Explicit wins; then the URL prefix; then the request or the browser.
    let locale = options.locale
    if (locale === undefined) {
      const raw = event === undefined ? clientPath() : (eventUrl(event) ?? clientPath())
      locale = urlLocale(i18n, raw)
    }

    const headers = event === undefined ? undefined : eventHeaders(event)
    if (locale === undefined && headers !== undefined) {
      locale = localeFromRequest(i18n, { headers }, { cookie })
    } else if (locale === undefined && typeof document !== 'undefined') {
      // Same negotiation as the server, so hydration starts from the same
      // locale instead of flashing the default one.
      locale = negotiateLocale(i18n, browserLanguages(), {
        preference: readLocaleCookie(document.cookie, cookie),
      })
    }

    const router = options.router === false ? undefined : (options.router ?? nuxtApp.$router)
    nuxtApp.vueApp.use(
      createI18nPlugin(i18n, {
        locale,
        cookie,
        param: options.param,
        landingPath: options.landingPath,
        trailingSlash: options.trailingSlash,
        strategy: options.strategy,
        router,
      })
    )
  }
}

/** The bits of Node's `ServerResponse` a redirect needs. */
export type NodeResponseLike = {
  statusCode?: number
  setHeader(name: string, value: string): void
  end(): void
}

/** The event layers `createLocaleServerMiddleware` reads and writes. */
export type LocaleMiddlewareEvent = {
  headers?: HeadersLike
  node?: { req?: { url?: string; headers?: HeadersLike }; res?: NodeResponseLike }
  web?: { request?: { url?: string; headers?: HeadersLike } }
  /** h3 v2: a web-standard request carrying the absolute URL. */
  req?: { url?: string; headers?: HeadersLike }
  /** H3 stops after a handler that sets this. */
  handled?: boolean
}

export type LocaleServerMiddlewareOptions = {
  /** Where a locale root should land, e.g. `/dashboard`. */
  landingPath?: string
  /**
   * Sub-path deployment (`app.baseURL: '/docs/'` in `nuxt.config`). Redirects
   * stay under the base, and the `ignore` check runs on the path inside it.
   */
  basePath?: string
  /** Cookie that stores the visitor's choice. */
  cookie?: string
  trailingSlash?: 'never' | 'always'
  /** Paths left alone. Defaults to Nuxt internals, `/api` and dotted paths. */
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
  /**
   * Secure flag for that cookie. Defaults to the request scheme: the absolute
   * URL on h3 v2, `x-forwarded-proto` behind a proxy, plain http otherwise.
   */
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

/** Build assets, Nuxt's internal endpoints, the API, and anything with an extension. */
const DEFAULT_IGNORE = /^\/(?:_nuxt|__nuxt|api)(?=[/._]|$)|\.[^/]+$/

/**
 * A Nitro server middleware: a path that already carries a locale is left
 * alone, everything else is redirected to one chosen from the cookie, then
 * `Accept-Language`, then the default locale.
 *
 * ```ts
 * // server/middleware/i18n.ts
 * import { i18n, landingPath } from '~/i18n'
 * import { createLocaleServerMiddleware } from '@yuzhuc/i18n/nuxt'
 *
 * export default createLocaleServerMiddleware(i18n, { landingPath })
 * ```
 *
 * On h3 v1 the redirect goes through the Node-style response (`event.node.res`).
 * On h3 v2 — and on web-only runtimes that never had one — there is nothing to
 * write to, so the middleware returns a redirect `Response` instead.
 */
export function createLocaleServerMiddleware<
  L extends string,
  M extends { readonly [K in L]: MessageTree },
  D extends L = L,
>(i18n: I18n<L, M, D>, options: LocaleServerMiddlewareOptions = {}) {
  const cookie = options.cookie ?? LOCALE_COOKIE
  const ignore = options.ignore ?? DEFAULT_IGNORE
  const status = options.status ?? 307

  return function localeMiddleware(event: LocaleMiddlewareEvent): Response | void {
    const raw = event.node?.req?.url ?? event.web?.request?.url ?? event.req?.url
    if (raw === undefined) return
    // h3 v2 hands over an absolute URL; v1 only the path and query.
    const url = raw.startsWith('/') ? raw : stripOrigin(raw)
    const response = event.node?.res

    const queryAt = url.indexOf('?')
    const pathname = queryAt === -1 ? url : url.slice(0, queryAt)
    // Outside the base the app does not serve: leave alone.
    const inner = stripBasePath(pathname, options.basePath)
    if (inner === null) return
    if (ignore.test(inner)) return

    const headers = eventHeaders(event) ?? {}
    const acceptLanguage = headerValue(headers, 'accept-language')
    const preference = readLocaleCookie(headerValue(headers, 'cookie'), cookie)
    const query = queryAt === -1 ? '' : url.slice(queryAt)
    if (options.domains !== undefined) {
      const crossHost = planDomainRedirect(
        i18n,
        eventHost(raw, headers),
        pathname,
        acceptLanguage,
        {
          preference,
          domains: options.domains as readonly LocaleDomain<L>[],
          protocol: options.protocol,
        }
      )
      // No cookie: without a Domain attribute it would never reach the other host.
      if (crossHost !== null) return answer(event, response, `${crossHost}${query}`, status)
    }

    const target = planLocaleRedirect(i18n, pathname, acceptLanguage, {
      preference,
      basePath: options.basePath,
      landingPath: options.landingPath,
      trailingSlash: options.trailingSlash,
      strategy: options.strategy,
    })
    if (target === null) return

    // A negotiated redirect is the one moment the server knows the visitor's
    // locale better than the cookie does; a prefix repair must not clobber it.
    const negotiated =
      stripLocale(i18n, pathname, options) === null &&
      normalizeLocalePath(i18n, pathname, options) === null
    const setCookie =
      options.setCookie !== false && negotiated
        ? serializeLocaleCookie(stripLocale(i18n, target, options)?.locale ?? i18n.defaultLocale, {
            name: cookie,
            secure:
              options.secure ??
              (raw.startsWith('https://') ||
                headerValue(headers, 'x-forwarded-proto') === 'https'),
          })
        : undefined
    return answer(event, response, `${target}${query}`, status, setCookie)
  }
}

/**
 * Sends the redirect through the Node-style response on h3 v1, or answers
 * with a redirect `Response` on h3 v2 and web-only runtimes, which have
 * nothing to write to. `Vary` names both redirect inputs, and the
 * per-visitor response is never cached.
 */
function answer(
  event: LocaleMiddlewareEvent,
  response: NodeResponseLike | undefined,
  location: string,
  status: number,
  setCookie?: string
): Response | void {
  if (response === undefined) {
    return new Response(null, {
      status,
      headers: {
        location,
        vary: 'Accept-Language, Cookie',
        'cache-control': 'no-store',
        ...(setCookie === undefined ? {} : { 'set-cookie': setCookie }),
      },
    })
  }
  response.statusCode = status
  response.setHeader('location', location)
  response.setHeader('vary', 'Accept-Language, Cookie')
  response.setHeader('cache-control', 'no-store')
  if (setCookie !== undefined) response.setHeader('set-cookie', setCookie)
  response.end()
  markHandled(event)
}

/**
 * The request host: v1 only hands over the path, so it comes from the `Host`
 * header; v2 hands over an absolute URL to parse instead.
 */
function eventHost(raw: string, headers: HeadersLike): string | null {
  if (raw.startsWith('/')) return headerValue(headers, 'host')
  try {
    return new URL(raw).hostname
  } catch {
    return headerValue(headers, 'host')
  }
}

/**
 * Tells h3 the event is done. h3 >= 1.15 defines `handled` as a read-only
 * getter over the response; assigning then throws, and on a web runtime
 * (Cloudflare) that error replaces the redirect with a 500. The ended
 * response already stops the chain there, so a failure is simply ignored.
 */
function markHandled(event: { handled?: boolean }): void {
  try {
    event.handled = true
  } catch {
    // Read-only getter: the ended response already stopped the chain.
  }
}

/**
 * `https://host/path?query` → `/path?query`. The v2 request URL is always
 * absolute; anything else passes through untouched.
 */
function stripOrigin(absolute: string): string {
  try {
    const parsed = new URL(absolute)
    return `${parsed.pathname}${parsed.search}`
  } catch {
    return absolute
  }
}
