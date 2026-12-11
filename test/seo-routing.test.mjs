import test from 'node:test'
import assert from 'node:assert/strict'
import { defineI18n } from '../dist/esm/core.js'
import {
  buildPageMetadata,
  generateAlternates,
  generateBreadcrumbJsonLd,
  generateRobots,
  generateSitemap,
  getBaseUrl,
  serializeSitemap,
  serializeSitemapIndex,
  splitSitemapRoutes,
} from '../dist/esm/seo.js'
import {
  LOCALE_COOKIE,
  hostForLocale,
  localeFromHost,
  negotiateLocale,
  normalizeBasePath,
  normalizeHost,
  parseAcceptLanguage,
  normalizeLocalePath,
  planDomainRedirect,
  planLocaleRedirect,
  readLocaleCookie,
  resolveClientLocale,
  schemeOf,
  serializeLocaleCookie,
  stripBasePath,
  stripLocale,
  switchDomainUrl,
  switchLocalePath,
  withBasePath,
  withTrailingSlash,
  writeLocaleCookie,
} from '../dist/esm/routing.js'

const i18n = defineI18n({
  locales: ['en', 'zh', 'ja'],
  defaultLocale: 'en',
  messages: { en: {}, zh: {}, ja: {} },
})
const base = 'https://example.com'

// --- canonical ----------------------------------------------------------
// A translated page must declare *itself* canonical. Pointing it at the
// default locale tells crawlers the page is a duplicate and drops it.

test('canonical points at the current locale', () => {
  const zh = generateAlternates(i18n, '/home', { baseUrl: base, locale: 'zh' })
  assert.equal(zh.canonical, 'https://example.com/zh/home')
  const en = generateAlternates(i18n, '/home', { baseUrl: base, locale: 'en' })
  assert.equal(en.canonical, 'https://example.com/en/home')
})

test('x-default still points at the default locale', () => {
  const alternates = generateAlternates(i18n, '/home', { baseUrl: base, locale: 'zh' })
  assert.equal(alternates.languages['x-default'], 'https://example.com/en/home')
})

test('canonical defaults to the default locale when no locale is given', () => {
  assert.equal(generateAlternates(i18n, '/home', { baseUrl: base }).canonical, 'https://example.com/en/home')
})

// --- sitemap -----------------------------------------------------------

test('sitemap lists every locale per route, with hreflang alternates', () => {
  const entries = generateSitemap(i18n, [{ path: '/home', changeFrequency: 'monthly', priority: 0.8 }], {
    baseUrl: base,
  })
  assert.equal(entries.length, 3)
  assert.equal(entries[0].url, 'https://example.com/en/home')
  assert.equal(entries[1].url, 'https://example.com/zh/home')
  assert.deepEqual(entries[0].alternates.languages, {
    en: 'https://example.com/en/home',
    zh: 'https://example.com/zh/home',
    ja: 'https://example.com/ja/home',
    'x-default': 'https://example.com/en/home',
  })
  assert.equal(entries[0].changeFrequency, 'monthly')
  assert.equal(entries[0].priority, 0.8)
})

test('sitemap omits optional fields it was not given', () => {
  const entries = generateSitemap(i18n, [{ path: '/' }], { baseUrl: base })
  assert.equal('lastModified' in entries[0], false)
  assert.equal('changeFrequency' in entries[0], false)
  assert.equal('priority' in entries[0], false)
})

// --- robots ------------------------------------------------------------

test('robots points at the sitemap only when a base url is known', () => {
  assert.equal(generateRobots({ baseUrl: base }).sitemap, 'https://example.com/sitemap.xml')
  assert.equal(generateRobots({}).sitemap, undefined)
  assert.deepEqual(generateRobots({}).rules, { userAgent: '*', allow: '/' })
})

// --- page metadata -----------------------------------------------------

test('buildPageMetadata assembles title, canonical, OG and Twitter', () => {
  const meta = buildPageMetadata(i18n, {
    locale: 'zh',
    path: '/home',
    baseUrl: base,
    siteName: 'My Site',
    title: '首页',
    description: '欢迎',
    image: { url: '/og.png', width: 1200, height: 630 },
    ogLocaleMap: { en: 'en_US', zh: 'zh_CN', ja: 'ja_JP' },
  })

  assert.equal(meta.title, '首页')
  assert.equal(meta.alternates.canonical, 'https://example.com/zh/home')
  assert.equal(meta.openGraph.locale, 'zh_CN')
  assert.deepEqual(meta.openGraph.alternateLocale, ['en_US', 'ja_JP'])
  assert.equal(meta.openGraph.url, 'https://example.com/zh/home')
  assert.deepEqual(meta.openGraph.images, [
    { url: 'https://example.com/og.png', width: 1200, height: 630 },
  ])
  assert.equal(meta.twitter.card, 'summary_large_image')
})

// --- Accept-Language ---------------------------------------------------

test('parseAcceptLanguage orders by quality and drops q=0', () => {
  assert.deepEqual(parseAcceptLanguage('en-US,en;q=0.9,zh-CN;q=0.8'), [
    { tag: 'en-us', quality: 1 },
    { tag: 'en', quality: 0.9 },
    { tag: 'zh-cn', quality: 0.8 },
  ])
  assert.deepEqual(parseAcceptLanguage('en;q=0'), [])
  assert.deepEqual(parseAcceptLanguage('en;Q=0'), [], 'q is case-insensitive')
  assert.deepEqual(parseAcceptLanguage('zh;Q=0.4,en;Q=0.9')[0], { tag: 'en', quality: 0.9 })
  assert.deepEqual(parseAcceptLanguage(''), [])
  assert.deepEqual(parseAcceptLanguage(null), [])
})

