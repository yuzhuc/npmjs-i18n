// Renders through the CJS React build and checks the directive survived there
// too: a client component that lost 'use client' would still render, so the
// only observable difference is the marker itself.
const test = require('node:test')
const assert = require('node:assert/strict')
const { createElement } = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const { I18nProvider, useLocale, useTranslations } = require('@yuzhuc/i18n/react')
const { Trans } = require('@yuzhuc/i18n/react-trans')
const { defineI18n } = require('@yuzhuc/i18n')

const messages = {
  en: { common: { title: 'Hello' }, home: { intro: 'Read <b>this</b>.' } },
  zh: { common: { title: '你好' }, home: { intro: '阅读<b>这篇</b>。' } },
}

const i18n = defineI18n({ locales: ['en', 'zh'], defaultLocale: 'en', messages })

function Page() {
  const t = useTranslations(i18n)
  const locale = useLocale()
  return createElement('p', { 'data-locale': locale }, t('common.title'))
}

function render(node) {
  return renderToStaticMarkup(node)
}

const provider = (locale, child) =>
  createElement(I18nProvider, { locale, messages: i18n.getMessages(locale) }, child)

test('cjs react: provider, hooks and locale', () => {
  assert.equal(render(provider('zh', createElement(Page))), '<p data-locale="zh">你好</p>')
  assert.equal(render(provider('en', createElement(Page))), '<p data-locale="en">Hello</p>')
})

test('cjs react: namespace-scoped hook reads relative keys', () => {
  function Intro() {
    const t = useTranslations(i18n, 'home')
    return createElement('p', null, t('intro'))
  }
  assert.equal(render(provider('en', createElement(Intro))), '<p>Read &lt;b&gt;this&lt;/b&gt;.</p>')
})

test('cjs react: Trans maps tags to components', () => {
  function Intro() {
    const t = useTranslations(i18n, 'home')
    return createElement(Trans, { t, id: 'intro', components: { b: createElement('strong') } })
  }
  assert.equal(render(provider('en', createElement(Intro))), 'Read <strong>this</strong>.')
})

test('cjs react: hook outside the provider throws', () => {
  assert.throws(() => render(createElement(Page)), /outside <I18nProvider>/)
})
