import test from 'node:test'
import assert from 'node:assert/strict'
import { defineI18n } from '../dist/esm/core.js'
import {
  createIsrPlan,
  createPprPlan,
  createRenderPlan,
  createSsgPlan,
  isrLocale,
} from '../dist/esm/render.js'
import { getI18n } from '../dist/esm/next.js'

const i18n = defineI18n({
  locales: ['en', 'zh'],
  defaultLocale: 'en',
  messages: { en: { hi: 'Hi' }, zh: { hi: '你好' } },
})

test('the ssg plan prerenders every locale and rejects unknown ones', () => {
  const plan = createSsgPlan(i18n, { paths: ['/', '/about'], landingPath: '/dashboard' })

  assert.equal(plan.mode, 'ssg')
  assert.equal(plan.dynamicParams, false)
  assert.deepEqual(plan.params, [{ locale: 'en' }, { locale: 'zh' }])
  assert.deepEqual(plan.routes, ['/en/dashboard', '/en/about', '/zh/dashboard', '/zh/about'])
  assert.equal(plan.resolveLocale('fr'), null)
})

test('the isr plan keeps prerendering but renders unlisted urls on demand', () => {
  const plan = createIsrPlan(i18n, { paths: ['/about'] })

  assert.equal(plan.mode, 'isr')
  assert.equal(plan.dynamicParams, true)
  assert.deepEqual(plan.routes, ['/en/about', '/zh/about'])
  assert.equal(plan.resolveLocale('fr'), null, 'the caller must 404 instead of caching the fallback')
})

test('isrLocale is the guard to call before rendering', () => {
  assert.equal(isrLocale(i18n, 'zh'), 'zh')
  assert.equal(isrLocale(i18n, 'fr'), null)
})

test('the ppr plan matches ssg: the shell needs a build-time locale', () => {
  const plan = createPprPlan(i18n, { paths: ['/about'] })
  assert.equal(plan.mode, 'ppr')
  assert.equal(plan.dynamicParams, false)
  assert.deepEqual(plan.params, [{ locale: 'en' }, { locale: 'zh' }])
})

test('every mode shares one implementation', () => {
  for (const mode of ['ssg', 'isr', 'ppr', 'ssr', 'csr']) {
    assert.equal(createRenderPlan(i18n, mode).mode, mode)
  }
})

test('a prerendered page can resolve its dictionary at build time', async () => {
  const { locale } = await getI18n({ locale: 'zh' }, i18n)
  assert.equal(i18n.getMessages(locale).hi, '你好', 'build-time rendering uses the real dictionary')
})