test('parseAcceptLanguage caps a hostile header at 64 entries', () => {
  const header = Array.from({ length: 200 }, (_, i) => `x${i};q=0.5`).join(',')
  assert.equal(parseAcceptLanguage(header).length, 64)
})
test('negotiateLocale prefers exact, then base language, then default', () => {
  assert.equal(negotiateLocale(i18n, 'zh-CN,zh;q=0.9'), 'zh')
  assert.equal(negotiateLocale(i18n, 'ja;q=0.1,en;q=0.2'), 'en')
  assert.equal(negotiateLocale(i18n, 'de-DE'), 'en')
  assert.equal(negotiateLocale(i18n, '*'), 'en')
  assert.equal(negotiateLocale(i18n, null), 'en')
})

// --- redirect planning -------------------------------------------------

test('planLocaleRedirect prefixes a bare path with the negotiated locale', () => {
  assert.equal(planLocaleRedirect(i18n, '/', 'zh-CN'), '/zh')
  assert.equal(planLocaleRedirect(i18n, '/home', 'ja'), '/ja/home')
})

test('planLocaleRedirect leaves an already-prefixed path alone', () => {
  assert.equal(planLocaleRedirect(i18n, '/zh/home', 'en'), null)
  assert.equal(planLocaleRedirect(i18n, '/en', 'zh'), null)
})

test('planLocaleRedirect corrects a mis-cased prefix instead of stacking one', () => {
  assert.equal(planLocaleRedirect(i18n, '/EN/home', 'zh'), '/en/home')
  assert.equal(planLocaleRedirect(i18n, '/En', 'zh'), '/en')
  assert.equal(
    planLocaleRedirect(i18n, '/EN/dashboard', 'zh', { landingPath: '/dashboard' }),
    '/en/dashboard'
  )
})

test('planLocaleRedirect strips a trailing slash in the same hop', () => {
  assert.equal(planLocaleRedirect(i18n, '/en/', 'zh', { landingPath: '/dashboard' }), '/en/dashboard')
  assert.equal(planLocaleRedirect(i18n, '/en/home/', 'zh'), '/en/home')
  assert.equal(planLocaleRedirect(i18n, '/home/', 'zh'), '/zh/home')
  assert.equal(planLocaleRedirect(i18n, '/', 'zh'), '/zh')
})

test('as-needed strategy serves the default locale without a prefix', () => {
  assert.equal(planLocaleRedirect(i18n, '/home', 'en', { strategy: 'as-needed' }), null)
  assert.equal(planLocaleRedirect(i18n, '/home', 'zh', { strategy: 'as-needed' }), '/zh/home')
})

test('as-needed strategy strips a default prefix back to the bare path', () => {
  const asNeeded = { strategy: 'as-needed' }
  assert.equal(planLocaleRedirect(i18n, '/en/home', 'zh', asNeeded), '/home')
  assert.equal(planLocaleRedirect(i18n, '/en', 'zh', asNeeded), '/')
  assert.equal(planLocaleRedirect(i18n, '/zh/home', 'en', asNeeded), null)
  assert.equal(planLocaleRedirect(i18n, '/en/en/home', 'zh', asNeeded), '/home')
  assert.equal(
    planLocaleRedirect(i18n, '/en', 'zh', { strategy: 'as-needed', landingPath: '/dashboard' }),
    '/dashboard'
  )
  assert.equal(switchLocalePath(i18n, '/zh/settings', 'en', asNeeded), '/settings')
  assert.equal(switchLocalePath(i18n, '/', 'en', asNeeded), '/')
  assert.equal(switchLocalePath(i18n, '/zh/settings', 'zh', asNeeded), '/zh/settings')
})

test('stripLocale recovers the locale and the bare route', () => {
  assert.deepEqual(stripLocale(i18n, '/zh/home/a'), { locale: 'zh', path: '/home/a' })
  assert.deepEqual(stripLocale(i18n, '/en'), { locale: 'en', path: '/' })
  assert.equal(stripLocale(i18n, '/nope'), null)
})

test('getBaseUrl trims to an origin', () => {
  assert.equal(getBaseUrl('example.com'), 'https://example.com')
})

// --- trailing slash ----------------------------------------------------

test('trailingSlash policy applies to canonical and hreflang', async () => {
  const { normalizePath } = await import('../dist/esm/seo.js')
  assert.equal(normalizePath('/home', 'never'), '/home')
  assert.equal(normalizePath('/home/', 'never'), '/home')
  assert.equal(normalizePath('/home', 'always'), '/home/')
  assert.equal(normalizePath('/home/', 'always'), '/home/')
  assert.equal(normalizePath('/', 'always'), '/')

  const always = generateAlternates(i18n, '/home', { baseUrl: base, locale: 'zh', trailingSlash: 'always' })
  assert.equal(always.canonical, 'https://example.com/zh/home/')
  assert.equal(always.languages.en, 'https://example.com/en/home/')
})

test('redirect respects the trailingSlash policy', () => {
  assert.equal(planLocaleRedirect(i18n, '/home', 'zh', { trailingSlash: 'always' }), '/zh/home/')
  assert.equal(planLocaleRedirect(i18n, '/', 'zh', { trailingSlash: 'always' }), '/zh/')
})

// --- core entry -------------------------------------------------

