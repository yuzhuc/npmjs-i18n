import type { I18n, MessagesByLocale } from './core.js'
import { normalizeLocaleTag } from './core.js'

type Preference = { tag: string; quality: number }

/**
 * Parses an `Accept-Language` header into ordered preferences. Hand-rolled on
 * purpose: the grammar is two fields, and the request path is hot enough that a
 * dependency (negotiator) is not worth its weight. Weights are normalized so a
 * missing `q` sorts first.
 */
export function parseAcceptLanguage(header: string | null | undefined): Preference[] {
  if (!header) return []
  const preferences: Preference[] = []

  for (const entry of header.split(',')) {
    const [rawTag, ...params] = entry.split(';')
    const tag = normalizeLocaleTag(rawTag)
    if (tag.length === 0) continue

    let quality = 1
    for (const param of params) {
      const [name, value] = param.split('=')
      // Header parameter names are case-insensitive (RFC 7231).
      if (name.trim().toLowerCase() === 'q') {
        const parsed = Number.parseFloat(value)
        if (Number.isFinite(parsed)) quality = parsed
      }
    }
    // A zero weight means "explicitly not acceptable".
    if (quality > 0) preferences.push({ tag, quality })
  }

  return preferences.sort((a, b) => b.quality - a.quality)
}

/**
 * RFC 4647 lookup: try the tag, then drop trailing subtags one at a time.
 * `zh-Hant-TW` → `zh-Hant` → `zh`. This is the deterministic half of what
 * `@formatjs/intl-localematcher` does; the other half (CLDR likely-subtags
 * best fit) is intentionally not reproduced, because "best fit" is
 * implementation-defined and would make negotiation results depend on a table
 * we do not ship.
 */
function lookupTag(tag: string, locales: readonly string[]): string | undefined {
  let candidate = tag
  for (;;) {
    const match = locales.find((locale) => normalizeLocaleTag(locale) === candidate)
    if (match !== undefined) return match
    const cut = candidate.lastIndexOf('-')
    if (cut === -1) return undefined
    candidate = candidate.slice(0, cut)
  }
}

/**
 * The reverse direction: the request is *broader* than anything declared.
 * `zh` against a declared `zh-CN` should still land on Chinese.
 */
function prefixTag(tag: string, locales: readonly string[]): string | undefined {
  return locales.find((locale) => {
    const normalized = normalizeLocaleTag(locale)
    return normalized.startsWith(`${tag}-`)
  })
}

/**
 * The reverse direction: the request is *broader* or differently-qualified than
 * anything declared. `zh` should land on Chinese, and `en-GB` should land on a
 * declared `en-US` rather than falling through to the default.
 *
 * Among candidates of the same language, one sharing a subtag with the request
 * wins — so `zh-Hant-TW` picks `zh-TW` over `zh-CN`.
 */
function languageMatch(tag: string, locales: readonly string[]): string | undefined {
  const [language, ...subtags] = tag.split('-')
  const sameLanguage = locales.filter(
    (locale) => normalizeLocaleTag(locale).split('-')[0] === language
  )
  if (sameLanguage.length === 0) return undefined
  return (
    sameLanguage.find((locale) =>
      normalizeLocaleTag(locale)
        .split('-')
        .slice(1)
        .some((subtag) => subtags.includes(subtag))
    ) ?? sameLanguage[0]
  )
}

/** The three built-in heuristics, in the order they are tried. */
function bestMatch(tag: string, locales: readonly string[]): string | undefined {
  return lookupTag(tag, locales) ?? prefixTag(tag, locales) ?? languageMatch(tag, locales)
}

/**
 * Signature of `match` from `@formatjs/intl-localematcher`, so a project that
 * already depends on it can pass it in and get identical results.
 */
export type LocaleMatcher = (
  requested: readonly string[],
  available: readonly string[],
  defaultLocale: string
) => string

