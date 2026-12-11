import test from 'node:test'
import assert from 'node:assert/strict'
import { defineI18n } from '../dist/esm/core.js'
import { createLocaleServerMiddleware, createNuxtI18nPlugin } from '../dist/esm/nuxt.js'

const i18n = defineI18n({
  locales: ['en', 'zh'],
  defaultLocale: 'en',
  messages: { en: { t: 'x' }, zh: { t: 'x' } },
})

function fakeEvent(url, headers = {}) {
  const res = {
    statusCode: 200,
    headers: {},
    ended: false,
    setHeader(name, value) {
      this.headers[name] = value
    },
    end() {
      this.ended = true
    },
  }
  return [{ node: { req: { url, headers }, res } }, res]
}

const middleware = createLocaleServerMiddleware(i18n, { landingPath: '/dashboard' })

test('an unprefixed path is redirected by Accept-Language', () => {
  const [event, res] = fakeEvent('/', { 'accept-language': 'zh-CN,zh;q=0.9' })
  middleware(event)
  assert.equal(res.statusCode, 307)
  assert.equal(res.headers.location, '/zh/dashboard')
  assert.equal(res.headers.vary, 'Accept-Language, Cookie')
  assert.equal(res.ended, true)
  assert.equal(event.handled, true)
})

test('the cookie wins over Accept-Language', () => {
  const [event, res] = fakeEvent('/', {
    'accept-language': 'en-US',
    cookie: 'NEXT_LOCALE=zh',
  })
  middleware(event)
  assert.equal(res.headers.location, '/zh/dashboard')
})

test('a localised path passes through', () => {
  const [event, res] = fakeEvent('/zh/home', { 'accept-language': 'en' })
  middleware(event)
  assert.equal(res.ended, false)
  assert.equal(event.handled, undefined)
})

test('repeated and mis-cased prefixes are repaired', () => {
  const [repeatedEvent, repeatedRes] = fakeEvent('/en/zh/home', {})
  middleware(repeatedEvent)
  assert.equal(repeatedRes.headers.location, '/zh/home')

  const [casedEvent, casedRes] = fakeEvent('/EN/home', {})
  middleware(casedEvent)
  assert.equal(casedRes.headers.location, '/en/home')
})

test('the query string survives the redirect', () => {
  const [event, res] = fakeEvent('/foo?x=1', { 'accept-language': 'en' })
  middleware(event)
  assert.equal(res.headers.location, '/en/foo?x=1')
})

test('assets, the API and Nuxt internals are left alone', () => {
  for (const path of ['/_nuxt/app.js', '/__nuxt_error', '/api/users', '/favicon.ico']) {
    const [event, res] = fakeEvent(path, { 'accept-language': 'zh' })
    middleware(event)
    assert.equal(res.ended, false, `${path} must not redirect`)
  }
})

test('the status is configurable', () => {
  const permanent = createLocaleServerMiddleware(i18n, { status: 308 })
  const [event, res] = fakeEvent('/', { 'accept-language': 'zh' })
  permanent(event)
  assert.equal(res.statusCode, 308)
})

test('a web-only event without a Node response gets a redirect Response', () => {
  const event = { web: { request: { url: '/', headers: {} } } }
  const response = middleware(event)
  assert.ok(response instanceof Response)
  assert.equal(response.status, 307)
  assert.equal(response.headers.get('location'), '/en/dashboard')
  assert.equal(response.headers.get('vary'), 'Accept-Language, Cookie')
})

test('an event without any URL is ignored', () => {
  assert.equal(middleware({ web: {} }), undefined)
  assert.equal(middleware({}), undefined)
})

test('an h3 v2 event redirects through its web-standard request', () => {
  const event = {
    req: new Request('https://example.com/foo?x=1', { headers: { 'accept-language': 'zh' } }),
  }
  const response = middleware(event)
  assert.ok(response instanceof Response)
  assert.equal(response.status, 307)
  assert.equal(response.headers.get('location'), '/zh/foo?x=1')
})

test('an h3 v2 event with a locale prefix passes through', () => {
  const event = { req: new Request('https://example.com/zh/home') }
  assert.equal(middleware(event), undefined)
})

test('eventHeaders reads the request on an h3 v2 event', async () => {
  const { eventHeaders, headerValue } = await import('../dist/esm/nuxt.js')
  const event = { req: new Request('https://example.com/', { headers: { 'accept-language': 'zh' } }) }
  assert.equal(headerValue(eventHeaders(event), 'accept-language'), 'zh')
})

test('a read-only `handled` (h3 >= 1.15) still redirects', () => {
  const [event, res] = fakeEvent('/', { 'accept-language': 'zh' })
  // h3 1.15 defines `handled` as a getter over the response, with no setter;
  // throwing there used to surface as a 500 on Cloudflare.
  Object.defineProperty(event, 'handled', { get: () => res.ended })
  assert.doesNotThrow(() => middleware(event))
  assert.equal(res.statusCode, 307)
  assert.equal(res.headers.location, '/zh/dashboard')
  assert.equal(res.ended, true)
})

