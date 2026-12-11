import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { defineI18n } from '../dist/esm/core.js'
import {
  bounceHtml,
  createIsrPlan,
  createPprPlan,
  createRenderPlan,
  createSsgPlan,
  localeParams,
  localeRoutes,
  rootRedirectScript,
  staticLocale,
} from '../dist/esm/render.js'
import { planLocaleRedirect } from '../dist/esm/routing.js'

const i18n = defineI18n({
  locales: ['en', 'zh', 'ja'],
  defaultLocale: 'en',
  messages: { en: {}, zh: {}, ja: {} },
})

test('localeParams yields one param per locale, under any segment name', () => {
  assert.deepEqual(localeParams(i18n), [{ locale: 'en' }, { locale: 'zh' }, { locale: 'ja' }])
  assert.deepEqual(localeParams(i18n, { param: 'language' }), [
    { language: 'en' },
    { language: 'zh' },
    { language: 'ja' },
  ])
})

test('localeRoutes prefixes every path for every locale', () => {
  assert.deepEqual(localeRoutes(i18n, ['/about']), [
    '/en/about',
    '/zh/about',
    '/ja/about',
  ])
})

test('localeRoutes sends a bare root to the landing path', () => {
  assert.deepEqual(localeRoutes(i18n, ['/'], { landingPath: '/dashboard' }), [
    '/en/dashboard',
    '/zh/dashboard',
    '/ja/dashboard',
  ])
  assert.deepEqual(localeRoutes(i18n, ['/'], { trailingSlash: 'always' }), [
    '/en/',
    '/zh/',
    '/ja/',
  ])
})

test('staticLocale refuses a prefix that was never built', () => {
  assert.equal(staticLocale(i18n, 'zh'), 'zh')
  assert.equal(staticLocale(i18n, 'fr'), null)
  assert.equal(staticLocale(i18n, 'EN'), null, 'case matters for a built URL')
  assert.equal(staticLocale(i18n, null), null)
})

test('the ssg plan prerenders and rejects unknown locales', () => {
  const plan = createRenderPlan(i18n, 'ssg', { paths: ['/', '/about'], landingPath: '/dashboard' })
  assert.equal(plan.mode, 'ssg')
  assert.equal(plan.dynamicParams, false)
  assert.deepEqual(plan.params, [{ locale: 'en' }, { locale: 'zh' }, { locale: 'ja' }])
  assert.deepEqual(plan.routes, [
    '/en/dashboard',
    '/en/about',
    '/zh/dashboard',
    '/zh/about',
    '/ja/dashboard',
    '/ja/about',
  ])
  assert.equal(plan.resolveLocale('fr'), null)
})

test('the isr plan prerenders but renders unlisted locales on demand', () => {
  const plan = createRenderPlan(i18n, 'isr', { paths: ['/about'] })
  assert.equal(plan.dynamicParams, true)
  assert.deepEqual(plan.routes, ['/en/about', '/zh/about', '/ja/about'])
  assert.equal(plan.resolveLocale('fr'), null, 'the caller must 404 instead of caching the fallback')
})

test('ssr and csr plans have nothing to prerender and fall back on unknown input', () => {
  for (const mode of ['ssr', 'csr']) {
    const plan = createRenderPlan(i18n, mode)
    assert.deepEqual(plan.params, [])
    assert.deepEqual(plan.routes, [])
    assert.equal(plan.dynamicParams, false)
    assert.equal(plan.resolveLocale('fr'), 'en', 'a request-scoped render falls back')
  }
})
test('bounceHtml emits a noindex refresh page', () => {
  const html = bounceHtml('/zh/dashboard')
  assert.match(html, /<html lang="zh">/)
  assert.match(html, /<meta name="robots" content="noindex" \/>/)
  assert.match(html, /<meta http-equiv="refresh" content="0;url=\/zh\/dashboard" \/>/)
  assert.match(html, /<link rel="canonical" href="\/zh\/dashboard" \/>/)
  const delayed = bounceHtml('/x', { delay: 1, lang: 'en' })
  assert.match(delayed, /<html lang="en">/)
  assert.match(delayed, /content="1;url=\/x"/)
  assert.match(bounceHtml('/a"b'), /&quot;/)
})

test('localeRoutes lists routes under the base', () => {
  assert.deepEqual(
    localeRoutes(i18n, ['/', '/about'], { landingPath: '/dashboard', basePath: '/docs' }),
    [
      '/docs/en/dashboard',
      '/docs/en/about',
      '/docs/zh/dashboard',
      '/docs/zh/about',
      '/docs/ja/dashboard',
      '/docs/ja/about',
    ]
  )
  assert.deepEqual(localeRoutes(i18n, ['/'], { basePath: '/docs', strategy: 'as-needed' }), [
    '/docs',
    '/docs/zh',
    '/docs/ja',
  ])
})


// --- rootRedirectScript -------------------------------------------------