export type NegotiateOptions = {
  /**
   * A visitor's stored choice, e.g. `readLocaleCookie(request.headers.get('cookie'))`.
   * Wins over `Accept-Language` when it names a declared locale: an explicit
   * pick must not be overridden by the browser's order on the next visit.
   */
  preference?: string | null
  /**
   * Replaces the built-in matcher.
   *
   * The built-in one is RFC 4647 lookup plus heuristics, with no CLDR table.
   * It agrees with `@formatjs/intl-localematcher` for bare-language locale
   * sets but can pick the wrong *variant* when declarations carry a region or
   * script: with `['zh-Hant', 'zh-Hans', 'en']`, a `zh-CN` request lands on
   * `zh-Hant` because nothing in the tag matches. Pass the real matcher when
   * that matters:
   *
   * ```ts
   * import { match } from '@formatjs/intl-localematcher'
   * negotiateLocale(i18n, header, { match })
   * ```
   */
  match?: LocaleMatcher
}

/**
 * Picks the best declared locale for an `Accept-Language` header.
 *
 * Per preference, in quality order: exact match → RFC 4647 lookup → the
 * declared locale this tag is a prefix of → a same-language candidate → next
 * preference. Falls back to the default locale when nothing matches.
 */
export function negotiateLocale<L extends string, M extends MessagesByLocale<L>, D extends L = L>(
  i18n: I18n<L, M, D>,
  header: string | null | undefined,
  options: NegotiateOptions = {}
): L {
  const chosen = options.preference
  if (chosen != null && chosen !== '') {
    const declared = bestMatch(normalizeLocaleTag(chosen), i18n.locales)
    if (declared !== undefined) return declared as L
  }

  const preferences = parseAcceptLanguage(header)
  const tags = preferences.map((preference) => preference.tag)

  if (options.match !== undefined) {
    if (tags.length === 0 || tags.includes('*')) return i18n.defaultLocale
    try {
      return i18n.resolveLocale(options.match(tags, i18n.locales, i18n.defaultLocale))
    } catch {
      return i18n.defaultLocale
    }
  }

  for (const tag of tags) {
    if (tag === '*') return i18n.defaultLocale
    const match = bestMatch(tag, i18n.locales)
    if (match !== undefined) return match as L
  }
  return i18n.defaultLocale
}

export type TrailingSlash = 'never' | 'always'

export type RedirectOptions = NegotiateOptions & {
  strategy?: 'always' | 'as-needed'
  /**
   * Match `trailingSlash` in `next.config`. `'always'` appends `/` to every
   * redirected path so the redirect target is not itself redirected once more.
   */
  trailingSlash?: TrailingSlash
  /**
   * Where a locale root should land, e.g. `/dashboard`.
   *
   * An app whose pages all live under a sub-path has no `app/[locale]/page.tsx`,
   * so `/` and `/zh` are not servable URLs. With `landingPath: '/dashboard'`,
   * both are sent to `/zh/dashboard`. Without it they resolve to `/zh`.
   */
  landingPath?: string
}

/** Applies the configured trailing-slash policy to a path. */
export function withTrailingSlash(path: string, trailingSlash: TrailingSlash = 'never'): string {
  if (trailingSlash !== 'always') return path
  return path.endsWith('/') ? path : `${path}/`
}

/**
 * Collapses a run of repeated locale segments at the start of a path.
 *
 * A user who is already on `/en` may type `/en`, `/en/en`, `/en/zh` or paste
 * `/zh/en/home`; all of those should land on one URL instead of 404ing or
 * stacking prefixes. The **last** locale in the run wins, because that is the
 * one written most recently and therefore the one being asked for.
 *
 * Returns `null` when there is nothing to collapse.
 *
 * ```
 * /en/en          -> /en
 * /en/zh          -> /zh
 * /en/zh/home     -> /zh/home
 * /en/home        -> null
 * /home           -> null
 * ```
 */
