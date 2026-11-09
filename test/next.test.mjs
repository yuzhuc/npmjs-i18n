import test from 'node:test'
import assert from 'node:assert/strict'
import { defineI18n } from '../dist/esm/core.js'
import { selectPluralForm } from '../dist/esm/core.js'
import { getI18n, getI18nLocale, getI18nLocaleOrNull, i18nStaticParams } from '../dist/esm/next.js'

const messages = {
  en: {
    site: { title: { home: 'Home', dashboard: 'Dashboard' } },
    home: { greeting: 'Hello, {name}!', intro: 'Welcome to my website' },
    items: { count: 'one:{count} item|other:{count} items' },
  },
  zh: {
    site: { title: { home: '首页', dashboard: '控制台' } },
    home: { greeting: '你好，{name}！', intro: '欢迎来到我的网站' },
    items: { count: 'other:{count} 个项目' },
  },
  ja: {
    site: { title: { home: 'ホーム' } },
    home: { greeting: 'こんにちは、{name}さん！', intro: '私のウェブサイトへようこそ' },
    items: { count: 'other:{count} 個' },
  },
}

const i18n = defineI18n({ locales: ['en', 'zh', 'ja'], defaultLocale: 'en', messages })

// --- plurals ------------------------------------------------------------

test('plural selects the form and fills in {count}', () => {
  const t = i18n.createTranslator('en')
  assert.equal(t('items.count', {}, { count: 1 }), '1 item')
  assert.equal(t('items.count', {}, { count: 3 }), '3 items')
})

test('a single-form plural message loses its form prefix', () => {
  assert.equal(i18n.createTranslator('zh')('items.count', {}, { count: 3 }), '3 个项目')
  assert.equal(i18n.createTranslator('ja')('items.count', {}, { count: 1 }), '1 個')
})

test('count is harmless on a message with no plural forms', () => {
  assert.equal(i18n.createTranslator('en')('home.intro', {}, { count: 5 }), 'Welcome to my website')
})

test('plural rules cover the non-trivial languages', () => {
  assert.equal(selectPluralForm('one:A|few:B|many:C|other:D', 21, 'ru'), 'A')
  assert.equal(selectPluralForm('one:A|few:B|many:C|other:D', 23, 'ru'), 'B')
  assert.equal(selectPluralForm('one:A|few:B|many:C|other:D', 25, 'ru'), 'C')
  assert.equal(selectPluralForm('zero:A|one:B|two:C|few:D|many:E|other:F', 0, 'ar'), 'A')
  assert.equal(selectPluralForm('zero:A|one:B|two:C|few:D|many:E|other:F', 5, 'ar'), 'D')
  assert.equal(selectPluralForm('one:A|few:B|many:C|other:D', 3, 'pl'), 'B')
})

// --- dev-time key checking ---------------------------------------------

test('missingKeys reports keys a locale did not translate', () => {
  assert.deepEqual(i18n.missingKeys('zh'), [])
  assert.deepEqual(i18n.missingKeys('ja'), ['site.title.dashboard'])
})

// --- [language] segment + Promise params -----------------------------—

test('static params use the configured segment name', async () => {
  assert.deepEqual(i18nStaticParams(i18n)(), [{ locale: 'en' }, { locale: 'zh' }, { locale: 'ja' }])
  assert.deepEqual(i18nStaticParams(i18n, { param: 'language' })(), [
    { language: 'en' },
    { language: 'zh' },
    { language: 'ja' },
  ])
})

test('getI18n awaits a Promise params, like Next.js hands to layouts', async () => {
  const params = Promise.resolve({ language: 'zh' })
  const { t, locale, dictionary } = await getI18n(params, i18n, { param: 'language' })
  assert.equal(locale, 'zh')
  assert.equal(t('home.greeting', { name: '访客' }), '你好，访客！')
  assert.equal(dictionary.home.intro, '欢迎来到我的网站')
})

test('getI18n also accepts plain params and the default segment name', async () => {
  const { locale, t } = await getI18n({ locale: 'ja' }, i18n)
  assert.equal(locale, 'ja')
  assert.equal(t('home.intro'), '私のウェブサイトへようこそ')
})

test('getI18nLocale reads just the locale', async () => {
  assert.equal(await getI18nLocale(Promise.resolve({ language: 'ja' }), i18n, { param: 'language' }), 'ja')
})

test('an unlisted locale resolves to the default instead of throwing', async () => {
  const { locale, t } = await getI18n({ language: 'ko' }, i18n, { param: 'language' })
  assert.equal(locale, 'en')
  assert.equal(t('home.intro'), 'Welcome to my website')
})

test('a missing route param is an actionable error', async () => {
  await assert.rejects(() => getI18n({}, i18n, { param: 'language' }), /missing "language" route param/)
})

test('plural rules follow Intl.PluralRules, including languages with few/many', () => {
  const msg = 'zero:Z|one:A|two:T|few:F|many:M|other:O'
  assert.equal(selectPluralForm(msg, 0, 'fr'), 'A')       // fr: 0 is "one"
  assert.equal(selectPluralForm(msg, 1000000, 'fr'), 'M')  // fr: large is "many"
  assert.equal(selectPluralForm(msg, 3, 'cs'), 'F')        // cs has "few"
  assert.equal(selectPluralForm(msg, 0, 'hi'), 'A')
  assert.equal(selectPluralForm(msg, 21, 'ru'), 'A')
  assert.equal(selectPluralForm(msg, 23, 'ru'), 'F')
  assert.equal(selectPluralForm(msg, 2, 'ar'), 'T')
  assert.equal(selectPluralForm(msg, 15, 'ar'), 'M')
})

