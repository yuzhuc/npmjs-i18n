import type { I18n, MessagesByLocale } from './core.js'

export type Alternates = {
  canonical: string
  languages: Record<string, string>
}

/**
 * Turns a domain into an origin (`https://…`), or `''` when unset.
 *
 * With no argument it reads `NEXT_PUBLIC_SITE_DOMAIN`. **Prefer passing the
 * value explicitly**, read in your own app:
 *
 * ```ts
 * // lib/site.ts — app source, so Next.js can inline it
 * export const baseUrl = getBaseUrl(process.env.NEXT_PUBLIC_SITE_DOMAIN)
 * ```
 *
 * Next.js only inlines `NEXT_PUBLIC_*` references it finds in application
 * source. A lookup inside this package survives into the bundle as a runtime
 * read, and on a statically rendered route that yields `''` — silently
 * dropping the origin from every canonical and sitemap URL. The no-argument
 * form is here for parity with hand-written helpers and for server code that
 * reads the environment at request time; it cannot help a static build.
 */
export function getBaseUrl(domain?: string | null): string {
  const value =
    domain ??
    (typeof process === 'undefined' ? undefined : process.env.NEXT_PUBLIC_SITE_DOMAIN)
  return value ? `https://${value.replace(/^https?:\/\//, '')}` : ''
}

/** Matches `trailingSlash` in the app's `next.config`. */
export type TrailingSlash = 'never' | 'always'

/**
 * Declared locale → `hreflang` tag, for sites whose URLs use bare languages but
 * whose markup should name a script or region (`zh` → `zh-Hans`). Locales not
 * in the map keep their own code.
 */
export type HreflangMap<L extends string> = Partial<Record<L, string>>

/** Applies the trailing-slash policy to a route path. */
export function normalizePath(path: string, trailingSlash: TrailingSlash = 'never'): string {
  const withSlash = path.startsWith('/') ? path : `/${path}`
  if (withSlash === '/') return withSlash
  if (trailingSlash === 'always') return withSlash.endsWith('/') ? withSlash : `${withSlash}/`
  return withSlash.replace(/\/+$/, '') || '/'
}

/**
 * `origin/locale/path`, respecting the trailing-slash policy. A root route has
 * no path to append, so `/en` and `/en/` follow the policy directly — otherwise
 * `{ path: '/' }` emitted `/en/` even under `trailingSlash: 'never'`.
 */
function localeUrl(
  origin: string,
  locale: string,
  path: string,
  trailingSlash?: TrailingSlash
): string {
  const tail = normalizePath(path, trailingSlash)
  if (tail === '/') {
    return trailingSlash === 'always' ? `${origin}/${locale}/` : `${origin}/${locale}`
  }
  return `${origin}/${locale}${tail}`
}

/**
 * Canonical + hreflang for a locale-prefixed app.
 *
 * ```ts
 * export async function generateMetadata({ params }) {
 *   const locale = await getI18nLocale(params, i18n)
 *   return {
 *     alternates: generateAlternates(i18n, '/home', { baseUrl: getBaseUrl(), locale }),
 *   }
 * }
 * ```
 *
 * `path` is the route *without* a locale prefix. Pass the **current** `locale`
 * so `canonical` points at this page: a translated page declaring a different
 * language's URL as canonical tells crawlers to drop it as duplicate content.
 * `x-default` still points at the default locale, where a bare path redirects.
 */
export function generateAlternates<L extends string, M extends MessagesByLocale<L>, D extends L = L>(
  i18n: I18n<L, M, D>,
  path: string,
  options: {
    baseUrl?: string
    locale?: string
    trailingSlash?: TrailingSlash
    hreflangMap?: HreflangMap<L>
  } = {}
): Alternates {
  const origin = (options.baseUrl ?? '').replace(/\/$/, '')
  const languages: Record<string, string> = {}
  for (const locale of i18n.locales) {
    languages[options.hreflangMap?.[locale] ?? locale] = localeUrl(
      origin,
      locale,
      path,
      options.trailingSlash
    )
  }

  const current = options.locale === undefined ? i18n.defaultLocale : i18n.resolveLocale(options.locale)
  const canonical = localeUrl(origin, current, path, options.trailingSlash)
  const defaultUrl = localeUrl(origin, i18n.defaultLocale, path, options.trailingSlash)

  return { canonical, languages: { ...languages, 'x-default': defaultUrl } }
}

export type SitemapEntry = {
  url: string
  lastModified?: Date | string
  changeFrequency?: 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never'
  priority?: number
  alternates?: { languages: Record<string, string> }
}

export type SitemapRoute = {
  /** Route without a locale prefix, e.g. `/home`. */
  path: string
  lastModified?: Date | string
  changeFrequency?: SitemapEntry['changeFrequency']
  priority?: number
}

