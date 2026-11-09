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
  }
})