test('dictionary helpers are reachable from the core entry', async () => {
  const core = await import('../dist/esm/core.js')
  assert.equal(core.formatMessage('Hi {n}', { n: 1 }), 'Hi 1')
  assert.deepEqual(core.resolveNode({ a: { b: 'x' } }, 'a.b'), 'x')
  assert.deepEqual(core.missingKeysIn({ a: 'x' }, {}), ['a'])
  assert.deepEqual(core.flattenKeys({ a: 'x', n: { b: 'y' } }), ['a', 'n.b'])
  assert.equal(core.isRTL('ar-EG'), true)
  assert.equal(core.isRTL('en'), false)
})

// --- BCP-47 negotiation ------------------------------------------------

const regional = defineI18n({
  locales: ['en-US', 'zh-CN', 'zh-TW'],
  defaultLocale: 'en-US',
  messages: { 'en-US': {}, 'zh-CN': {}, 'zh-TW': {} },
})

test('lookup drops trailing subtags until something matches', () => {
  assert.equal(negotiateLocale(i18n, 'zh-Hant-TW'), 'zh')
  assert.equal(negotiateLocale(regional, 'zh-Hant-TW'), 'zh-TW')
  assert.equal(negotiateLocale(regional, 'zh-TW'), 'zh-TW')
})

test('a broader request still finds a regional declaration', () => {
  assert.equal(negotiateLocale(regional, 'zh'), 'zh-CN')
  assert.equal(negotiateLocale(regional, 'en'), 'en-US')
})

test('a differently-qualified region falls back within its language', () => {
  // en-GB is not declared; en-US is the same language.
  assert.equal(negotiateLocale(regional, 'en-GB'), 'en-US')
})

test('an unknown language falls through to the next preference, then the default', () => {
  assert.equal(negotiateLocale(regional, 'ja-JP,zh;q=0.5'), 'zh-CN')
  assert.equal(negotiateLocale(regional, 'ja-JP'), 'en-US')
})

// --- repeated locale prefixes ------------------------------------------
// A user already on /en may type /en, /en/en or /en/zh. Those must collapse
// to one URL instead of 404ing on a stacked path.

test('normalizeLocalePath collapses a run of locale segments', () => {
  assert.equal(normalizeLocalePath(i18n, '/en/en'), '/en')
  assert.equal(normalizeLocalePath(i18n, '/en/zh'), '/zh')
  assert.equal(normalizeLocalePath(i18n, '/en/zh/home'), '/zh/home')
  assert.equal(normalizeLocalePath(i18n, '/en/en/en/home'), '/en/home')
  assert.equal(normalizeLocalePath(i18n, '/zh/en/zh'), '/zh')
  assert.equal(normalizeLocalePath(i18n, '/EN/EN'), '/en', 'matching is case-insensitive')
})

test('normalizeLocalePath leaves a single prefix alone', () => {
  assert.equal(normalizeLocalePath(i18n, '/en'), null)
  assert.equal(normalizeLocalePath(i18n, '/en/home'), null)
  assert.equal(normalizeLocalePath(i18n, '/home'), null)
  assert.equal(normalizeLocalePath(i18n, '/'), null)
})

test('the redirect plan applies the collapse before anything else', () => {
  assert.equal(planLocaleRedirect(i18n, '/en/en', 'zh'), '/en')
  assert.equal(planLocaleRedirect(i18n, '/en/zh/home', 'en'), '/zh/home')
  assert.equal(planLocaleRedirect(i18n, '/en/en/', 'en'), '/en')
})

test('the last locale in the run wins', () => {
  assert.equal(planLocaleRedirect(i18n, '/en/ja', 'en'), '/ja')
})

// --- pluggable matcher -------------------------------------------------

test('an injected matcher replaces the built-in heuristics', async () => {
  const { match } = await import('@formatjs/intl-localematcher')
  const variant = defineI18n({
    locales: ['zh-Hant', 'zh-Hans', 'en'],
    defaultLocale: 'en',
    messages: { 'zh-Hant': {}, 'zh-Hans': {}, en: {} },
  })

  // The built-in matcher has no CLDR table, so a Simplified request falls to
  // the first same-language declaration.
  assert.equal(negotiateLocale(variant, 'zh-CN'), 'zh-Hant')

  assert.equal(negotiateLocale(variant, 'zh-CN', { match }), 'zh-Hans')
  assert.equal(negotiateLocale(variant, 'zh-HK', { match }), 'zh-Hant')
})

test('an injected matcher still yields the default for unusable input', () => {
  const always = () => { throw new Error('nope') }
  assert.equal(negotiateLocale(i18n, 'zh', { match: always }), 'en')
  assert.equal(negotiateLocale(i18n, '*', { match: always }), 'en')
  assert.equal(negotiateLocale(i18n, null, { match: always }), 'en')
})

test('the redirect plan forwards the matcher', async () => {
  const { match } = await import('@formatjs/intl-localematcher')
  const variant = defineI18n({
    locales: ['zh-Hant', 'zh-Hans', 'en'],
    defaultLocale: 'en',
    messages: { 'zh-Hant': {}, 'zh-Hans': {}, en: {} },
  })
  assert.equal(planLocaleRedirect(variant, '/', 'zh-CN', { match }), '/zh-Hans')
})

test('createSeo binds the instance so call sites take (path, baseUrl)', async () => {
  const { createSeo } = await import('../dist/esm/seo.js')
  const seo = createSeo(i18n)
  assert.equal(seo.generateAlternates('/home', base).canonical, 'https://example.com/en/home')
  assert.equal(seo.generateAlternates('/home', base, { locale: 'zh' }).canonical, 'https://example.com/zh/home')
  assert.equal(seo.generateSitemap([{ path: '/' }], base).length, 3)
  assert.equal(seo.getOgLocale('zh', { en: 'en_US', zh: 'zh_CN', ja: 'ja_JP' }), 'zh_CN')
})