function runRedirect(source, { cookie = '', languages, language = '', search = '' } = {}) {
  let replaced = null
  const sandbox = {
    document: { cookie },
    navigator: languages === undefined ? { language } : { languages, language },
    location: { search, replace: (url) => { replaced = url } },
  }
  vm.createContext(sandbox)
  vm.runInContext(source, sandbox)
  return replaced
}

test('rootRedirectScript negotiates cookie, browser, default', () => {
  const shell = rootRedirectScript(i18n, { landingPath: '/dashboard' })
  assert.equal(runRedirect(shell, { cookie: 'NEXT_LOCALE=zh' }), '/zh/dashboard')
  assert.equal(runRedirect(shell, { cookie: 'a=1; NEXT_LOCALE=JA; b=2' }), '/ja/dashboard')
  assert.equal(runRedirect(shell, { cookie: 'NEXT_LOCALE=fr', languages: ['zh'] }), '/zh/dashboard')
  assert.equal(runRedirect(shell, { cookie: 'NEXT_LOCALE=%', languages: ['zh'] }), '/zh/dashboard')
  assert.equal(runRedirect(shell, { languages: ['zh'] }), '/zh/dashboard')
  assert.equal(runRedirect(shell, { languages: ['en-US'] }), '/en/dashboard')
  assert.equal(runRedirect(shell, { languages: ['fr-FR', 'ja-JP'] }), '/ja/dashboard')
  assert.equal(runRedirect(shell, { languages: [] }), '/en/dashboard')
  assert.equal(runRedirect(shell, { language: 'zh-TW' }), '/zh/dashboard')
  assert.equal(runRedirect(shell, { languages: ['zh'], search: '?utm=x' }), '/zh/dashboard?utm=x')
})

test('rootRedirectScript agrees with planLocaleRedirect on realistic input', () => {
  const shell = rootRedirectScript(i18n, { landingPath: '/dashboard' })
  const cookies = [null, 'en', 'zh', 'EN', 'fr', 'zh-TW']
  const lists = [[], ['en'], ['zh'], ['en-US'], ['zh-CN', 'en'], ['fr', 'ja'], ['ja-JP', 'en-US']]
  for (const preference of cookies) {
    for (const languages of lists) {
      const expected = planLocaleRedirect(i18n, '/', languages.join(','), { preference, landingPath: '/dashboard' })
      const got = runRedirect(shell, { cookie: preference === null ? '' : 'NEXT_LOCALE=' + preference, languages })
      assert.equal(got, expected, 'cookie=' + preference + ' langs=' + languages)
    }
  }
})

test('rootRedirectScript honors as-needed, basePath and escaping', () => {
  const bare = rootRedirectScript(i18n, { landingPath: '/dashboard', strategy: 'as-needed' })
  assert.equal(runRedirect(bare, { languages: ['en'] }), '/dashboard')
  assert.equal(runRedirect(bare, { languages: ['zh'] }), '/zh/dashboard')
  const bareRoot = rootRedirectScript(i18n, { strategy: 'as-needed' })
  assert.equal(runRedirect(bareRoot, { languages: ['en'] }), '/')
  const based = rootRedirectScript(i18n, { landingPath: '/dashboard', basePath: '/docs' })
  assert.equal(runRedirect(based, { languages: ['zh'] }), '/docs/zh/dashboard')
  const brk = '</scr' + 'ipt>'
  const evil = rootRedirectScript(
    { locales: ['en' + brk + '<script>alert(1)' + brk, 'zh'], defaultLocale: 'en' },
    { landingPath: '/x' + brk }
  )
  assert.doesNotMatch(evil, /<\/script/i)
  assert.ok(!evil.includes('<!--'))
  assert.equal(runRedirect(evil, { languages: ['zh'] }), '/zh/x' + brk)
})

test('the ppr plan matches ssg: the shell needs a build-time locale', () => {
  const plan = createPprPlan(i18n, { paths: ['/about'] })
  assert.equal(plan.mode, 'ppr')
  assert.equal(plan.dynamicParams, false)
  assert.deepEqual(plan.params, [{ locale: 'en' }, { locale: 'zh' }, { locale: 'ja' }])
})

test('every mode shares one implementation', () => {
  for (const mode of ['ssg', 'isr', 'ppr', 'ssr', 'csr']) {
    assert.equal(createRenderPlan(i18n, mode).mode, mode)
  }
})

test('the ssg plan lists bare paths for the default locale under as-needed', () => {
  const plan = createSsgPlan(i18n, { paths: ['/', '/about'], landingPath: '/dashboard', strategy: 'as-needed' })
  assert.deepEqual(plan.routes, [
    '/dashboard',
    '/about',
    '/zh/dashboard',
    '/zh/about',
    '/ja/dashboard',
    '/ja/about',
  ])
})

test('as-needed without a landing path keeps the bare root', () => {
  const plan = createSsgPlan(i18n, { strategy: 'as-needed' })
  assert.deepEqual(plan.routes, ['/', '/zh', '/ja'])
  assert.deepEqual(createIsrPlan(i18n, { paths: ['/about'] }).routes, ['/en/about', '/zh/about', '/ja/about'])
})
