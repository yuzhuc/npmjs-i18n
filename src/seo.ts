import type { I18n, MessagesByLocale } from './core.js'
import {
  hostForLocale,
  normalizeBasePath,
  schemeOf,
  type LocaleDomain,
  type RedirectOptions,
  type TrailingSlash,
} from './routing.js'

export type { TrailingSlash }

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

/** Absolute and `data:` URLs pass through; the rest resolve against the origin. */
function resolveUrl(origin: string, url: string): string {
  if (/^(https?:)?\/\//.test(url) || url.startsWith('data:')) return url
  return `${origin}/${url.replace(/^\/+/, '')}`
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
 * How locale page URLs are built. Shared by every SEO helper so the shape
 * stays identical everywhere.
 */
export type DomainSeoOptions<L extends string> = {
  /** Host-to-locale map. Locales without one fall back to `baseUrl` prefixes. */
  domains?: readonly LocaleDomain<L>[]
  /** URL scheme for cross-host links. Defaults to `'https://'`. */
  protocol?: string
  /**
   * `as-needed` serves the default locale without a prefix, so its canonical,
   * hreflang and sitemap URLs are bare paths. Must match the middleware's
   * strategy, or SEO advertises URLs that only redirect.
   */
  strategy?: RedirectOptions['strategy']
  /**
   * Sub-path deployment (`basePath: '/docs'`). Page URLs are built under it:
   * `https://site.com/docs/zh/home`. Domain-routed hosts carry the same base.
   */
  basePath?: string
}

/**
 * One locale's page URL: on its own host when domain-routed, otherwise a
 * prefixed path under the origin. A domain serves its locale at bare paths,
 * so no prefix is added there.
 */
function localePageUrl<L extends string>(
  origin: string,
  locale: L,
  path: string,
  options: {
    trailingSlash?: TrailingSlash
    domains?: readonly LocaleDomain<L>[]
    protocol?: string
    strategy?: RedirectOptions['strategy']
    basePath?: string
    defaultLocale: L
  }
): string {
  const base = normalizeBasePath(options.basePath)
  const root = `${origin}${base}`
  const host = options.domains === undefined ? null : hostForLocale(locale, options.domains)
  if (host !== null) {
    return `${schemeOf(options.protocol)}://${host}${base}${normalizePath(path, options.trailingSlash)}`
  }
  if (options.strategy === 'as-needed' && locale === options.defaultLocale) {
    return `${root}${normalizePath(path, options.trailingSlash)}`
  }
  return localeUrl(root, locale, path, options.trailingSlash)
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
  } & DomainSeoOptions<L> = {}
): Alternates {
  const origin = (options.baseUrl ?? '').replace(/\/$/, '')
  const page = (locale: L): string =>
    localePageUrl(origin, locale, path, {
      trailingSlash: options.trailingSlash,
      domains: options.domains,
      protocol: options.protocol,
      strategy: options.strategy,
      basePath: options.basePath,
      defaultLocale: i18n.defaultLocale,
    })
  const languages: Record<string, string> = {}
  for (const locale of i18n.locales) {
    languages[options.hreflangMap?.[locale] ?? locale] = page(locale)
  }

  const current = options.locale === undefined ? i18n.defaultLocale : i18n.resolveLocale(options.locale)
  const canonical = page(current)
  const defaultUrl = page(i18n.defaultLocale)

  return { canonical, languages: { ...languages, 'x-default': defaultUrl } }
}

export type SitemapEntry = {
  url: string
  lastModified?: Date | string
  changeFrequency?: 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never'
  priority?: number
  alternates?: { languages: Record<string, string> }
  /** Page images, for image search. Absolute URLs; relative ones resolve against `baseUrl`. */
  images?: string[]
}

export type SitemapRoute = {
  /** Route without a locale prefix, e.g. `/home`. */
  path: string
  lastModified?: Date | string
  changeFrequency?: SitemapEntry['changeFrequency']
  priority?: number
  /** Page images. Sitemap URLs must be absolute, so relative ones resolve against `baseUrl`. */
  images?: string[]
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
  options: {
    baseUrl?: string
    trailingSlash?: TrailingSlash
    hreflangMap?: HreflangMap<L>
  } & DomainSeoOptions<L> = {}
): SitemapEntry[] {
  const origin = (options.baseUrl ?? '').replace(/\/$/, '')
  // Relative image paths live in `public/`, which the framework serves under
  // the base, so they resolve against the root, not the bare origin.
  const root = `${origin}${normalizeBasePath(options.basePath)}`
  const entries: SitemapEntry[] = []
  const tag = (locale: L): string => options.hreflangMap?.[locale] ?? locale
  const defaultIndex = i18n.locales.indexOf(i18n.defaultLocale)

  for (const route of routes) {
    const urls = i18n.locales.map((locale) =>
      localePageUrl(origin, locale, route.path, {
        trailingSlash: options.trailingSlash,
        domains: options.domains,
        protocol: options.protocol,
        strategy: options.strategy,
        basePath: options.basePath,
        defaultLocale: i18n.defaultLocale,
      })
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
        ...(route.images === undefined
          ? {}
          : { images: route.images.map((image) => resolveUrl(root, image)) }),
        alternates: { languages: { ...languages, 'x-default': urls[defaultIndex] } },
      })
    })
  }

  return entries
}