export function normalizeLocalePath<L extends string, M extends MessagesByLocale<L>, D extends L = L>(
  i18n: I18n<L, M, D>,
  pathname: string
): string | null {
  const segments = pathname.split('/').filter((segment) => segment !== '')
  if (segments.length < 2) return null

  const localeAt = (segment: string): L | undefined =>
    i18n.locales.find((locale) => normalizeLocaleTag(locale) === normalizeLocaleTag(segment))

  let count = 0
  let last: L | undefined
  while (count < segments.length) {
    const hit = localeAt(segments[count])
    if (hit === undefined) break
    last = hit
    count++
  }

  if (count < 2 || last === undefined) return null
  return `/${[last, ...segments.slice(count)].join('/')}`
}

/**
 * Where a request with `pathname` should be redirected, or `null` when it
 * already carries a usable locale prefix and needs no rewrite.
 *
 * ```ts
 * // proxy.ts
 * import { planLocaleRedirect } from '@yuzhuc/i18n/routing'
 *
 * export function proxy(request: NextRequest) {
 *   const target = planLocaleRedirect(i18n, request.nextUrl.pathname, request.headers.get('accept-language'))
 *   if (target === null) return
 *   request.nextUrl.pathname = target
 *   return NextResponse.redirect(request.nextUrl)
 * }
 *
 * // Without a matcher the proxy also rewrites /_next/static/… and /favicon.ico.
 * export const config = {
 *   matcher: ['/((?!api|_next|favicon.ico|.*\\..*).*)'],
 * }
 * ```
 */
export function planLocaleRedirect<L extends string, M extends MessagesByLocale<L>, D extends L = L>(
  i18n: I18n<L, M, D>,
  pathname: string,
  acceptLanguage: string | null | undefined,
  options: RedirectOptions = {}
): string | null {
  // Next.js answers `/en/` with a redirect of its own; deciding here keeps a
  // request to one bounce instead of two.
  const trimmed =
    options.trailingSlash === 'always' ? pathname : pathname.replace(/[/]+$/, '') || '/'

  const target = decideRedirect(i18n, trimmed, acceptLanguage, options)
  if (target !== null) return target
  return trimmed === pathname ? null : withTrailingSlash(trimmed, options.trailingSlash)
}

function decideRedirect<L extends string, M extends MessagesByLocale<L>, D extends L = L>(
  i18n: I18n<L, M, D>,
  pathname: string,
  acceptLanguage: string | null | undefined,
  options: RedirectOptions
): string | null {
  const landing = options.landingPath === undefined ? '' : normalizeLanding(options.landingPath)

  // Repeated prefixes are broken regardless of the browser's language.
  const normalized = normalizeLocalePath(i18n, pathname)
  if (normalized !== null) {
    return withTrailingSlash(withLanding(i18n, normalized, landing), options.trailingSlash)
  }

  // The first segment is a locale however it is spelled: `/EN/home` is
  // `/en/home`. Correcting it here is what stops `/EN/...` from being treated
  // as an unprefixed path and handed a second prefix (`/zh/EN/...`).
  const first = pathname.split('/')[1] ?? ''
  const declared = i18n.locales.find(
    (locale) => normalizeLocaleTag(locale) === normalizeLocaleTag(first)
  )
  if (declared !== undefined) {
    const rest = pathname.slice(first.length + 1)
    const canonical = `/${declared}${rest}`
    // `/zh` is the locale root; send it to the landing page when there is one.
    if (rest === '' && landing !== '') {
      return withTrailingSlash(`${canonical}${landing}`, options.trailingSlash)
    }
    return canonical === pathname ? null : withTrailingSlash(canonical, options.trailingSlash)
  }

  const preferred = negotiateLocale(i18n, acceptLanguage, options)

  if (options.strategy === 'as-needed' && preferred === i18n.defaultLocale) {
    // The default locale needs no prefix; a bare path can be served as-is.
    return null
  }

  const target = pathname === '/' ? `/${preferred}${landing}` : `/${preferred}${pathname}`
  return withTrailingSlash(target, options.trailingSlash)
}

/** Normalizes to a leading slash and no trailing one. */
function normalizeLanding(path: string): string {
  const withSlash = path.startsWith('/') ? path : `/${path}`
  return withSlash === '/' ? '' : withSlash.replace(/\/+$/, '')
}