/**
 * One sitemap entry per (route, locale), each listing every translated URL as
 * an hreflang alternate.
 *
 * ```ts
 * // app/sitemap.ts
 * export default function sitemap() {
 *   return generateSitemap(i18n, [{ path: '/' }, { path: '/home' }], { baseUrl: getBaseUrl() })
 * }
 * ```
 */
export function generateSitemap<L extends string, M extends MessagesByLocale<L>, D extends L = L>(
  i18n: I18n<L, M, D>,
  routes: readonly SitemapRoute[],
  options: { baseUrl?: string; trailingSlash?: TrailingSlash; hreflangMap?: HreflangMap<L> } = {}
): SitemapEntry[] {
  const origin = (options.baseUrl ?? '').replace(/\/$/, '')
  const entries: SitemapEntry[] = []
  const tag = (locale: L): string => options.hreflangMap?.[locale] ?? locale
  const defaultIndex = i18n.locales.indexOf(i18n.defaultLocale)

  for (const route of routes) {
    const urls = i18n.locales.map((locale) =>
      localeUrl(origin, locale, route.path, options.trailingSlash)
    )
    const languages = Object.fromEntries(
      i18n.locales.map((locale, index) => [tag(locale), urls[index]])
    )

    i18n.locales.forEach((locale, index) => {
      entries.push({
        url: urls[index],
        ...(route.lastModified === undefined ? {} : { lastModified: route.lastModified }),
        ...(route.changeFrequency === undefined ? {} : { changeFrequency: route.changeFrequency }),
        ...(route.priority === undefined ? {} : { priority: route.priority }),
        alternates: { languages: { ...languages, 'x-default': urls[defaultIndex] } },
      })
    })
  }

  return entries
}

/** Open Graph wants `en_US`, not `en`; supply the mapping yourself. */
export type OgLocaleMap<L extends string> = Partial<Record<L, string>>

const toOgTag = (tag: string): string => {
  const [language, region] = tag.split('-')
  return region ? `${language}_${region.toUpperCase()}` : language
}

export function getOgLocale<L extends string, M extends MessagesByLocale<L>, D extends L = L>(
  i18n: I18n<L, M, D>,
  locale: string,
  map?: OgLocaleMap<L>
): string {
  const resolved = i18n.resolveLocale(locale)
  return map?.[resolved] ?? toOgTag(resolved)
}

export function getOgLocaleAlternates<L extends string, M extends MessagesByLocale<L>, D extends L = L>(
  i18n: I18n<L, M, D>,
  locale: string,
  map?: OgLocaleMap<L>
): string[] {
  return i18n.locales
    .filter((candidate) => candidate !== i18n.resolveLocale(locale))
    .map((candidate) => getOgLocale(i18n, candidate, map))
}

export type RobotsRules = {
  userAgent: string
  allow?: string | string[]
  disallow?: string | string[]
  crawlDelay?: number
}

export type Robots = {
  rules: RobotsRules | RobotsRules[]
  sitemap?: string
  host?: string
}

/** Robots that point at the locale-prefixed sitemap; crawling is otherwise unrestricted. */
export function generateRobots(
  options: { baseUrl?: string; rules?: RobotsRules | RobotsRules[]; host?: string } = {}
): Robots {
  const baseUrl = (options.baseUrl ?? '').replace(/\/$/, '')
  return {
    rules: options.rules ?? { userAgent: '*', allow: '/' },
    ...(baseUrl ? { sitemap: `${baseUrl}/sitemap.xml` } : {}),
    ...(options.host === undefined ? {} : { host: options.host }),
  }
}


export type PageMetadataInput<L extends string> = {
  /** Already-resolved title, e.g. `t('site.title.home')`. */
  title?: string
  /** Already-resolved description. */
  description?: string
  /** Route without a locale prefix, e.g. `/home`. */
  path: string
  locale: L | string
  baseUrl?: string
  siteName?: string
  /** Social preview image; a relative path is resolved against `baseUrl`. */
  image?: { url: string; width?: number; height?: number; alt?: string }
  type?: 'website' | 'article'
  ogLocaleMap?: OgLocaleMap<L>
  /** `hreflang` tags, when they differ from the locale codes. */
  hreflangMap?: HreflangMap<L>
  /** Match `trailingSlash` in `next.config`. */
  trailingSlash?: TrailingSlash
}

/**
 * Assembles the `Metadata` a localised page needs, from strings the caller has
 * already translated. It deliberately does not take a `t` function: mixing
 * lookup into metadata assembly made the types depend on the dictionary shape
 * and the call site unreadable.
 *
 * ```ts
 * export async function generateMetadata({ params }) {
 *   const { t, locale } = await getI18n(params, i18n, { param: 'lang' })
 *   return buildPageMetadata(i18n, {
 *     locale, path: '/home', baseUrl: getBaseUrl(), siteName: 'My Site',
 *     title: t('site.title.home'),
 *     description: t('site.description.home'),
 *     ogLocaleMap: { en: 'en_US', zh: 'zh_CN' },
 *   })
 * }
 * ```
 */