export type SitemapIndexEntry = {
  /** Absolute URL of one sitemap file. */
  url: string
  lastModified?: Date | string
}

/**
 * Splits routes into chunks that each fit one sitemap file. A route fans out
 * to one entry per locale, so the budget is counted in entries, not routes.
 * Defaults to 45,000: under the 50,000 protocol cap with headroom, so one
 * added route cannot silently overflow a file.
 *
 * ```ts
 * const chunks = splitSitemapRoutes(i18n, routes)
 * const files = chunks.map((chunk) =>
 *   serializeSitemap(generateSitemap(i18n, chunk, { baseUrl }))
 * )
 * ```
 */
export function splitSitemapRoutes<L extends string, M extends MessagesByLocale<L>, D extends L = L>(
  i18n: I18n<L, M, D>,
  routes: readonly SitemapRoute[],
  maxUrls = 45000
): SitemapRoute[][] {
  const perRoute = Math.max(i18n.locales.length, 1)
  const perChunk = Math.max(Math.floor(maxUrls / perRoute), 1)
  const chunks: SitemapRoute[][] = []
  for (let start = 0; start < routes.length; start += perChunk) {
    chunks.push(routes.slice(start, start + perChunk))
  }
  return chunks
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function toLastmod(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value
}

/**
 * Serializes sitemap entries to a `urlset` document: hreflang alternates
 * become `xhtml:link` elements, images gain their namespace. For runtimes
 * without a sitemap convention (a Nuxt API route, a static export script) —
 * Next.js serializes `generateSitemap` output itself.
 */
export function serializeSitemap(entries: readonly SitemapEntry[]): string {
  const withImages = entries.some((entry) => entry.images !== undefined && entry.images.length > 0)
  const urls = entries.map((entry) => {
    const links = Object.entries(entry.alternates?.languages ?? {})
      .map(
        ([hreflang, href]) =>
          `<xhtml:link rel="alternate" hreflang="${escapeXml(hreflang)}" href="${escapeXml(href)}"/>`
      )
      .join('')
    const images = (entry.images ?? [])
      .map((image) => `<image:image><image:loc>${escapeXml(image)}</image:loc></image:image>`)
      .join('')
    return (
      `<url><loc>${escapeXml(entry.url)}</loc>` +
      (entry.lastModified === undefined
        ? ''
        : `<lastmod>${escapeXml(toLastmod(entry.lastModified))}</lastmod>`) +
      (entry.changeFrequency === undefined ? '' : `<changefreq>${entry.changeFrequency}</changefreq>`) +
      (entry.priority === undefined ? '' : `<priority>${entry.priority}</priority>`) +
      `${links}${images}</url>`
    )
  })
  const imageNs = withImages ? ' xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"' : ''
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml"${imageNs}>${urls.join('')}</urlset>`
}

/**
 * Serializes sitemap file locations to a `sitemapindex` document: the other
 * half of a split sitemap, served wherever the index lives.
 */
export function serializeSitemapIndex(sitemaps: readonly SitemapIndexEntry[]): string {
  const items = sitemaps.map(
    (sitemap) =>
      `<sitemap><loc>${escapeXml(sitemap.url)}</loc>` +
      (sitemap.lastModified === undefined
        ? ''
        : `<lastmod>${escapeXml(toLastmod(sitemap.lastModified))}</lastmod>`) +
      `</sitemap>`
  )
  return `<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${items.join('')}</sitemapindex>`
}

export type BreadcrumbItem = {
  /** Visible crumb text. */
  name: string
  /** Crumb URL, absolute when served. Relative ones resolve against `baseUrl`. */
  item?: string
}

export type BreadcrumbJsonLd = {
  '@context': 'https://schema.org'
  '@type': 'BreadcrumbList'
  itemListElement: Array<{
    '@type': 'ListItem'
    position: number
    name: string
    item?: string
  }>
}

/**
 * Breadcrumb structured data: search results show the trail instead of a bare
 * URL. Feed it to `localeHead`'s `jsonLd`, or serialize it next to any other
 * node — positions count from 1.
 *
 * ```ts
 * localeHead(i18n, {
 *   locale, path: '/docs/routing', baseUrl,
 *   jsonLd: [generateBreadcrumbJsonLd([
 *     { name: 'Docs', item: '/en/docs' },
 *     { name: 'Routing' },
 *   ], { baseUrl })],
 * })
 * ```
 */
export function generateBreadcrumbJsonLd(
  items: readonly BreadcrumbItem[],
  options: { baseUrl?: string } = {}
): BreadcrumbJsonLd {
  const origin = (options.baseUrl ?? '').replace(/\/$/, '')
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((entry, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: entry.name,
      ...(entry.item === undefined ? {} : { item: resolveUrl(origin, entry.item) }),
    })),
  }
}

