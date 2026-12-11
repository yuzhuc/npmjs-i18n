import test from 'node:test'
import assert from 'node:assert/strict'
import { createApp, createSSRApp, h } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { defineI18n } from '../dist/esm/core.js'
import {
  createI18nPlugin,
  Trans,
  useFormatter,
  useI18n,
  useLocale,
  useTranslations,
} from '../dist/esm/vue.js'
import messages from './fixtures/messages.mjs'

const i18n = defineI18n({ locales: ['en', 'zh'], defaultLocale: 'en', messages })

function withPlugin(locale) {
  const app = createApp({})
  app.use(createI18nPlugin(i18n, locale === undefined ? {} : { locale }))
  return app
}

test('the plugin provides a reactive locale and translator', () => {
  const app = withPlugin('zh')
  const context = app.runWithContext(() => useI18n())

  assert.equal(context.locale.value, 'zh')
  assert.equal(context.t('common.title'), '你好')
  assert.equal(context.dictionary.value.common.title, '你好')
  assert.equal(context.dir.value, 'ltr')

  context.setLocale('en')
  assert.equal(context.locale.value, 'en')
  assert.equal(context.t('common.title'), 'Hello')
})

test('useTranslations follows the current locale', () => {
  const app = withPlugin('en')
  const { locale, t } = app.runWithContext(() => ({ locale: useLocale(), t: useTranslations(i18n) }))

  assert.equal(t('common.title'), 'Hello')
  locale.value = 'zh'
  assert.equal(t('common.title'), '你好')
})

test('setLocale resolves an unknown locale to the default', () => {
  const app = withPlugin('zh')
  const context = app.runWithContext(() => useI18n())
  context.setLocale('fr')
  assert.equal(context.locale.value, 'en')
})

test('useFormatter recomputes with the locale', () => {
  const app = withPlugin('en')
  const formatter = app.runWithContext(() => useFormatter({ timeZone: 'UTC' }))
  assert.equal(formatter.value.date(new Date('2024-01-15T12:00:00Z'), 'short'), '1/15/2024')
})

test('a composable outside an app throws a useful error', () => {
  assert.throws(() => useI18n(), /createI18nPlugin/)
})

test('$t is available on the app for templates', () => {
  const app = withPlugin('zh')
  assert.equal(app.config.globalProperties.$t('common.title'), '你好')
  app.config.globalProperties.$i18n.setLocale('en')
  assert.equal(app.config.globalProperties.$t('common.title'), 'Hello')
})

test('Trans renders rich text through the components map', async () => {
  const app = createSSRApp({
    render: () =>
      h(Trans, {
        t: i18n.createTranslator('en'),
        id: 'home.intro',
        components: { b: 'strong', link: 'a' },
      }),
  })
  app.use(createI18nPlugin(i18n, { locale: 'en' }))

  const html = await renderToString(app)
  assert.match(html, /Read <strong>this<\/strong> and <a>that<\/a>\./)
})

test('Trans accepts literal text with values', async () => {
  const app = createSSRApp({
    render: () => h(Trans, { text: 'Hi <b>{name}</b>', values: { name: 'Ada' }, components: { b: 'strong' } }),
  })
  const html = await renderToString(app)
  assert.ok(html.includes('<strong>Ada</strong>'), html)
})

test('an unknown tag stays literal instead of throwing', async () => {
  const app = createSSRApp({
    render: () => h(Trans, { text: 'a <i>b</i>', components: {} }),
  })
  const html = await renderToString(app)
  assert.ok(html.includes('&lt;i&gt;b&lt;/i&gt;'), html)
})

test('the router option redirects unprefixed paths and syncs the URL locale', () => {
  const previous = globalThis.navigator
  const previousWindow = globalThis.window
  globalThis.window = {}
  Object.defineProperty(globalThis, 'navigator', {
    value: { languages: ['zh-CN'], language: 'zh-CN' },
    configurable: true,
  })
  try {
    const router = {
      guard: undefined,
      beforeEach(guard) {
        this.guard = guard
      },
    }
    const app = { provide() {}, config: { globalProperties: {} } }
    createI18nPlugin(i18n, { locale: 'en', router, landingPath: '/dashboard' }).install(app)

    assert.deepEqual(router.guard({ path: '/', params: {} }), { path: '/zh/dashboard' })

    assert.equal(router.guard({ path: '/en/home', params: { locale: 'en' } }), undefined)
    assert.equal(app.config.globalProperties.$i18n.locale.value, 'en')

    router.guard({ path: '/zh/home', params: { locale: 'zh' } })
    assert.equal(app.config.globalProperties.$i18n.locale.value, 'zh')

    router.guard({ path: '/zh/home', params: { locale: 'fr' } })
    assert.equal(
      app.config.globalProperties.$i18n.locale.value,
      'zh',
      'an undeclared locale leaves the current one alone'
    )

    // Same rule as the server middleware: an unknown first segment is not a
    // locale, so the path gets the negotiated prefix and then 404s.
    assert.deepEqual(router.guard({ path: '/fr/home', params: {} }), { path: '/zh/fr/home' })
  } finally {
    Object.defineProperty(globalThis, 'navigator', { value: previous, configurable: true })
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
  }
})

test('the router guard keeps the query string and hash across the redirect', () => {
  // Negotiation reads the ambient navigator, so pin it: the redirect target
  // is incidental here, the preserved query and hash are the point.
  const previous = globalThis.navigator
  const previousWindow = globalThis.window
  globalThis.window = {}
  Object.defineProperty(globalThis, 'navigator', {
    value: { languages: ['en'], language: 'en' },
    configurable: true,
  })
  try {
    const router = { guard: undefined, beforeEach(guard) { this.guard = guard } }
    const app = { provide() {}, config: { globalProperties: {} } }
    createI18nPlugin(i18n, { locale: 'en', router }).install(app)
    assert.deepEqual(
      router.guard({ path: '/home', params: {}, query: { x: '1' }, hash: '#top' }),
      { path: '/en/home', query: { x: '1' }, hash: '#top' }
    )
  } finally {
    Object.defineProperty(globalThis, 'navigator', { value: previous, configurable: true })
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
  }
})

