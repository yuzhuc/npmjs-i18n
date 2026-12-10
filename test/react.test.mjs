import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { defineI18n } from '../dist/esm/core.js'
import { I18nProvider, useLocale, useTranslations } from '../dist/esm/react.js'
import { Trans } from '../dist/esm/react-trans.js'
import messages from './fixtures/messages.mjs'

const i18n = defineI18n({ locales: ['en', 'zh'], defaultLocale: 'en', messages })

function render(node) {
  return renderToStaticMarkup(node)
}

function Page({ locale, namespace }) {
  const t = useTranslations(i18n, namespace)
  const current = useLocale()
  return createElement('p', { 'data-locale': current }, t('common.title'))
}

function withProvider(locale, child) {
  return createElement(I18nProvider, { locale, messages: i18n.getMessages(locale) }, child)
}

test('provider exposes locale and translations', () => {
  assert.equal(render(withProvider('zh', createElement(Page, {})), ), '<p data-locale="zh">你好</p>')
  assert.equal(render(withProvider('en', createElement(Page, {})), ), '<p data-locale="en">Hello</p>')
})

test('namespace-scoped hook reads relative keys', () => {
  function Heading() {
    const t = useTranslations(i18n, 'home')
    return createElement('p', null, t('heading'))
  }
  assert.equal(render(withProvider('zh', createElement(Heading))), '<p>欢迎</p>')
})

test('hook outside the provider throws', () => {
  assert.throws(() => render(createElement(Page, {})), /outside <I18nProvider>/)
})

test('Trans renders text nodes around supplied components', () => {
  function Intro() {
    const t = useTranslations(i18n, 'home')
    return createElement(Trans, {
      t,
      id: 'intro',
      components: {
        b: createElement('strong', null, 'this'),
        link: createElement('a', { href: '/x' }, 'that'),
      },
    })
  }
  const html = render(withProvider('en', createElement(Intro)))
  assert.equal(html, 'Read <strong>this</strong> and <a href="/x">that</a>.')
})

test('Trans without components renders the raw message', () => {
  const t = i18n.createTranslator('en')
  const html = render(createElement(I18nProvider, { locale: 'en', messages: i18n.getMessages('en') },
    createElement(Trans, { t, id: 'common.title' })))
  assert.equal(html, 'Hello')
})

test('Trans text mode renders a translated string with components', () => {
  const html = render(
    createElement(I18nProvider, { locale: 'en', messages: i18n.getMessages('en') },
      createElement(Trans, { text: 'Welcome <b>home</b>', components: { b: createElement('strong') } })))
  assert.equal(html, 'Welcome <strong>home</strong>')
})

test('Trans text mode works without a provider', () => {
  assert.equal(render(createElement(Trans, { text: 'plain text' })), 'plain text')
})

test('Trans interpolates values in text mode', () => {
  const html = render(createElement(Trans, { text: 'Hi {name}', values: { name: 'Ada' } }))
  assert.equal(html, 'Hi Ada')
})

test('Trans supports self-closing tags', () => {
  const html = render(createElement(Trans, {
    text: 'A<br/>B',
    components: { br: createElement('br') },
  }))
  assert.equal(html, 'A<br/>B')
})

test('Trans accepts a render-prop component that receives the inner text', () => {
  const html = render(createElement(Trans, {
    text: 'click <b>here</b>',
    components: { b: (children) => createElement('b', { className: 'hi' }, children) },
  }))
  assert.equal(html, 'click <b class="hi">here</b>')
})

test('Trans nests tags', () => {
  const html = render(createElement(Trans, {
    text: 'a <b>bold <i>it</i></b> c',
    components: { b: createElement('b'), i: createElement('i') },
  }))
  assert.equal(html, 'a <b>bold <i>it</i></b> c')
})

