import test from 'node:test'
import assert from 'node:assert/strict'
import { defineI18n } from '../dist/esm/core.js'
import {
  bounceHtml,
  createRenderPlan,
  localeParams,
  localeRoutes,
  staticLocale,
} from '../dist/esm/render.js'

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