test('as-needed serves the default locale without a prefix', () => {
  const plain = createLocaleServerMiddleware(i18n, { strategy: 'as-needed' })

  const [repaired, repairedRes] = fakeEvent('/en/home', { 'accept-language': 'en' })
  plain(repaired)
  assert.equal(repairedRes.headers.location, '/home')

  const [bare, bareRes] = fakeEvent('/home', { 'accept-language': 'en' })
  plain(bare)
  assert.equal(bareRes.ended, false)

  const [prefixed, prefixedRes] = fakeEvent('/home', { 'accept-language': 'zh' })
  plain(prefixed)
  assert.equal(prefixedRes.headers.location, '/zh/home')
})

test('the negotiated locale is persisted, a repair never clobbers the cookie', () => {
  const [event, res] = fakeEvent('/foo', { 'accept-language': 'zh' })
  middleware(event)
  assert.ok(res.headers['set-cookie'].startsWith('NEXT_LOCALE=zh;'))
  assert.ok(!res.headers['set-cookie'].includes('secure'))
  assert.equal(res.headers['cache-control'], 'no-store')

  const [repairEvent, repairRes] = fakeEvent('/EN/home', { cookie: 'NEXT_LOCALE=zh' })
  middleware(repairEvent)
  assert.equal(repairRes.headers.location, '/en/home')
  assert.equal(repairRes.headers['set-cookie'], undefined)

  const quiet = createLocaleServerMiddleware(i18n, { setCookie: false })
  const [quietEvent, quietRes] = fakeEvent('/foo', { 'accept-language': 'zh' })
  quiet(quietEvent)
  assert.equal(quietRes.headers['set-cookie'], undefined)
})

test('h3 v2 answers with the cookie, secure on https', () => {
  const event = {
    req: new Request('https://example.com/foo?x=1', { headers: { 'accept-language': 'zh' } }),
  }
  const response = middleware(event)
  assert.ok(response.headers.get('set-cookie').startsWith('NEXT_LOCALE=zh;'))
  assert.ok(response.headers.get('set-cookie').includes('; secure'))
  assert.equal(response.headers.get('cache-control'), 'no-store')
})

test('x-forwarded-proto marks the cookie secure behind a proxy', () => {
  const [event, res] = fakeEvent('/foo', {
    'accept-language': 'zh',
    'x-forwarded-proto': 'https',
  })
  middleware(event)
  assert.ok(res.headers['set-cookie'].includes('; secure'))
})

function fakeNuxtApp(event) {
  const vueApp = {
    config: { globalProperties: {} },
    provide() {},
    use(plugin) {
      plugin.install(this)
    },
  }
  return { app: vueApp, nuxtApp: { vueApp, ssrContext: event === undefined ? undefined : { event } } }
}

function installedLocale(nuxtApp) {
  return nuxtApp.vueApp.config.globalProperties.$i18n.locale.value
}

test('the plugin renders the URL locale, not the negotiated one', () => {
  const { nuxtApp } = fakeNuxtApp({
    node: { req: { url: '/zh/about?x=1', headers: { cookie: 'NEXT_LOCALE=en' } } },
  })
  createNuxtI18nPlugin(i18n)(nuxtApp)
  assert.equal(installedLocale(nuxtApp), 'zh')
})

test('an unprefixed URL still negotiates from the request', () => {
  const { nuxtApp } = fakeNuxtApp({
    node: { req: { url: '/about', headers: { cookie: 'NEXT_LOCALE=zh' } } },
  })
  createNuxtI18nPlugin(i18n)(nuxtApp)
  assert.equal(installedLocale(nuxtApp), 'zh')
})

test('an explicit locale wins over the URL prefix', () => {
  const { nuxtApp } = fakeNuxtApp({ node: { req: { url: '/zh/about', headers: {} } } })
  createNuxtI18nPlugin(i18n, { locale: 'en' })(nuxtApp)
  assert.equal(installedLocale(nuxtApp), 'en')
})

test('an h3 v2 absolute URL carries the locale too', () => {
  const { nuxtApp } = fakeNuxtApp({ req: new Request('https://example.com/zh/about') })
  createNuxtI18nPlugin(i18n)(nuxtApp)
  assert.equal(installedLocale(nuxtApp), 'zh')
})

test('on the client the URL prefix wins without any request', () => {
  const previous = globalThis.location
  Object.defineProperty(globalThis, 'location', {
    value: { pathname: '/zh/about' },
    configurable: true,
  })
  try {
    const { nuxtApp } = fakeNuxtApp(undefined)
    createNuxtI18nPlugin(i18n)(nuxtApp)
    assert.equal(installedLocale(nuxtApp), 'zh')
  } finally {
    if (previous === undefined) delete globalThis.location
    else globalThis.location = previous
  }
})