// --- JSON-LD and metadataBase ------------------------------------------

test('generateWebsiteJsonLd lists every locale in inLanguage', async () => {
  const { generateWebsiteJsonLd } = await import('../dist/esm/seo.js')
  const data = generateWebsiteJsonLd(i18n, { name: 'Site', baseUrl: base, alternateName: '站点' })
  assert.equal(data['@type'], 'WebSite')
  assert.equal(data.url, 'https://example.com/')
  assert.deepEqual(data.inLanguage, ['en', 'zh', 'ja'])
  assert.equal(data.alternateName, '站点')
})

test('generateWebsiteJsonLd omits url when no base is configured', async () => {
  const { generateWebsiteJsonLd } = await import('../dist/esm/seo.js')
  const data = generateWebsiteJsonLd(i18n, { name: 'Site' })
  assert.equal('url' in data, false)
})

test('serializeJsonLd escapes markup so the script tag cannot close early', async () => {
  const { serializeJsonLd } = await import('../dist/esm/seo.js')
  const out = serializeJsonLd({ evil: '</script><script>alert(1)</script>' })
  assert.ok(!out.includes('<'))
  assert.ok(!out.includes('>'))
  assert.equal(JSON.parse(out).evil, '</script><script>alert(1)</script>')
})

test('getMetadataBase returns undefined without a domain', async () => {
  const { getMetadataBase } = await import('../dist/esm/seo.js')
  assert.equal(getMetadataBase(base)?.href, 'https://example.com/')
  assert.equal(getMetadataBase(''), undefined)
  assert.equal(getMetadataBase(undefined), undefined)
})

test('getMetadataBase tolerates a bare domain and degrades on garbage', async () => {
  const { getMetadataBase } = await import('../dist/esm/seo.js')
  assert.equal(getMetadataBase('example.com')?.href, 'https://example.com/')
  assert.equal(getMetadataBase('http://example.com/x')?.href, 'http://example.com/x')
  assert.equal(getMetadataBase('not a url !!!'), undefined)
})

test('serializeLocaleCookie shares one shape with the client writer', () => {
  assert.equal(
    serializeLocaleCookie('zh'),
    'NEXT_LOCALE=zh; path=/; max-age=31536000; samesite=lax'
  )
  assert.equal(
    serializeLocaleCookie('zh-CN', { name: 'lang', secure: true }),
    'lang=zh-CN; path=/; max-age=31536000; samesite=lax; secure'
  )
})

test('a scheme-relative image stays absolute', () => {
  const meta = buildPageMetadata(i18n, {
    locale: 'en',
    path: '/home',
    baseUrl: base,
    image: { url: '//cdn.example.com/og.png' },
  })
  assert.equal(meta.openGraph.images[0].url, '//cdn.example.com/og.png')
  assert.equal(meta.twitter.images[0], '//cdn.example.com/og.png')
})

// --- landingPath -------------------------------------------------------
// Apps whose pages all live under a sub-path have no `app/[locale]/page.tsx`,
// so the locale root has to be sent somewhere.

test('landingPath sends the locale root to the landing page', () => {
  const opts = { landingPath: '/dashboard' }
  assert.equal(planLocaleRedirect(i18n, '/', 'zh', opts), '/zh/dashboard')
  assert.equal(planLocaleRedirect(i18n, '/zh', 'en', opts), '/zh/dashboard')
  assert.equal(planLocaleRedirect(i18n, '/en', 'zh', opts), '/en/dashboard')
})

test('landingPath applies after a collapsed prefix', () => {
  const opts = { landingPath: '/dashboard' }
  assert.equal(planLocaleRedirect(i18n, '/en/zh', 'en', opts), '/zh/dashboard')
  assert.equal(planLocaleRedirect(i18n, '/en/en', 'en', opts), '/en/dashboard')
})

test('landingPath leaves real sub-paths alone', () => {
  const opts = { landingPath: '/dashboard' }
  assert.equal(planLocaleRedirect(i18n, '/about', 'zh', opts), '/zh/about')
  assert.equal(planLocaleRedirect(i18n, '/en/about', 'zh', opts), null)
})

test('without landingPath the locale root is served as-is', () => {
  assert.equal(planLocaleRedirect(i18n, '/zh', 'en'), null)
  assert.equal(planLocaleRedirect(i18n, '/', 'zh'), '/zh')
})

test('stripLocale reads the prefix the same way the redirect plan does', () => {
  assert.deepEqual(stripLocale(i18n, '/en/home'), { locale: 'en', path: '/home' })
  assert.deepEqual(stripLocale(i18n, '/en'), { locale: 'en', path: '/' })
  assert.deepEqual(stripLocale(i18n, '/EN/home'), { locale: 'en', path: '/home' })
  assert.equal(stripLocale(i18n, '/home'), null)
})

test('switchLocalePath swaps the prefix and keeps the page', () => {
  assert.equal(switchLocalePath(i18n, '/en/settings', 'zh'), '/zh/settings')
  assert.equal(switchLocalePath(i18n, '/settings', 'zh'), '/zh/settings')
  assert.equal(switchLocalePath(i18n, '/', 'zh'), '/zh')
  assert.equal(switchLocalePath(i18n, '/en', 'ja'), '/ja')
  assert.equal(switchLocalePath(i18n, '/en/zh/settings', 'ja'), '/ja/settings')
  assert.equal(switchLocalePath(i18n, '/en/settings', 'ja', { trailingSlash: 'always' }), '/ja/settings/')
  assert.equal(
    switchLocalePath(i18n, '/en', 'ja', { landingPath: '/dashboard' }),
    '/ja/dashboard'
  )
})