test('getI18n reuses one translator per locale', async () => {
  const first = await getI18n({ locale: 'zh' }, i18n)
  const second = await getI18n({ locale: 'zh' }, i18n)
  assert.equal(first.t, second.t, 'pure translators should be shared, not rebuilt per call')
  const other = await getI18n({ locale: 'en' }, i18n)
  assert.notEqual(first.t, other.t)
})

// --- unknown locales ---------------------------------------------------
// In a route the fallback is a trap: with Cache Components an unlisted param
// is rendered on demand and cached, so /fr would pin the default locale's
// content under a French URL. Callers get a null to turn into notFound().

test('getI18nLocaleOrNull returns null for an undeclared locale', async () => {
  assert.equal(await getI18nLocaleOrNull({ language: 'zh' }, i18n, { param: 'language' }), 'zh')
  assert.equal(await getI18nLocaleOrNull({ language: 'fr' }, i18n, { param: 'language' }), null)
  assert.equal(await getI18nLocaleOrNull(Promise.resolve({ locale: 'en' }), i18n), 'en')
})

test('getI18n still falls back, so callers can choose either behaviour', async () => {
  const { locale } = await getI18n({ language: 'fr' }, i18n, { param: 'language' })
  assert.equal(locale, 'en')
})

test('localeMetadata resolves the locale and builds the whole Metadata object', async () => {
  const { localeMetadata } = await import('../dist/esm/next.js')
  const meta = await localeMetadata(i18n, { locale: 'zh' }, {
    path: '/home',
    baseUrl: 'https://example.com',
    siteName: 'My Site',
    image: { url: '/og.png', width: 1200, height: 630 },
    build: ({ t, locale }) => ({ title: t('site.title.home'), description: locale }),
  })

  assert.equal(meta.title, '首页')
  assert.equal(meta.description, 'zh')
  assert.equal(meta.alternates.canonical, 'https://example.com/zh/home')
  assert.equal(meta.alternates.languages['x-default'], 'https://example.com/en/home')
  assert.deepEqual(meta.openGraph.images, [
    { url: 'https://example.com/og.png', width: 1200, height: 630 },
  ])
})

test('localeMetadata works without a build callback', async () => {
  const { localeMetadata } = await import('../dist/esm/next.js')
  const meta = await localeMetadata(i18n, { locale: 'en' }, { path: '/' })
  assert.equal(meta.title, undefined)
  assert.equal(meta.alternates.canonical, '/en')
})

test('localeMetadata strict refuses an undeclared locale', async () => {
  const { localeMetadata } = await import('../dist/esm/next.js')

  const loose = await localeMetadata(i18n, { locale: 'fr' }, { path: '/home' })
  assert.equal(loose.alternates.canonical, '/en/home', 'without strict it falls back')

  const strict = await localeMetadata(i18n, { locale: 'fr' }, { path: '/home', strict: true })
  assert.deepEqual(strict, {}, 'strict returns no metadata at all')

  const known = await localeMetadata(i18n, { locale: 'zh' }, { path: '/home', strict: true })
  assert.equal(known.alternates.canonical, '/zh/home')
})

test('createLocaleMiddleware redirects with a plain Response', async () => {
  const { createLocaleMiddleware } = await import('../dist/esm/next.js')
  const middleware = createLocaleMiddleware(i18n, { landingPath: '/dashboard' })

  const response = middleware(
    new Request('http://localhost/', { headers: { 'accept-language': 'zh-CN,zh;q=0.9' } })
  )
  assert.equal(response.status, 307)
  assert.equal(response.headers.get('location'), 'http://localhost/zh/dashboard')
  assert.equal(response.headers.get('vary'), 'Accept-Language')
})

test('createLocaleMiddleware prefers the cookie and keeps the query', async () => {
  const { createLocaleMiddleware } = await import('../dist/esm/next.js')
  const middleware = createLocaleMiddleware(i18n, { landingPath: '/dashboard' })

  const response = middleware(
    new Request('http://localhost/foo?x=1', {
      headers: { 'accept-language': 'en-US', cookie: 'NEXT_LOCALE=ja' },
    })
  )
  assert.equal(response.headers.get('location'), 'http://localhost/ja/foo?x=1')
})

test('createLocaleMiddleware leaves localised and reserved paths alone', async () => {
  const { createLocaleMiddleware } = await import('../dist/esm/next.js')
  const middleware = createLocaleMiddleware(i18n)

  for (const path of ['/zh/home', '/_next/static/a.js', '/api/users', '/favicon.ico']) {
    assert.equal(
      middleware(new Request(`http://localhost${path}`, { headers: { 'accept-language': 'zh' } })),
      undefined,
      `${path} must not redirect`
    )
  }
})

test('createLocaleMiddleware status is configurable', async () => {
  const { createLocaleMiddleware } = await import('../dist/esm/next.js')
  const middleware = createLocaleMiddleware(i18n, { status: 308 })
  const response = middleware(new Request('http://localhost/', { headers: { 'accept-language': 'zh' } }))
  assert.equal(response.status, 308)
})
