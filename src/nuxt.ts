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
import { LOCALE_COOKIE, negotiateLocale, planLocaleRedirect, readLocaleCookie } from './routing.js'
import { createI18nPlugin } from './vue.js'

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
}

/** Finds the headers on an H3 event, whichever layer carries them. */
export function eventHeaders(event: H3EventLike): HeadersLike | undefined {
  return event.headers ?? event.node?.req?.headers ?? event.web?.request?.headers
}

/** The slice of a Nuxt app this plugin touches. */
export type NuxtAppLike = {
  vueApp: App
  ssrContext?: { event?: H3EventLike } | null
}

/**
 * Returns the Nuxt plugin body. On the server the locale comes from the
 * request; on the client from the cookie (or the default locale).
 */
export function createNuxtI18nPlugin<
  L extends string,
  M extends { readonly [K in L]: MessageTree },
  D extends L,
>(i18n: I18n<L, M, D>, options: NuxtLocaleOptions & { locale?: string } = {}) {
  return (nuxtApp: NuxtAppLike): void => {
    const cookie = options.cookie ?? LOCALE_COOKIE
    const event = nuxtApp.ssrContext?.event

    let locale = options.locale
    const headers = event === undefined ? undefined : eventHeaders(event)
    if (headers !== undefined) {
      locale = localeFromRequest(i18n, { headers }, { cookie })
    } else if (typeof document !== 'undefined') {
      locale = readLocaleCookie(document.cookie, cookie) ?? locale
    }

    nuxtApp.vueApp.use(createI18nPlugin(i18n, { locale }))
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
  /** H3 stops after a handler that sets this. */
  handled?: boolean
}

export type LocaleServerMiddlewareOptions = {
  /** Where a locale root should land, e.g. `/dashboard`. */
  landingPath?: string
  /** Cookie that stores the visitor's choice. */
  cookie?: string
  trailingSlash?: 'never' | 'always'
  /** Paths left alone. Defaults to Nuxt internals, `/api` and dotted paths. */
  ignore?: RegExp
  /** Redirect status. `307` keeps the method; `308` may be cached by a CDN. */
  status?: number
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
 * Needs a Node-style response (`event.node.res`). Nitro supplies one on every
 * runtime, including web-only ones like Cloudflare, where it wraps the fetch
 * `Response` — so the redirect works there too.
 */
export function createLocaleServerMiddleware<
  L extends string,
  M extends { readonly [K in L]: MessageTree },
  D extends L = L,
>(i18n: I18n<L, M, D>, options: LocaleServerMiddlewareOptions = {}) {
  const cookie = options.cookie ?? LOCALE_COOKIE
  const ignore = options.ignore ?? DEFAULT_IGNORE
  const status = options.status ?? 307

  return function localeMiddleware(event: LocaleMiddlewareEvent): void {
    const url = event.node?.req?.url ?? event.web?.request?.url
    const response = event.node?.res
    if (url === undefined || response === undefined) return

    const queryAt = url.indexOf('?')
    const pathname = queryAt === -1 ? url : url.slice(0, queryAt)
    if (ignore.test(pathname)) return

    const headers = eventHeaders(event) ?? {}
    const target = planLocaleRedirect(i18n, pathname, headerValue(headers, 'accept-language'), {
      preference: readLocaleCookie(headerValue(headers, 'cookie'), cookie),
      landingPath: options.landingPath,
      trailingSlash: options.trailingSlash,
    })
    if (target === null) return

    response.statusCode = status
    response.setHeader('location', `${target}${queryAt === -1 ? '' : url.slice(queryAt)}`)
    response.setHeader('vary', 'Accept-Language')
    response.end()
    // h3 >= 1.15 defines `handled` as a read-only getter over the response.
    // Assigning throws, and on a web runtime (Cloudflare) that error replaces
    // the redirect with a 500. The ended response already stops the chain.
    try {
      event.handled = true
    } catch {
      // Read-only: `response.end()` already marked the event handled.
    }
  }
}