test('readLocaleCookie finds the stored choice', () => {
  assert.equal(readLocaleCookie('a=1; NEXT_LOCALE=zh; b=2'), 'zh')
  assert.equal(readLocaleCookie(`a=1; NEXT_LOCALE=${encodeURIComponent('zh-CN')}`), 'zh-CN')
  assert.equal(readLocaleCookie('a=1'), null)
  assert.equal(readLocaleCookie(null), null)
  assert.equal(LOCALE_COOKIE, 'NEXT_LOCALE')
})

test('a stored preference wins over Accept-Language', () => {
  assert.equal(negotiateLocale(i18n, 'en-US,en;q=0.9', { preference: 'zh' }), 'zh')
  assert.equal(negotiateLocale(i18n, 'en-US', { preference: 'zh-CN' }), 'zh', 'normalizes the cookie')
  // A stale or hand-edited cookie must not win over a usable header.
  assert.equal(negotiateLocale(i18n, 'ja', { preference: 'fr' }), 'ja')
  assert.equal(negotiateLocale(i18n, 'ja', { preference: null }), 'ja')
})

test('the redirect plan forwards the stored preference', () => {
  assert.equal(planLocaleRedirect(i18n, '/', 'en-US', { preference: 'zh' }), '/zh')
  assert.equal(planLocaleRedirect(i18n, '/home', 'en-US', { preference: 'ja' }), '/ja/home')
})

test('a root sitemap route follows the trailing-slash policy', () => {
  const never = generateSitemap(i18n, [{ path: '/' }], { baseUrl: base })
  assert.equal(never[0].url, 'https://example.com/en')
  const always = generateSitemap(i18n, [{ path: '/' }], { baseUrl: base, trailingSlash: 'always' })
  assert.equal(always[0].url, 'https://example.com/en/')
  assert.equal(generateAlternates(i18n, '/', { baseUrl: base }).canonical, 'https://example.com/en')
})

test('writeLocaleCookie marks the cookie Secure on https', () => {
  const previousDocument = globalThis.document
  const previousLocation = globalThis.location
  let written = ''
  globalThis.document = {
    get cookie() {
      return written
    },
    set cookie(value) {
      written = value
    },
  }
  try {
    globalThis.location = { protocol: 'https:' }
    writeLocaleCookie('zh')
    assert.match(written, /^NEXT_LOCALE=zh;/)
    assert.match(written, /; secure$/)

    globalThis.location = { protocol: 'http:' }
    writeLocaleCookie('zh')
    assert.doesNotMatch(written, /secure/)

    writeLocaleCookie('zh', { secure: true })
    assert.match(written, /; secure$/)
  } finally {
    if (previousDocument === undefined) delete globalThis.document
    else globalThis.document = previousDocument
    if (previousLocation === undefined) delete globalThis.location
    else globalThis.location = previousLocation
  }
})

test('writeLocaleCookie is inert without a document', () => {
  // The import itself must stay safe on the server.
  assert.doesNotThrow(() => writeLocaleCookie('zh'))
})

test('hreflangMap renames the language keys without changing the URLs', () => {
  const alternates = generateAlternates(i18n, '/home', {
    baseUrl: base,
    hreflangMap: { en: 'en-US', zh: 'zh-Hans', ja: 'ja-JP' },
  })
  assert.deepEqual(Object.keys(alternates.languages).sort(), [
    'en-US',
    'ja-JP',
    'x-default',
    'zh-Hans',
  ])
  assert.equal(alternates.languages['zh-Hans'], 'https://example.com/zh/home')
  assert.equal(alternates.languages['x-default'], 'https://example.com/en/home')

  const entries = generateSitemap(i18n, [{ path: '/home' }], {
    baseUrl: base,
    hreflangMap: { zh: 'zh-Hans' },
  })
  assert.equal(entries[1].url, 'https://example.com/zh/home')
  assert.ok('zh-Hans' in entries[1].alternates.languages)
  assert.ok(!('zh' in entries[1].alternates.languages))
})

test('withTrailingSlash only appends when asked', () => {
  assert.equal(withTrailingSlash('/a'), '/a')
  assert.equal(withTrailingSlash('/a', 'never'), '/a')
  assert.equal(withTrailingSlash('/a', 'always'), '/a/')
  assert.equal(withTrailingSlash('/a/', 'always'), '/a/', 'already has one')
  assert.equal(withTrailingSlash('/', 'always'), '/')
})

// --- domain routing -------------------------------------------------------
// One host per language: `en.example.com` serves English at bare paths.
// Unknown hosts (localhost, preview deploys) fall through to path routing.

const domains = [
  { domain: 'en.example.com', defaultLocale: 'en' },
  { domain: 'zh.example.com', defaultLocale: 'zh', locales: ['zh', 'ja'] },
]
// `ja` has no host here, so it falls back to origin-prefixed URLs.
const bareDomains = [
  { domain: 'en.example.com', defaultLocale: 'en' },
  { domain: 'zh.example.com', defaultLocale: 'zh' },
]

test('normalizeHost lowercases and strips the port', () => {
  assert.equal(normalizeHost('EN.example.com:3000'), 'en.example.com')
  assert.equal(normalizeHost('  zh.example.com  '), 'zh.example.com')
  assert.equal(normalizeHost('[::1]:3000'), '[::1]')
})

test('schemeOf accepts the protocol in any spelling', () => {
  assert.equal(schemeOf(), 'https')
  assert.equal(schemeOf('https://'), 'https')
  assert.equal(schemeOf('http:'), 'http')
  assert.equal(schemeOf('http'), 'http')
})

