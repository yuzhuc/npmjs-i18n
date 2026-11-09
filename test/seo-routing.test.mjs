import test from 'node:test'
import assert from 'node:assert/strict'
import { defineI18n } from '../dist/esm/core.js'
import {
  buildPageMetadata,
  generateAlternates,
  generateRobots,
  generateSitemap,
  getBaseUrl,
} from '../dist/esm/seo.js'
import {
  LOCALE_COOKIE,
  negotiateLocale,
  parseAcceptLanguage,
  normalizeLocalePath,
  planLocaleRedirect,
  readLocaleCookie,
  stripLocale,
  switchLocalePath,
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

// --- migration aliases -------------------------------------------------

test('aliases match their canonical functions', async () => {
  const core = await import('../dist/esm/core.js')
  assert.equal(core.interpolate('Hi {n}', { n: 1 }), 'Hi 1')
  assert.deepEqual(core.getNestedValue({ a: { b: 'x' } }, 'a.b'), 'x')
  assert.deepEqual(core.deepCompareKeys({ a: 'x' }, {}), ['a'])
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
