import test from 'node:test'
import assert from 'node:assert/strict'
import { defineI18n } from '../dist/esm/core.js'
import { createLocaleServerMiddleware } from '../dist/esm/nuxt.js'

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
  assert.equal(res.headers.vary, 'Accept-Language')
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

test('a web-only event without a Node response is ignored', () => {
  const event = { web: { request: { url: '/', headers: {} } } }
  assert.doesNotThrow(() => middleware(event))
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