test('localeFromHost and hostForLocale resolve the map both ways', () => {
  assert.equal(localeFromHost('en.example.com', domains), 'en')
  assert.equal(localeFromHost('EN.EXAMPLE.COM:443', domains), 'en')
  assert.equal(localeFromHost('localhost:3000', domains), null)
  assert.equal(localeFromHost(null, domains), null)
  assert.equal(hostForLocale('en', domains), 'en.example.com')
  assert.equal(hostForLocale('ja', domains), 'zh.example.com')
  assert.equal(hostForLocale('ja', bareDomains), null)
})

test('planDomainRedirect sends a cross-host visitor home, and only them', () => {
  assert.equal(
    planDomainRedirect(i18n, 'en.example.com', '/home', 'zh', { domains }),
    'https://zh.example.com/home'
  )
  assert.equal(
    planDomainRedirect(i18n, 'en.example.com', '/home', 'en', { domains }),
    null,
    'already home'
  )
  assert.equal(
    planDomainRedirect(i18n, 'zh.example.com', '/home', 'ja', { domains }),
    null,
    'a subset locale is served on this host'
  )
  assert.equal(
    planDomainRedirect(i18n, 'localhost:3000', '/home', 'zh', { domains }),
    null,
    'unknown hosts fall through to path routing'
  )
  assert.equal(
    planDomainRedirect(i18n, 'en.example.com', '/home', 'en', { domains, preference: 'zh' }),
    'https://zh.example.com/home',
    'the stored preference wins over Accept-Language'
  )
  assert.equal(
    planDomainRedirect(i18n, 'en.example.com', '/home', 'zh', { domains, protocol: 'http' }),
    'http://zh.example.com/home'
  )
})

test('switchDomainUrl crosses hosts for a language picker', () => {
  assert.equal(
    switchDomainUrl(i18n, 'en.example.com', '/home', 'zh', { domains: bareDomains }),
    'https://zh.example.com/zh/home'
  )
  assert.equal(
    switchDomainUrl(i18n, 'zh.example.com', '/home', 'zh', { domains: bareDomains }),
    '/zh/home',
    'already on the right host: a same-host path'
  )
  assert.equal(
    switchDomainUrl(i18n, 'en.example.com', '/home', 'ja', { domains: bareDomains }),
    '/ja/home',
    'no domain serves ja: a same-host path'
  )
})

test('generateAlternates puts domain locales on their own host', () => {
  const alternates = generateAlternates(i18n, '/home', {
    baseUrl: base,
    locale: 'zh',
    domains: bareDomains,
  })
  assert.equal(alternates.canonical, 'https://zh.example.com/home')
  assert.deepEqual(alternates.languages, {
    en: 'https://en.example.com/home',
    zh: 'https://zh.example.com/home',
    ja: 'https://example.com/ja/home',
    'x-default': 'https://en.example.com/home',
  })
  assert.equal(
    generateAlternates(i18n, '/', { baseUrl: base, domains: bareDomains }).canonical,
    'https://en.example.com/'
  )
})

test('generateSitemap lists domain URLs per locale', () => {
  const entries = generateSitemap(i18n, [{ path: '/home' }], {
    baseUrl: base,
    domains: bareDomains,
  })
  assert.equal(entries[0].url, 'https://en.example.com/home')
  assert.equal(entries[1].url, 'https://zh.example.com/home')
  assert.equal(entries[2].url, 'https://example.com/ja/home')
  assert.equal(entries[0].alternates.languages['x-default'], 'https://en.example.com/home')
})

test('buildPageMetadata og:url is the canonical URL, on its own host', () => {
  const page = buildPageMetadata(i18n, {
    locale: 'zh',
    path: '/home',
    baseUrl: base,
    domains: bareDomains,
  })
  assert.equal(page.openGraph.url, 'https://zh.example.com/home')
  assert.equal(page.openGraph.url, page.alternates.canonical)
})

test('createSeo forwards domain routing to alternates and sitemap', async () => {
  const { createSeo } = await import('../dist/esm/seo.js')
  const seo = createSeo(i18n)
  assert.equal(
    seo.generateAlternates('/home', base, { locale: 'zh', domains: bareDomains }).canonical,
    'https://zh.example.com/home'
  )
  assert.equal(
    seo.generateSitemap([{ path: '/home' }], base, undefined, undefined, bareDomains)[1].url,
    'https://zh.example.com/home'
  )
})

test('generateAlternates serves the default locale bare under as-needed', () => {
  const alternates = generateAlternates(i18n, '/home', {
    baseUrl: base,
    locale: 'en',
    strategy: 'as-needed',
  })
  assert.equal(alternates.canonical, 'https://example.com/home')
  assert.deepEqual(alternates.languages, {
    en: 'https://example.com/home',
    zh: 'https://example.com/zh/home',
    ja: 'https://example.com/ja/home',
    'x-default': 'https://example.com/home',
  })
  assert.equal(
    generateAlternates(i18n, '/', { baseUrl: base, strategy: 'as-needed' }).canonical,
    'https://example.com/'
  )
})

test('generateSitemap lists bare default URLs under as-needed', () => {
  const entries = generateSitemap(i18n, [{ path: '/home' }], {
    baseUrl: base,
    strategy: 'as-needed',
  })
  assert.equal(entries[0].url, 'https://example.com/home')
  assert.equal(entries[1].url, 'https://example.com/zh/home')
  assert.equal(entries[0].alternates.languages['x-default'], 'https://example.com/home')
})

