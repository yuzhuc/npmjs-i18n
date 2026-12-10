/**
 * Head helpers in the shape `useHead()` takes (Nuxt, `@unhead/vue`, and any
 * other consumer of unhead's object form). Nothing here imports a head
 * library: the result is plain data, so it also works with a hand-written
 * `<head>` renderer.
 *
 * ```ts
 * useHead(localeHead(i18n, {
 *   locale: locale.value, path: '/home', baseUrl, siteName: 'My Site',
 *   title: t('site.title.home'), description: t('site.description.home'),
 * }))
 * ```
 */
import { getLocaleDirection } from './core.js'
import type { I18n, MessagesByLocale } from './core.js'
import {
  buildPageMetadata,
  generateWebsiteJsonLd,
  serializeJsonLd,
  type DomainSeoOptions,
  type HreflangMap,
  type OgLocaleMap,
  type TrailingSlash,
} from './seo.js'

export type HeadMeta = { name?: string; property?: string; content: string }
export type HeadLink = { rel: string; href: string; hreflang?: string }
export type HeadScript = { type: string; innerHTML: string }

export type LocaleHeadInput<L extends string> = {
  /** The current page's locale. */
  locale: L | string
  /** Route without a locale prefix, e.g. `/home`. */
  path: string
  baseUrl?: string
  siteName?: string
  /** Already-resolved title, e.g. `t('site.title.home')`. */
  title?: string
  /** Already-resolved description. */
  description?: string
  /** Social preview image; a relative path is resolved against `baseUrl`. */
  image?: { url: string; width?: number; height?: number; alt?: string }
  type?: 'website' | 'article'
  ogLocaleMap?: OgLocaleMap<L>
  hreflangMap?: HreflangMap<L>
  trailingSlash?: TrailingSlash
  /** Ask crawlers to drop the page. */
  noIndex?: boolean
  /** Adds a WebSite entry; `alternateName` is optional. */
  website?: { alternateName?: string }
  /** Extra structured data, serialized next to the WebSite entry. */
  jsonLd?: unknown[]
} & DomainSeoOptions<L>

export type LocaleHeadOutput = {
  htmlAttrs: { lang: string; dir: 'ltr' | 'rtl' }
  title?: string
  meta: HeadMeta[]
  link: HeadLink[]
  script: HeadScript[]
}

/**
 * Canonical + hreflang + Open Graph + Twitter + JSON-LD for one localised page.
 * Feed the result straight to `useHead()`.
 */
export function localeHead<L extends string, M extends MessagesByLocale<L>, D extends L = L>(
  i18n: I18n<L, M, D>,
  input: LocaleHeadInput<L>
): LocaleHeadOutput {
  const page = buildPageMetadata(i18n, {
    locale: input.locale,
    path: input.path,
    baseUrl: input.baseUrl,
    siteName: input.siteName,
    title: input.title,
    description: input.description,
    image: input.image,
    type: input.type,
    ogLocaleMap: input.ogLocaleMap,
    hreflangMap: input.hreflangMap,
    trailingSlash: input.trailingSlash,
    domains: input.domains,
    protocol: input.protocol,
    strategy: input.strategy,
  })
  const og = page.openGraph as {
    url: string
    type: string
    siteName?: string
    locale: string
    alternateLocale: string[]
    images?: Array<{ url: string; width?: number; height?: number; alt?: string }>
  }
  const images = og.images ?? []
  const locale = i18n.resolveLocale(input.locale)

  const meta: HeadMeta[] = [
    ...(input.description === undefined
      ? []
      : [{ name: 'description', content: input.description }]),
    ...(input.noIndex ? [{ name: 'robots', content: 'noindex, nofollow' }] : []),
    ...(input.title === undefined ? [] : [{ property: 'og:title', content: input.title }]),
    ...(input.description === undefined
      ? []
      : [{ property: 'og:description', content: input.description }]),
    { property: 'og:url', content: og.url },
    { property: 'og:type', content: og.type },
    ...(og.siteName === undefined ? [] : [{ property: 'og:site_name', content: og.siteName }]),
    { property: 'og:locale', content: og.locale },
    ...og.alternateLocale.map((value) => ({
      property: 'og:locale:alternate',
      content: value,
    })),
    ...images.flatMap((image) => [
      { property: 'og:image', content: image.url },
      ...(image.width === undefined
        ? []
        : [{ property: 'og:image:width', content: String(image.width) }]),
      ...(image.height === undefined
        ? []
        : [{ property: 'og:image:height', content: String(image.height) }]),
      ...(image.alt === undefined ? [] : [{ property: 'og:image:alt', content: image.alt }]),
    ]),
    // A large-image card without an image fails validation.
    {
      name: 'twitter:card',
      content: images.length > 0 ? 'summary_large_image' : 'summary',
    },
    ...(input.title === undefined ? [] : [{ name: 'twitter:title', content: input.title }]),
    ...(input.description === undefined
      ? []
      : [{ name: 'twitter:description', content: input.description }]),
    ...images.map((image) => ({ name: 'twitter:image', content: image.url })),
  ]

  const script: HeadScript[] = []
  // A WebSite node without a name is junk JSON-LD; skip it instead.
  if (input.website !== undefined && input.siteName !== undefined) {
    script.push({
      type: 'application/ld+json',
      innerHTML: serializeJsonLd(
        generateWebsiteJsonLd(i18n, {
          name: input.siteName ?? '',
          baseUrl: input.baseUrl,
          alternateName: input.website.alternateName,
        })
      ),
    })
  }
  for (const data of input.jsonLd ?? []) {
    script.push({ type: 'application/ld+json', innerHTML: serializeJsonLd(data) })
  }

  return {
    htmlAttrs: { lang: locale, dir: getLocaleDirection(locale) },
    ...(page.title === undefined ? {} : { title: page.title }),
    meta,
    link: [
      { rel: 'canonical', href: page.alternates.canonical },
      ...Object.entries(page.alternates.languages).map(([hreflang, href]) => ({
        rel: 'alternate',
        hreflang,
        href,
      })),
    ],
    script,
  }
}