test('Trans degrades on malformed markup instead of throwing', () => {
  const components = { b: createElement('b') }
  assert.equal(render(createElement(Trans, { text: 'a <b>x', components })), 'a <b>x</b>')
  assert.equal(render(createElement(Trans, { text: 'a </b> x', components })), 'a &lt;/b&gt; x')
  assert.equal(render(createElement(Trans, { text: 'a < b', components })), 'a &lt; b')
})

test('Trans keeps unknown tags literal', () => {
  const html = render(createElement(Trans, { text: 'x <foo>y</foo> z', components: { b: createElement('b') } }))
  assert.equal(html, 'x &lt;foo&gt;y&lt;/foo&gt; z')
})

test('createTrans pre-binds components', async () => {
  const { createTrans } = await import('../dist/esm/react-trans.js')
  const trans = createTrans({ b: createElement('strong') })
  assert.equal(render(trans('Read <b>this</b>.')), 'Read <strong>this</strong>.')
  const t = i18n.createTranslator('zh')
  assert.equal(render(trans({ t, id: 'common.title' })), '你好')
})

test('useTrans binds the provider translator and a namespace', async () => {
  const { useTrans } = await import('../dist/esm/react.js')
  const { createElement: h } = await import('react')

  function Intro() {
    const trans = useTrans(i18n, 'home')
    return h('p', null, trans('intro', { components: { b: h('strong') } }))
  }

  const html = render(createElement(I18nProvider, { locale: 'en', messages: i18n.getMessages('en') }, createElement(Intro)))
  assert.equal(html, '<p>Read <strong>this</strong> and &lt;link&gt;that&lt;/link&gt;.</p>')
})

test('useI18n exposes locale and dictionary', async () => {
  const { useI18n } = await import('../dist/esm/react.js')
  function Probe() {
    const { locale, dir, dictionary } = useI18n()
    return createElement('p', { 'data-locale': locale, 'data-dir': dir }, dictionary.common.title)
  }
  const html = render(createElement(I18nProvider, { locale: 'zh', messages: i18n.getMessages('zh') }, createElement(Probe)))
  assert.equal(html, '<p data-locale="zh" data-dir="ltr">你好</p>')
  const rtl = render(
    createElement(
      I18nProvider,
      { locale: 'ar', messages: { common: { title: 'مرحبا' } } },
      createElement(Probe)
    )
  )
  assert.equal(rtl, '<p data-locale="ar" data-dir="rtl">مرحبا</p>')
})

test('useDictionary keeps the type when given an i18n instance', async () => {
  // Type-level: the call compiles and reads a known key.
  const { useDictionary } = await import('../dist/esm/react.js')
  function Probe() {
    const dictionary = useDictionary(i18n)
    return createElement('p', null, dictionary.common.title)
  }
  assert.equal(render(createElement(I18nProvider, { locale: 'en', messages: i18n.getMessages('en') }, createElement(Probe))), '<p>Hello</p>')
})

test('useFormatter binds the locale and an optional timeZone', async () => {
  const { useFormatter } = await import('../dist/esm/react.js')
  function Probe() {
    const fmt = useFormatter({ timeZone: 'UTC' })
    return createElement('p', null, fmt.date(new Date('2024-01-15T23:30:00Z'), 'short'))
  }
  const html = render(
    createElement(I18nProvider, { locale: 'en-US', messages: i18n.getMessages('en') }, createElement(Probe))
  )
  assert.equal(html, '<p>1/15/2024</p>')
})

test('Trans picks an inline plural form from values.count', () => {
  const plural = defineI18n({
    locales: ['en'],
    defaultLocale: 'en',
    messages: { en: { items: 'one:{count} item|other:{count} items' } },
  })
  const t = plural.createTranslator('en')

  assert.equal(render(createElement(Trans, { t, id: 'items', values: { count: 3 } })), '3 items')
  assert.equal(render(createElement(Trans, { t, id: 'items', options: { count: 1 } })), '1 item')
  assert.equal(
    render(createElement(Trans, { t, id: 'items', values: { count: 1 }, components: {} })),
    '1 item'
  )
})