test('buildPageMetadata follows as-needed and drops the large card without an image', () => {
  const page = buildPageMetadata(i18n, {
    locale: 'en',
    path: '/home',
    baseUrl: base,
    strategy: 'as-needed',
  })
  assert.equal(page.alternates.canonical, 'https://example.com/home')
  assert.equal(page.openGraph.url, 'https://example.com/home')
  assert.equal(page.twitter.card, 'summary')

  const withImage = buildPageMetadata(i18n, {
    locale: 'en',
    path: '/home',
    baseUrl: base,
    image: { url: '/og.png' },
  })
  assert.equal(withImage.twitter.card, 'summary_large_image')
})

test('a relative image without a slash still resolves; data: passes through', () => {
  const bare = buildPageMetadata(i18n, {
    locale: 'en',
    path: '/home',
    baseUrl: base,
    image: { url: 'og.png' },
  })
  assert.equal(bare.openGraph.images[0].url, 'https://example.com/og.png')

  const data = buildPageMetadata(i18n, {
    locale: 'en',
    path: '/home',
    baseUrl: base,
    image: { url: 'data:image/png;base64,xx' },
  })
  assert.equal(data.openGraph.images[0].url, 'data:image/png;base64,xx')
})

test('serializeLocaleCookie shares the choice across subdomains when asked', () => {
  assert.equal(
    serializeLocaleCookie('zh', { domain: '.example.com' }),
    'NEXT_LOCALE=zh; path=/; max-age=31536000; samesite=lax; domain=.example.com'
  )
  assert.ok(!serializeLocaleCookie('zh').includes('domain'))
})

test('createSeo forwards the as-needed strategy', async () => {
  const { createSeo } = await import('../dist/esm/seo.js')
  const seo = createSeo(i18n)
  assert.equal(
    seo.generateAlternates('/home', base, { strategy: 'as-needed' }).canonical,
    'https://example.com/home'
  )
  assert.equal(
    seo.generateSitemap([{ path: '/home' }], base, undefined, undefined, undefined, undefined, 'as-needed')[0].url,
    'https://example.com/home'
  )
})

test('generateBreadcrumbJsonLd numbers crumbs from 1 and resolves urls', () => {
  const trail = generateBreadcrumbJsonLd(
    [
      { name: 'Docs', item: '/en/docs' },
      { name: 'Routing', item: 'https://cdn.example.com/r' },
      { name: 'Current' },
    ],
    { baseUrl: base }
  )
  assert.equal(trail['@type'], 'BreadcrumbList')
  assert.deepEqual(trail.itemListElement, [
    { '@type': 'ListItem', position: 1, name: 'Docs', item: 'https://example.com/en/docs' },
    { '@type': 'ListItem', position: 2, name: 'Routing', item: 'https://cdn.example.com/r' },
    { '@type': 'ListItem', position: 3, name: 'Current' },
  ])
})

test('splitSitemapRoutes counts entries, not routes', () => {
  const routes = [{ path: '/a' }, { path: '/b' }, { path: '/c' }, { path: '/d' }, { path: '/e' }]
  // 3 locales: 6 urls a file means 2 routes a chunk.
  assert.deepEqual(splitSitemapRoutes(i18n, routes, 6), [
    [routes[0], routes[1]],
    [routes[2], routes[3]],
    [routes[4]],
  ])
  assert.deepEqual(splitSitemapRoutes(i18n, routes), [routes], 'one file by default')
  assert.deepEqual(splitSitemapRoutes(i18n, []), [])
})

test('serializeSitemap emits loc, lastmod, hreflang and images', () => {
  const xml = serializeSitemap(
    generateSitemap(
      i18n,
      [
        {
          path: '/home?a=1&b=2',
          lastModified: new Date('2024-01-15T00:00:00Z'),
          images: ['/og.png'],
        },
      ],
      { baseUrl: base }
    )
  )
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?><urlset'))
  assert.ok(xml.includes('<loc>https://example.com/en/home?a=1&amp;b=2</loc>'))
  assert.ok(xml.includes('<lastmod>2024-01-15T00:00:00.000Z</lastmod>'))
  assert.ok(
    xml.includes(
      '<xhtml:link rel="alternate" hreflang="zh" href="https://example.com/zh/home?a=1&amp;b=2"/>'
    )
  )
  assert.ok(
    xml.includes('<image:image><image:loc>https://example.com/og.png</image:loc></image:image>')
  )
  assert.ok(xml.includes('xmlns:image='))
})

test('serializeSitemapIndex lists sitemap files', () => {
  assert.equal(
    serializeSitemapIndex([
      { url: 'https://example.com/sitemap/0.xml', lastModified: '2024-01-15' },
      { url: 'https://example.com/sitemap/1.xml' },
    ]),
    '<?xml version="1.0" encoding="UTF-8"?>' +
      '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
      '<sitemap><loc>https://example.com/sitemap/0.xml</loc><lastmod>2024-01-15</lastmod></sitemap>' +
      '<sitemap><loc>https://example.com/sitemap/1.xml</loc></sitemap>' +
      '</sitemapindex>'
  )
})

test('generateSitemap resolves relative images against the origin', () => {
  const entries = generateSitemap(
    i18n,
    [{ path: '/home', images: ['og.png', 'https://cdn.example.com/x.png'] }],
    { baseUrl: base }
  )
  assert.deepEqual(entries[0].images, [
    'https://example.com/og.png',
    'https://cdn.example.com/x.png',
  ])
})