test('on the client an unprefixed URL negotiates like the server', () => {
  const prevLocation = globalThis.location
  const prevWindow = globalThis.window
  Object.defineProperty(globalThis, 'window', { value: {}, configurable: true })
  const prevDocument = globalThis.document
  const prevNavigator = globalThis.navigator
  Object.defineProperty(globalThis, 'location', {
    value: { pathname: '/about' },
    configurable: true,
  })
  Object.defineProperty(globalThis, 'document', { value: { cookie: '' }, configurable: true })
  Object.defineProperty(globalThis, 'navigator', {
    value: { languages: ['zh-CN'], language: 'zh-CN' },
    configurable: true,
  })
  try {
    const first = fakeNuxtApp(undefined)
    createNuxtI18nPlugin(i18n)(first.nuxtApp)
    assert.equal(installedLocale(first.nuxtApp), 'zh')

    globalThis.document.cookie = 'NEXT_LOCALE=en'
    const second = fakeNuxtApp(undefined)
    createNuxtI18nPlugin(i18n)(second.nuxtApp)
    assert.equal(installedLocale(second.nuxtApp), 'en')
  } finally {
    if (prevLocation === undefined) delete globalThis.location
    else globalThis.location = prevLocation
    if (prevWindow === undefined) delete globalThis.window
    else globalThis.window = prevWindow
    if (prevDocument === undefined) delete globalThis.document
    else globalThis.document = prevDocument
    Object.defineProperty(globalThis, 'navigator', { value: prevNavigator, configurable: true })
  }
})

test('the app router guards client-side navigation', () => {
  const prevWindow = globalThis.window
  globalThis.window = {}
  try {
    const guards = []
    const { nuxtApp } = fakeNuxtApp(undefined)
    nuxtApp.$router = { beforeEach(guard) { guards.push(guard) } }
    createNuxtI18nPlugin(i18n)(nuxtApp)
    assert.equal(guards.length, 1)
    assert.equal(installedLocale(nuxtApp), 'en')
    guards[0]({ path: '/zh/home', params: { locale: 'zh' } })
    assert.equal(installedLocale(nuxtApp), 'zh')
  } finally {
    if (prevWindow === undefined) delete globalThis.window
    else globalThis.window = prevWindow
  }
})

test('the guard can be disabled', () => {
  const guards = []
  const { nuxtApp } = fakeNuxtApp(undefined)
  nuxtApp.$router = { beforeEach(guard) { guards.push(guard) } }
  createNuxtI18nPlugin(i18n, { router: false })(nuxtApp)
  assert.equal(guards.length, 0)
})

test('the guard is skipped on the server', () => {
  // No `window`: without a visitor the guard cannot negotiate, and a static
  // `/` shell must survive prerendering, so nothing registers.
  assert.equal(globalThis.window, undefined)
  const guards = []
  const { nuxtApp } = fakeNuxtApp(undefined)
  nuxtApp.$router = { beforeEach(guard) { guards.push(guard) } }
  createNuxtI18nPlugin(i18n)(nuxtApp)
  assert.equal(guards.length, 0)
})

const domains = [
  { domain: 'en.example.com', defaultLocale: 'en' },
  { domain: 'zh.example.com', defaultLocale: 'zh' },
]

test('a cross-host visitor is redirected before path routing, without a cookie', () => {
  const crossing = createLocaleServerMiddleware(i18n, { domains })
  const [event, res] = fakeEvent('/home', { host: 'en.example.com', 'accept-language': 'zh' })
  crossing(event)
  assert.equal(res.statusCode, 307)
  assert.equal(res.headers.location, 'https://zh.example.com/home')
  assert.equal(res.headers['set-cookie'], undefined)
  assert.equal(event.handled, true)
})

test('an h3 v2 event reads the host from its absolute URL', () => {
  const crossing = createLocaleServerMiddleware(i18n, { domains })
  const event = {
    req: new Request('http://en.example.com/home?x=1', { headers: { 'accept-language': 'zh' } }),
  }
  const response = crossing(event)
  assert.ok(response instanceof Response)
  assert.equal(response.headers.get('location'), 'https://zh.example.com/home?x=1')
  assert.equal(response.headers.get('set-cookie'), null)
})

test('an unknown host falls through to path routing', () => {
  const crossing = createLocaleServerMiddleware(i18n, { domains })
  const [event, res] = fakeEvent('/home', { 'accept-language': 'zh' })
  crossing(event)
  assert.equal(res.headers.location, '/zh/home')
})

test('the server middleware keeps redirects under the base', () => {
  const based = createLocaleServerMiddleware(i18n, {
    landingPath: '/dashboard',
    basePath: '/docs',
  })
  const [event, res] = fakeEvent('/docs', { 'accept-language': 'zh' })
  based(event)
  assert.equal(res.headers.location, '/docs/zh/dashboard')
  const [assetEvent, assetRes] = fakeEvent('/docs/_nuxt/app.js', { 'accept-language': 'zh' })
  based(assetEvent)
  assert.equal(assetRes.ended, false, 'assets under the base must not redirect')
  const [outsideEvent, outsideRes] = fakeEvent('/other', { 'accept-language': 'zh' })
  based(outsideEvent)
  assert.equal(outsideRes.ended, false, 'paths outside the base are left alone')
})
