// Runs the behavioural suite against the CJS output, so the CommonJS build is
// held to the same contract as the ESM one.
const test = require('node:test')
const assert = require('node:assert/strict')
const { defineI18n, getLocaleDirection } = require('@yuzhuc/i18n')
const { i18nStaticParams } = require('@yuzhuc/i18n/next')
const { assertLocaleParam } = require('@yuzhuc/i18n/ssr')

const messages = {
  en: { common: { title: 'Hello', greeting: 'Hi {name}' }, home: { heading: 'Welcome' } },
  zh: { common: { title: '你好', greeting: '你好 {name}' }, home: { heading: '欢迎' } },
}

const i18n = defineI18n({ locales: ['en', 'zh'], defaultLocale: 'en', messages })

test('cjs: translations, namespaces and fallback', () => {
  const t = i18n.createTranslator('zh')
  assert.equal(t('common.title'), '你好')
  assert.equal(t('common.greeting', { name: 'Ada' }), '你好 Ada')
  assert.equal(i18n.createTranslator('zh', 'home')('heading'), '欢迎')
  assert.equal(t('home.multiline'), 'home.multiline')
})

test('cjs: static params', () => {
  assert.deepEqual(i18nStaticParams(i18n)(), [{ locale: 'en' }, { locale: 'zh' }])
})

test('cjs: request scope', () => {
  const { createI18nRuntime } = require('@yuzhuc/i18n/ssr')
  const runtime = createI18nRuntime(i18n)
  assert.equal(runtime.run('zh', () => runtime.t('common.title')), '你好')
  assert.throws(() => runtime.getLocale(), /no request scope/)
})

test('cjs: locale helpers and param validation', () => {
  assert.equal(i18n.resolveLocale('zh-CN'), 'zh')
  assert.equal(getLocaleDirection('ar'), 'rtl')
  assert.equal(assertLocaleParam({ locale: ['en'] }), 'en')
})