test('createSeo binds splitSitemapRoutes', async () => {
  const { createSeo } = await import('../dist/esm/seo.js')
  const routes = [{ path: '/a' }, { path: '/b' }, { path: '/c' }]
  assert.equal(createSeo(i18n).splitSitemapRoutes(routes, 6).length, 2)
})
test('resolveClientLocale prefers the URL prefix, then the browser', () => {
  assert.equal(resolveClientLocale(i18n, '/zh/home', ['en']), 'zh')
  assert.equal(resolveClientLocale(i18n, '/home', 'zh-CN,zh;q=0.9'), 'zh')
  assert.equal(resolveClientLocale(i18n, '/home', ['ja', 'en']), 'ja')
  assert.equal(resolveClientLocale(i18n, '/home', null), 'en')
  assert.equal(resolveClientLocale(i18n, '/home', 'zh', { preference: 'ja' }), 'ja')
})
// --- basePath -----------------------------------------------------------
// Sub-path deployment: locale logic sees the path inside the base, and every
// target is prefixed back.

test('normalizeBasePath canonicalises, strip/with round-trip', () => {
  assert.equal(normalizeBasePath(undefined), '')
  assert.equal(normalizeBasePath('/'), '')
  assert.equal(normalizeBasePath('docs'), '/docs')
  assert.equal(normalizeBasePath('/docs/'), '/docs')
  assert.equal(stripBasePath('/docs/zh/home', '/docs'), '/zh/home')
  assert.equal(stripBasePath('/docs', '/docs'), '/')
  assert.equal(stripBasePath('/other', '/docs'), null)
  assert.equal(stripBasePath('/docshop/x', '/docs'), null, 'a prefix of a segment is not the base')
  assert.equal(withBasePath('/zh/home', '/docs'), '/docs/zh/home')
  assert.equal(withBasePath('/', '/docs'), '/docs')
  assert.equal(withBasePath('/x', undefined), '/x')
})

test('planLocaleRedirect keeps redirects under the base', () => {
  assert.equal(planLocaleRedirect(i18n, '/docs', 'zh', { basePath: '/docs' }), '/docs/zh')
  assert.equal(planLocaleRedirect(i18n, '/docs/', 'zh', { basePath: '/docs' }), '/docs/zh')
  assert.equal(planLocaleRedirect(i18n, '/docs/foo', 'zh', { basePath: '/docs' }), '/docs/zh/foo')
  assert.equal(planLocaleRedirect(i18n, '/docs/zh/foo', 'zh', { basePath: '/docs' }), null)
  assert.equal(planLocaleRedirect(i18n, '/docs/EN/foo', 'zh', { basePath: '/docs' }), '/docs/en/foo')
  assert.equal(
    planLocaleRedirect(i18n, '/other', 'zh', { basePath: '/docs' }),
    null,
    'outside the base is left alone'
  )
})

test('normalizeLocalePath collapses inside the base', () => {
  assert.equal(
    normalizeLocalePath(i18n, '/docs/en/zh/home', { basePath: '/docs' }),
    '/docs/zh/home'
  )
  assert.equal(normalizeLocalePath(i18n, '/docs/en/home', { basePath: '/docs' }), null)
  assert.equal(normalizeLocalePath(i18n, '/en/zh/home', { basePath: '/docs' }), null)
})

test('stripLocale reads the locale inside the base', () => {
  assert.deepEqual(stripLocale(i18n, '/docs/zh/home', { basePath: '/docs' }), {
    locale: 'zh',
    path: '/home',
  })
  assert.equal(stripLocale(i18n, '/other/zh', { basePath: '/docs' }), null)
})

test('switchLocalePath keeps language links under the base', () => {
  assert.equal(
    switchLocalePath(i18n, '/docs/en/settings', 'zh', { basePath: '/docs' }),
    '/docs/zh/settings'
  )
  assert.equal(switchLocalePath(i18n, '/docs', 'zh', { basePath: '/docs' }), '/docs/zh')
  assert.equal(
    switchLocalePath(i18n, '/docs', 'en', { basePath: '/docs', strategy: 'as-needed' }),
    '/docs'
  )
})

test('resolveClientLocale reads the prefix inside the base', () => {
  assert.equal(resolveClientLocale(i18n, '/docs/zh/home', null, { basePath: '/docs' }), 'zh')
  assert.equal(resolveClientLocale(i18n, '/docs/home', 'zh', { basePath: '/docs' }), 'zh')
})

test('alternates and sitemap are built under the base', () => {
  const alternates = generateAlternates(i18n, '/home', {
    baseUrl: base,
    locale: 'zh',
    basePath: '/docs',
  })
  assert.equal(alternates.canonical, 'https://example.com/docs/zh/home')
  assert.equal(alternates.languages['x-default'], 'https://example.com/docs/en/home')
  const entries = generateSitemap(i18n, [{ path: '/home', images: ['og.png'] }], {
    baseUrl: base,
    basePath: '/docs',
  })
  assert.equal(entries[0].url, 'https://example.com/docs/en/home')
  assert.deepEqual(entries[0].images, ['https://example.com/docs/og.png'])
  assert.equal(entries[0].alternates.languages['zh'], 'https://example.com/docs/zh/home')
})

test('page metadata and robots follow the base', () => {
  const meta = buildPageMetadata(i18n, {
    locale: 'zh',
    path: '/home',
    baseUrl: base,
    basePath: '/docs',
    image: { url: 'og.png' },
  })
  assert.equal(meta.alternates.canonical, 'https://example.com/docs/zh/home')
  assert.equal(meta.openGraph.url, 'https://example.com/docs/zh/home')
  assert.equal(meta.openGraph.images[0].url, 'https://example.com/docs/og.png')
  assert.equal(
    generateRobots({ baseUrl: base, basePath: '/docs' }).sitemap,
    'https://example.com/docs/sitemap.xml'
  )
})