test('Trans passes options through to the formatter', () => {
  const timed = defineI18n({
    locales: ['en'],
    defaultLocale: 'en',
    messages: { en: { when: 'at {d, time, short}' } },
  })
  const t = timed.createTranslator('en')
  const html = render(
    createElement(Trans, {
      t,
      id: 'when',
      values: { d: new Date('2024-01-15T23:30:00Z') },
      options: { timeZone: 'UTC' },
    })
  )
  assert.equal(html, 'at 11:30 PM')
})

test('TransFromContext looks the message up through the provider', async () => {
  const { TransFromContext } = await import('../dist/esm/react.js')
  function Probe() {
    return createElement(TransFromContext, { id: 'home.intro', components: { b: createElement('b'), link: createElement('a', { href: '/x' }) } })
  }
  const html = render(
    createElement(I18nProvider, { locale: 'en', messages: i18n.getMessages('en') }, createElement(Probe))
  )
  assert.match(html, /<b>this<\/b>/)
  assert.match(html, /<a href="\/x">that<\/a>/)
})

test('useTranslator returns the same { t } shape as the server helpers', async () => {
  const { useTranslator } = await import('../dist/esm/react.js')
  function Probe() {
    const { t } = useTranslator(i18n)
    return createElement('p', null, t('common.title'))
  }
  const html = render(
    createElement(I18nProvider, { locale: 'zh', messages: i18n.getMessages('zh') }, createElement(Probe))
  )
  assert.equal(html, '<p>你好</p>')
})

test('useLocaleStore follows the store and keeps the translator', async () => {
  const { createLocaleStore } = await import('../dist/esm/render.js')
  const { useLocaleStore } = await import('../dist/esm/react.js')

  const store = createLocaleStore(i18n, { locale: 'zh', persist: false })
  function View() {
    const { locale, t, setLocale } = useLocaleStore(store)
    return createElement('p', null, `${locale}|${t('common.title')}|${typeof setLocale}`)
  }

  assert.equal(render(createElement(View)), '<p>zh|你好|function</p>')
  store.setLocale('en')
  assert.equal(render(createElement(View)), '<p>en|Hello|function</p>')
})

test('Trans treats prototype names as unknown tags', () => {
  const html = render(createElement(Trans, {
    text: 'x <constructor>y</constructor> z',
    components: { b: createElement('b') },
  }))
  assert.equal(html, 'x &lt;constructor&gt;y&lt;/constructor&gt; z')
})

test('I18nProvider forwards onMissing', () => {
  const seen = []
  function Probe() {
    const t = useTranslations(i18n)
    return createElement('p', null, t('nope'))
  }
  const html = render(
    createElement(I18nProvider, {
      locale: 'en',
      messages: i18n.getMessages('en'),
      onMissing: (info) => seen.push(info),
    }, createElement(Probe))
  )
  assert.equal(html, '<p>nope</p>')
  assert.deepEqual(seen, [{ locale: 'en', key: 'nope' }])
})

test('useLazyLocale reads the switch state', async () => {
  const { createLocaleSwitch } = await import('../dist/esm/core.js')
  const { useLazyLocale } = await import('../dist/esm/react.js')
  function Probe({ localeSwitch }) {
    const { locale, isLoading } = useLazyLocale(localeSwitch)
    return createElement('p', null, `${locale}:${isLoading}`)
  }
  const localeSwitch = createLocaleSwitch({ initialLocale: 'en', loadLocale: async (l) => l })
  assert.equal(render(createElement(Probe, { localeSwitch })), '<p>en:false</p>')
})

test('Trans accepts tag names like the Vue version', () => {
  assert.equal(
    render(createElement(Trans, { text: 'Welcome <b>home</b>', components: { b: 'strong' } })),
    'Welcome <strong>home</strong>'
  )
  assert.equal(
    render(createElement(Trans, { text: 'A<br/>B', components: { br: 'br' } })),
    'A<br/>B'
  )
})