test('setLocale persists the choice to the cookie by default', () => {
  const previous = globalThis.document
  let written = ''
  globalThis.document = {
    get cookie() { return written },
    set cookie(value) { written = value },
  }
  try {
    const context = withPlugin('en').runWithContext(() => useI18n())
    context.setLocale('zh')
    assert.match(written, /NEXT_LOCALE=zh/)
    const plain = createApp({})
    plain.use(createI18nPlugin(i18n, { locale: 'en', persist: false }))
    written = ''
    plain.runWithContext(() => useI18n()).setLocale('zh')
    assert.equal(written, '', 'persist: false writes nothing')
  } finally {
    if (previous === undefined) delete globalThis.document
    else globalThis.document = previous
  }
})

test('detect starts from the stored choice, then the browser languages', () => {
  const previousNavigator = globalThis.navigator
  const previousWindow = globalThis.window
  globalThis.window = {}
  const previousDocument = globalThis.document
  Object.defineProperty(globalThis, 'navigator', {
    value: { languages: ['zh'], language: 'zh' },
    configurable: true,
  })
  try {
    globalThis.document = { cookie: '' }
    const detected = createApp({})
    detected.use(createI18nPlugin(i18n, { detect: true }))
    assert.equal(detected.runWithContext(() => useI18n()).locale.value, 'zh')
    globalThis.document = { cookie: 'NEXT_LOCALE=en' }
    const stored = createApp({})
    stored.use(createI18nPlugin(i18n, { detect: true }))
    assert.equal(stored.runWithContext(() => useI18n()).locale.value, 'en', 'the cookie wins')
  } finally {
    Object.defineProperty(globalThis, 'navigator', { value: previousNavigator, configurable: true })
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
    if (previousDocument === undefined) delete globalThis.document
    else globalThis.document = previousDocument
  }
})

test('Trans treats prototype names as unknown tags', async () => {
  const app = createSSRApp({
    render: () => h(Trans, { text: 'x <constructor>y</constructor> z', components: { b: 'strong' } }),
  })
  const html = await renderToString(app)
  assert.ok(html.includes('&lt;constructor&gt;y&lt;/constructor&gt;'), html)
})

test('the router guard honours as-needed', () => {
  const previous = globalThis.navigator
  const previousWindow = globalThis.window
  globalThis.window = {}
  Object.defineProperty(globalThis, 'navigator', {
    value: { languages: ['en'], language: 'en' },
    configurable: true,
  })
  try {
    const app = createApp({})
    const router = {
      guard: undefined,
      beforeEach(guard) {
        this.guard = guard
      },
    }
    createI18nPlugin(i18n, { locale: 'en', router, strategy: 'as-needed' }).install(app)
    assert.deepEqual(router.guard({ path: '/en/home', params: {} }), { path: '/home' })
    assert.equal(router.guard({ path: '/home', params: {} }), undefined)
    assert.equal(router.guard({ path: '/zh/home', params: { locale: 'zh' } }), undefined)
  } finally {
    Object.defineProperty(globalThis, 'navigator', { value: previous, configurable: true })
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
  }
})

test('the router guard is client-only', () => {
  // No `window`: the server never registers the guard, so an unprefixed path
  // renders instead of redirecting (the middleware owns server redirects,
  // and a static `/` shell must survive prerendering).
  assert.equal(globalThis.window, undefined)
  let registered = 0
  const router = { beforeEach() { registered++ } }
  const app = { provide() {}, config: { globalProperties: {} } }
  createI18nPlugin(i18n, { locale: 'en', router }).install(app)
  assert.equal(registered, 0)
})

test('detect ignores the ambient navigator without a window', () => {
  // Node 21+ has a navigator with the server OS locale: without `window`
  // it must not leak into detection.
  assert.equal(globalThis.window, undefined)
  const previous = globalThis.navigator
  Object.defineProperty(globalThis, 'navigator', {
    value: { languages: ['zh-CN'], language: 'zh-CN' },
    configurable: true,
  })
  try {
    const app = createApp({})
    app.use(createI18nPlugin(i18n, { detect: true }))
    assert.equal(app.runWithContext(() => useI18n()).locale.value, 'en')
  } finally {
    Object.defineProperty(globalThis, 'navigator', { value: previous, configurable: true })
  }
})

test('useLazyLocale switches after the load', async () => {
  const { defineLazyI18n, createLocaleLoader, createLocaleSwitch } =
    await import('../dist/esm/core.js')
  const { useLazyLocale } = await import('../dist/esm/vue.js')
  const lazyI18n = defineLazyI18n({
    locales: ['en', 'zh'],
    defaultLocale: 'en',
    messages: { en: messages.en },
  })
  const app = createApp({})
  app.use(createI18nPlugin(lazyI18n, { locale: 'en' }))
  const loadLocale = createLocaleLoader(lazyI18n, async () => messages.zh)
  const localeSwitch = createLocaleSwitch({ initialLocale: 'en', loadLocale })
  const { locale, isLoading, switchLocale } = app.runWithContext(() => useLazyLocale(localeSwitch))
  assert.equal(locale.value, 'en')
  assert.equal(isLoading.value, false)
  const pending = switchLocale('zh')
  assert.equal(isLoading.value, true)
  assert.equal(await pending, true)
  assert.equal(locale.value, 'zh')
  assert.equal(isLoading.value, false)
})
