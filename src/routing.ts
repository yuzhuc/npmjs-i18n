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

  // Bounded: a hostile 8KB header would otherwise sort thousands of entries per request.
  for (const entry of header.split(',', 64)) {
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

/**
 * Sub-path deployment: the app is served under a prefix (`basePath: '/docs'`
 * in Next, `app.baseURL: '/docs/'` in Nuxt). Locale logic only ever sees the
 * path *inside* the base: `/docs/zh/home` is read as `/zh/home`, and every
 * redirect or link target is prefixed back to `/docs/...`. A path outside the
 * base is left alone: it belongs to whatever serves the site root.
 */
export type BasePathOptions = {
  /** Path prefix the app is served under, e.g. `'/docs'`. */
  basePath?: string
}

/** Canonical form: a leading slash, no trailing slash, `''` for the root. */
export function normalizeBasePath(basePath: string | null | undefined): string {
  if (!basePath || basePath === '/') return ''
  const withSlash = basePath.startsWith('/') ? basePath : `/${basePath}`
  return withSlash.replace(/\/+$/, '')
}

/**
 * The path inside the base (`/docs/zh/home` -> `/zh/home`), or `null` when
 * the path lives outside it. A bare base hit (`/docs`) is the app root (`/`).
 */
export function stripBasePath(
  pathname: string,
  basePath: string | null | undefined
): string | null {
  const base = normalizeBasePath(basePath)
  if (base === '') return pathname
  if (pathname === base) return '/'
  if (pathname.startsWith(`${base}/`)) return pathname.slice(base.length)
  return null
}

/** Puts the base back: `/zh/home` -> `/docs/zh/home`, `/` -> `/docs`. */
export function withBasePath(pathname: string, basePath: string | null | undefined): string {
  const base = normalizeBasePath(basePath)
  if (base === '') return pathname
  return pathname === '/' ? base : `${base}${pathname}`
}

export type RedirectOptions = NegotiateOptions &
  BasePathOptions & {
  /**
   * `as-needed` serves the default locale without a prefix: an unprefixed
   * path stays as-is, and a default-prefixed one redirects to the bare path.
   * The app must serve those bare paths (an optional locale segment).
   */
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
  pathname: string,
  options: BasePathOptions = {}
): string | null {
  const inner = stripBasePath(pathname, options.basePath)
  if (inner === null) return null
  const segments = inner.split('/').filter((segment) => segment !== '')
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
  return withBasePath(`/${[last, ...segments.slice(count)].join('/')}`, options.basePath)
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
  // Outside the base the app does not serve: leave alone.
  const inner = stripBasePath(trimmed, options.basePath)
  if (inner === null) return null

  const target = decideRedirect(i18n, inner, acceptLanguage, options)
  if (target !== null) return withBasePath(target, options.basePath)
  return trimmed === pathname
    ? null
    : withBasePath(withTrailingSlash(inner, options.trailingSlash), options.basePath)
}

function decideRedirect<L extends string, M extends MessagesByLocale<L>, D extends L = L>(
  i18n: I18n<L, M, D>,
  pathname: string,
  acceptLanguage: string | null | undefined,
  options: RedirectOptions
): string | null {
  const landing = options.landingPath === undefined ? '' : normalizeLanding(options.landingPath)
  // Under `as-needed` the default locale has no prefix: its root is `/`,
  // or the landing path when a bare root is not servable.
  const defaultRoot = landing === '' ? '/' : landing

  // Repeated prefixes are broken regardless of the browser's language.
  const normalized = normalizeLocalePath(i18n, pathname)
  if (normalized !== null) {
    if (options.strategy === 'as-needed') {
      const stripped = stripLocale(i18n, normalized)
      if (stripped !== null && stripped.locale === i18n.defaultLocale) {
        const bare = stripped.path === '/' ? defaultRoot : stripped.path
        return withTrailingSlash(bare, options.trailingSlash)
      }
    }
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
    if (options.strategy === 'as-needed' && declared === i18n.defaultLocale) {
      return withTrailingSlash(rest === '' ? defaultRoot : rest, options.trailingSlash)
    }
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
export function normalizeLanding(path: string): string {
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
 * both. Under a `basePath` the base is stripped first, so `path` never
 * contains it.
 */
export function stripLocale<L extends string, M extends MessagesByLocale<L>, D extends L = L>(
  i18n: I18n<L, M, D>,
  pathname: string,
  options: BasePathOptions = {}
): { locale: L; path: string } | null {
  const inner = stripBasePath(pathname, options.basePath)
  if (inner === null) return null
  const first = inner.split('/')[1] ?? ''
  if (first === '') return null
  const declared = i18n.locales.find(
    (locale) => normalizeLocaleTag(locale) === normalizeLocaleTag(first)
  )
  if (declared === undefined) return null
  const rest = inner.slice(first.length + 1)
  return { locale: declared, path: rest === '' ? '/' : rest }
}

/**
 * The visitor locale from a client-side URL: the prefix when present,
 * otherwise negotiated from the browser languages. For `not-found` pages,
 * which get no params, and any code that only has `location.pathname`:
 *
 * ```ts
 * const locale = resolveClientLocale(i18n, window.location.pathname)
 * ```
 */
export function resolveClientLocale<L extends string, M extends MessagesByLocale<L>, D extends L = L>(
  i18n: I18n<L, M, D>,
  pathname: string,
  languages?: readonly string[] | string | null,
  options: NegotiateOptions & BasePathOptions = {}
): L {
  const inner = stripBasePath(pathname, options.basePath) ?? pathname
  const prefixed = stripLocale(i18n, inner)
  if (prefixed !== null) return prefixed.locale
  if (languages === undefined) {
    // Node 21+ has a navigator with the server OS locale; without `window`
    // there is no visitor to read, so negotiation falls back to the default.
    languages =
      typeof window === 'undefined' || typeof navigator === 'undefined'
        ? null
        : navigator.languages.join(',')
  }
  const header = typeof languages === 'string' || languages === null ? languages : languages.join(',')
  return negotiateLocale(i18n, header, options)
}
export type SwitchLocaleOptions = BasePathOptions & {
  /** Match `trailingSlash` in `next.config`. */
  trailingSlash?: TrailingSlash
  /** Where a bare locale root should land, e.g. `/dashboard`. */
  landingPath?: string
  /**
   * `as-needed` serves the default locale without a prefix, so switching to
   * it returns the bare path.
   */
  strategy?: 'always' | 'as-needed'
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
  // Outside the base the link target is unknowable; build it as if unbased.
  const inner = stripBasePath(pathname, options.basePath)
  const root = inner ?? pathname
  const normalized = normalizeLocalePath(i18n, root) ?? root
  const stripped = stripLocale(i18n, normalized)
  const path = stripped === null ? normalized : stripped.path
  const landing = options.landingPath === undefined ? '' : normalizeLanding(options.landingPath)
  const rest = path === '/' ? '' : path.replace(/\/+$/, '')
  const target =
    options.strategy === 'as-needed' && locale === i18n.defaultLocale
      ? withTrailingSlash(rest === '' ? (landing === '' ? '/' : landing) : rest, options.trailingSlash)
      : withTrailingSlash(`/${locale}${rest === '' ? landing : rest}`, options.trailingSlash)
  return inner === null ? target : withBasePath(target, options.basePath)
}

/**
 * One host in a domain-routed site: `en.example.com` serves English at bare
 * paths, `zh.example.com` serves Chinese. Hosts carry no scheme or port.
 */
export type LocaleDomain<L extends string> = {
  /** Host without scheme or port, e.g. `'en.example.com'`. */
  domain: string
  /** Locale served at this host's bare paths. */
  defaultLocale: L
  /** Every locale this host serves; defaults to `[defaultLocale]`. */
  locales?: readonly L[]
}

export type DomainOptions<L extends string> = {
  /** Host-to-locale map. Unknown hosts fall through to path routing. */
  domains: readonly LocaleDomain<L>[]
  /** URL scheme for cross-host links. Defaults to `'https://'`. */
  protocol?: string
}

/** `EN.example.com:3000` -> `en.example.com`; bracketed IPv6 keeps its brackets. */
export function normalizeHost(host: string): string {
  const bare = host.trim().toLowerCase()
  if (bare.startsWith('[')) {
    const end = bare.indexOf(']')
    return end === -1 ? bare : bare.slice(0, end + 1)
  }
  const cut = bare.lastIndexOf(':')
  return cut === -1 ? bare : bare.slice(0, cut)
}

/** `'https://'`, `'https:'` and `'https'` all mean `https`. */
export function schemeOf(protocol?: string): string {
  return (protocol ?? 'https://').replace(/:\/*$/, '')
}

function domainLocales<L extends string>(domain: LocaleDomain<L>): readonly L[] {
  return domain.locales ?? [domain.defaultLocale]
}

/**
 * The locale a host serves by default, or null when no domain claims it.
 * Unknown hosts (localhost, preview deploys) fall through to path routing,
 * so development never redirects.
 */
export function localeFromHost<L extends string>(
  host: string | null | undefined,
  domains: readonly LocaleDomain<L>[]
): L | null {
  if (!host) return null
  const wanted = normalizeHost(host)
  return domains.find((domain) => normalizeHost(domain.domain) === wanted)?.defaultLocale ?? null
}

/** The first host serving `locale`, or null when locales live on paths. */
export function hostForLocale<L extends string>(
  locale: L,
  domains: readonly LocaleDomain<L>[]
): string | null {
  const found = domains.find((domain) => domainLocales(domain).includes(locale))
  return found === undefined ? null : normalizeHost(found.domain)
}

/**
 * The absolute URL on the right host when the current one does not serve the
 * negotiated locale, or null to stay (unknown host, subset locale, or already
 * home). Runs before path routing: it keeps the pathname untouched and lets
 * the target host's own middleware finish prefixing, so strategies may differ
 * per domain. A base path rides along untouched, so a `/docs` app keeps it
 * across hosts. The query string is the caller's to reattach.
 */
export function planDomainRedirect<
  L extends string,
  M extends MessagesByLocale<L>,
  D extends L = L,
>(
  i18n: I18n<L, M, D>,
  host: string | null | undefined,
  pathname: string,
  acceptLanguage: string | null | undefined,
  options: NegotiateOptions & DomainOptions<L>
): string | null {
  if (!host) return null
  const wanted = normalizeHost(host)
  const current = options.domains.find((domain) => normalizeHost(domain.domain) === wanted)
  if (current === undefined) return null
  const preferred = negotiateLocale(i18n, acceptLanguage, options)
  if (domainLocales(current).includes(preferred)) return null
  const target = hostForLocale(preferred, options.domains)
  if (target === null || target === wanted) return null
  return `${schemeOf(options.protocol)}://${target}${pathname}`
}

/**
 * The same page in another locale's domain, for a language picker that
 * crosses hosts. Stays a same-host prefixed path when the locale has no
 * domain, or when it already lives on the current host.
 */
export function switchDomainUrl<
  L extends string,
  M extends MessagesByLocale<L>,
  D extends L = L,
>(
  i18n: I18n<L, M, D>,
  host: string | null | undefined,
  pathname: string,
  locale: L,
  options: SwitchLocaleOptions & DomainOptions<L>
): string {
  const path = switchLocalePath(i18n, pathname, locale, options)
  const target = hostForLocale(locale, options.domains)
  if (target === null || (host !== null && host !== undefined && target === normalizeHost(host))) {
    return path
  }
  return `${schemeOf(options.protocol)}://${target}${path}`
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

export type LocaleCookieOptions = {
  name?: string
  maxAge?: number
  path?: string
  secure?: boolean
  /**
   * Shares the choice across subdomains (`Domain=.example.com`). Leave unset
   * and the cookie stays on the host that wrote it.
   */
  domain?: string
}

/**
 * Serializes the locale cookie for a `Set-Cookie` header (middleware) or
 * `document.cookie` (client). One serializer, so both sides agree on the
 * attributes.
 */
export function serializeLocaleCookie(locale: string, options: LocaleCookieOptions = {}): string {
  const name = options.name ?? LOCALE_COOKIE
  const maxAge = options.maxAge ?? 60 * 60 * 24 * 365
  const path = options.path ?? '/'
  const domain = options.domain === undefined ? '' : `; domain=${options.domain}`
  return `${name}=${encodeURIComponent(locale)}; path=${path}; max-age=${maxAge}; samesite=lax${domain}${options.secure === true ? '; secure' : ''}`
}

/**
 * Persists the visitor's choice, so the next visit skips `Accept-Language`.
 * Client-only: a Server Component has no `document`, and a cookie written on
 * the server belongs in a response header instead.
 */
export function writeLocaleCookie(locale: string, options: LocaleCookieOptions = {}): void {
  if (typeof document === 'undefined') return
  // Default to the page's own protocol: an explicit `secure: false` is the
  // only way to keep the cookie off an https site.
  const secure =
    options.secure ?? (typeof location !== 'undefined' && location.protocol === 'https:')
  document.cookie = serializeLocaleCookie(locale, { ...options, secure })
}