/** Open Graph wants `en_US`, not `en`; supply the mapping yourself. */
export type OgLocaleMap<L extends string> = Partial<Record<L, string>>

const toOgTag = (tag: string): string => {
  const parts = tag.split('-')
  // The territory is the last subtag: `zh-Hant-TW` is `zh_TW`, not `zh_HANT`.
  const region = parts.length > 1 ? parts[parts.length - 1] : ''
  return region ? `${parts[0]}_${region.toUpperCase()}` : parts[0]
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
function ruleList(value: string | string[] | undefined): string[] {
  return value === undefined ? [] : Array.isArray(value) ? value : [value]
}

export function generateRobots(
  options: {
    baseUrl?: string
    rules?: RobotsRules | RobotsRules[]
    host?: string
    basePath?: string
  } = {}
): Robots {
  const baseUrl = (options.baseUrl ?? '').replace(/\/$/, '')
  const root = `${baseUrl}${normalizeBasePath(options.basePath)}`
  return {
    rules: options.rules ?? { userAgent: '*', allow: '/' },
    ...(baseUrl ? { sitemap: `${root}/sitemap.xml` } : {}),
    ...(options.host === undefined ? {} : { host: options.host }),
  }
}

/**
 * Serializes `generateRobots` output to robots.txt text. Next.js takes the
 * object directly (`app/robots.ts`); Nuxt serves the text:
 *
 * ```ts
 * // server/routes/robots.txt.ts
 * export default defineEventHandler((event) => {
 *   setHeader(event, 'Content-Type', 'text/plain')
 *   return serializeRobots(generateRobots({ baseUrl }))
 * })
 * ```
 */
export function serializeRobots(robots: Robots): string {
  const groups = Array.isArray(robots.rules) ? robots.rules : [robots.rules]
  const lines: string[] = []
  for (const group of groups) {
    if (lines.length > 0) lines.push('')
    lines.push(`User-agent: ${group.userAgent}`)
    for (const allow of ruleList(group.allow)) lines.push(`Allow: ${allow}`)
    for (const disallow of ruleList(group.disallow)) lines.push(`Disallow: ${disallow}`)
    if (group.crawlDelay !== undefined) lines.push(`Crawl-delay: ${group.crawlDelay}`)
  }
  if (robots.sitemap !== undefined) lines.push(`Sitemap: ${robots.sitemap}`)
  if (robots.host !== undefined) lines.push(`Host: ${robots.host}`)
  return lines.join('\n') + '\n'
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
} & DomainSeoOptions<L>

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
  const root = `${origin}${normalizeBasePath(input.basePath)}`
  const resolved = i18n.resolveLocale(input.locale) as L
  const alternates = generateAlternates(i18n, input.path, {
    baseUrl: input.baseUrl,
    locale: resolved,
    trailingSlash: input.trailingSlash,
    hreflangMap: input.hreflangMap,
    domains: input.domains,
    protocol: input.protocol,
    strategy: input.strategy,
    basePath: input.basePath,
  })
  // The canonical URL *is* the page URL, on its own host when domain-routed.
  const url = alternates.canonical
  // Absolute and scheme-relative URLs pass through; the rest resolve against the site origin.
  const imageUrl = input.image === undefined ? undefined : resolveUrl(root, input.image.url)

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
      // A large-image card without an image fails validation.
      card: imageUrl === undefined ? 'summary' : 'summary_large_image',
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
      options: {
        locale?: string
        trailingSlash?: TrailingSlash
        hreflangMap?: HreflangMap<L>
      } & DomainSeoOptions<L> = {}
    ) => generateAlternates(i18n, path, { ...options, baseUrl }),
    generateSitemap: (
      routes: readonly SitemapRoute[],
      baseUrl?: string,
      trailingSlash?: TrailingSlash,
      hreflangMap?: HreflangMap<L>,
      domains?: readonly LocaleDomain<L>[],
      protocol?: string,
      strategy?: RedirectOptions['strategy'],
      basePath?: string
    ) =>
      generateSitemap(i18n, routes, {
        baseUrl,
        trailingSlash,
        hreflangMap,
        domains,
        protocol,
        strategy,
        basePath,
      }),
    splitSitemapRoutes: (routes: readonly SitemapRoute[], maxUrls?: number) =>
      splitSitemapRoutes(i18n, routes, maxUrls),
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
  if (!value) return undefined
  // A bare domain gets `https://`, like `getBaseUrl` does; garbage degrades
  // to undefined instead of throwing inside `generateMetadata`.
  const absolute = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`
  try {
    return new URL(absolute)
  } catch {
    return undefined
  }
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
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
}