/** Appends the landing path when the target is a bare locale root. */
function withLanding<L extends string, M extends MessagesByLocale<L>, D extends L = L>(
  i18n: I18n<L, M, D>,
  pathname: string,
  landing: string
): string {
  if (landing === '') return pathname
  return i18n.locales.some((locale) => pathname === `/${locale}`) ? `${pathname}${landing}` : pathname
}

/**
 * Strips a leading locale segment, for code that needs the bare route. Matches
 * the way `planLocaleRedirect` reads the prefix, so `/EN/a` is `en` + `/a` in
 * both.
 */
export function stripLocale<L extends string, M extends MessagesByLocale<L>, D extends L = L>(
  i18n: I18n<L, M, D>,
  pathname: string
): { locale: L; path: string } | null {
  const first = pathname.split('/')[1] ?? ''
  if (first === '') return null
  const declared = i18n.locales.find(
    (locale) => normalizeLocaleTag(locale) === normalizeLocaleTag(first)
  )
  if (declared === undefined) return null
  const rest = pathname.slice(first.length + 1)
  return { locale: declared, path: rest === '' ? '/' : rest }
}

export type SwitchLocaleOptions = {
  /** Match `trailingSlash` in `next.config`. */
  trailingSlash?: TrailingSlash
  /** Where a bare locale root should land, e.g. `/dashboard`. */
  landingPath?: string
}

/**
 * The same page in another language, for a language picker.
 *
 * ```ts
 * switchLocalePath(i18n, '/en/settings', 'zh')   // '/zh/settings'
 * switchLocalePath(i18n, '/settings', 'zh')      // '/zh/settings'
 * switchLocalePath(i18n, '/', 'zh')              // '/zh'
 * ```
 */
export function switchLocalePath<L extends string, M extends MessagesByLocale<L>, D extends L = L>(
  i18n: I18n<L, M, D>,
  pathname: string,
  locale: L,
  options: SwitchLocaleOptions = {}
): string {
  const normalized = normalizeLocalePath(i18n, pathname) ?? pathname
  const stripped = stripLocale(i18n, normalized)
  const path = stripped === null ? normalized : stripped.path
  const landing = options.landingPath === undefined ? '' : normalizeLanding(options.landingPath)
  const rest = path === '/' ? '' : path.replace(/\/+$/, '')
  return withTrailingSlash(`/${locale}${rest === '' ? landing : rest}`, options.trailingSlash)
}

/** Cookie that stores the visitor's language choice. */
export const LOCALE_COOKIE = 'NEXT_LOCALE'

/** Reads the stored choice out of a raw `Cookie:` header. */
export function readLocaleCookie(
  cookieHeader: string | null | undefined,
  name = LOCALE_COOKIE
): string | null {
  if (!cookieHeader) return null
  for (const part of cookieHeader.split(';')) {
    const equals = part.indexOf('=')
    if (equals === -1) continue
    if (part.slice(0, equals).trim() !== name) continue
    const value = part.slice(equals + 1).trim()
    try {
      return decodeURIComponent(value)
    } catch {
      return value
    }
  }
  return null
}

/**
 * Persists the visitor's choice, so the next visit skips `Accept-Language`.
 * Client-only: a Server Component has no `document`, and a cookie written on
 * the server belongs in a response header instead.
 */
export function writeLocaleCookie(
  locale: string,
  options: { name?: string; maxAge?: number; path?: string; secure?: boolean } = {}
): void {
  if (typeof document === 'undefined') return
  const name = options.name ?? LOCALE_COOKIE
  const maxAge = options.maxAge ?? 60 * 60 * 24 * 365
  const path = options.path ?? '/'
  // Default to the page's own protocol: an explicit `secure: false` is the
  // only way to keep the cookie off an https site.
  const secure =
    options.secure ?? (typeof location !== 'undefined' && location.protocol === 'https:')
  document.cookie = `${name}=${encodeURIComponent(locale)}; path=${path}; max-age=${maxAge}; samesite=lax${secure ? '; secure' : ''}`
}