export function buildPageMetadata<L extends string, M extends MessagesByLocale<L>, D extends L = L>(
  i18n: I18n<L, M, D>,
  input: PageMetadataInput<L>
): {
  title?: string
  description?: string
  alternates: Alternates
  openGraph: Record<string, unknown>
  twitter: Record<string, unknown>
} {
  const origin = (input.baseUrl ?? '').replace(/\/$/, '')
  const resolved = i18n.resolveLocale(input.locale) as L
  const alternates = generateAlternates(i18n, input.path, {
    baseUrl: input.baseUrl,
    locale: resolved,
    trailingSlash: input.trailingSlash,
    hreflangMap: input.hreflangMap,
  })
  const url = localeUrl(origin, resolved, input.path, input.trailingSlash)
  const imageUrl =
    input.image === undefined
      ? undefined
      : input.image.url.startsWith('http')
        ? input.image.url
        : `${origin}${input.image.url}`

  const shared = {
    ...(input.title === undefined ? {} : { title: input.title }),
    ...(input.description === undefined ? {} : { description: input.description }),
  }

  return {
    ...shared,
    alternates,
    openGraph: {
      ...shared,
      url,
      type: input.type ?? 'website',
      ...(input.siteName === undefined ? {} : { siteName: input.siteName }),
      locale: getOgLocale(i18n, resolved, input.ogLocaleMap),
      alternateLocale: getOgLocaleAlternates(i18n, resolved, input.ogLocaleMap),
      ...(imageUrl === undefined
        ? {}
        : { images: [{ ...input.image!, url: imageUrl }] }),
    },
    twitter: {
      card: 'summary_large_image',
      ...shared,
      ...(imageUrl === undefined ? {} : { images: [imageUrl] }),
    },
  }
}

/**
 * The SEO helpers bound to one `i18n` instance, so call sites read like the
 * hand-written versions: `seo.generateAlternates('/home', baseUrl)`.
 *
 * ```ts
 * // src/i18n/index.ts
 * export const seo = createSeo(i18n)
 * ```
 */
export function createSeo<L extends string, M extends MessagesByLocale<L>, D extends L = L>(i18n: I18n<L, M, D>) {
  return {
    generateAlternates: (
      path: string,
      baseUrl?: string,
      options: { locale?: string; trailingSlash?: TrailingSlash; hreflangMap?: HreflangMap<L> } = {}
    ) => generateAlternates(i18n, path, { ...options, baseUrl }),
    generateSitemap: (
      routes: readonly SitemapRoute[],
      baseUrl?: string,
      trailingSlash?: TrailingSlash,
      hreflangMap?: HreflangMap<L>
    ) => generateSitemap(i18n, routes, { baseUrl, trailingSlash, hreflangMap }),
    getOgLocale: (locale: string, map?: OgLocaleMap<L>) => getOgLocale(i18n, locale, map),
    getOgLocaleAlternates: (locale: string, map?: OgLocaleMap<L>) =>
      getOgLocaleAlternates(i18n, locale, map),
    buildPageMetadata: (input: Omit<PageMetadataInput<L>, 'locale'> & { locale: string }) =>
      buildPageMetadata(i18n, input),
  }
}

/**
 * `metadataBase` wants a `URL`; this returns `undefined` when no domain is
 * configured, which is what Next.js expects for "no absolute base".
 */
export function getMetadataBase(baseUrl?: string | null): URL | undefined {
  const value = (baseUrl ?? '').trim()
  return value ? new URL(value) : undefined
}

export type WebsiteJsonLd = {
  '@context': 'https://schema.org'
  '@type': 'WebSite'
  name: string
  /** The site origin, when one is configured. */
  url?: string
  /** Every locale the site is available in — the i18n-relevant part. */
  inLanguage: string[]
  alternateName?: string
}

/**
 * JSON-LD for the site as a whole, listing every locale in `inLanguage` so
 * search engines know the same content exists in several languages.
 */
export function generateWebsiteJsonLd<L extends string, M extends MessagesByLocale<L>, D extends L = L>(
  i18n: I18n<L, M, D>,
  options: { name: string; baseUrl?: string; alternateName?: string }
): WebsiteJsonLd {
  const origin = (options.baseUrl ?? '').replace(/\/$/, '')
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: options.name,
    ...(origin ? { url: `${origin}/` } : {}),
    inLanguage: [...i18n.locales],
    ...(options.alternateName === undefined ? {} : { alternateName: options.alternateName }),
  }
}

/**
 * Serializes JSON-LD for a `<script type="application/ld+json">`. Without the
 * escaping a string containing `</script>` would close the tag early.
 *
 * The backslash is built from its char code: written as a literal escape in
 * this file it collapses to the character itself and the replace does nothing.
 */
const BACKSLASH = String.fromCharCode(92)

export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, `${BACKSLASH}u003c`)
    .replace(/>/g, `${BACKSLASH}u003e`)
    .replace(/&/g, `${BACKSLASH}u0026`)
}
