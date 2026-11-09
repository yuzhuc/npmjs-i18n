import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { defineI18n } from '../dist/esm/core.js'
import { assertLocaleParam, createI18nRuntime, resolveLocaleParam } from '../dist/esm/ssr.js'
import messages from './fixtures/messages.mjs'

const i18n = defineI18n({ locales: ['en', 'zh'], defaultLocale: 'en', messages })
const runtime = createI18nRuntime(i18n)

test('concurrent requests do not share locale', async () => {
  const seen = []

  async function handle(locale, delay) {
    return runtime.run(locale, async () => {
      // interleave the two requests deliberately
      await sleep(delay)
      seen.push(runtime.getLocale())
      await sleep(delay)
      return runtime.t('common.title')
    })
  }

  const [first, second, third] = await Promise.all([
    handle('en', 10),
    handle('zh', 20),
    handle('zh', 5),
  ])

  assert.deepEqual([first, second, third], ['Hello', '你好', '你好'])
  assert.deepEqual(seen.sort(), ['en', 'zh', 'zh'])
})

test('translations resolve keys relative to a namespace', () => {
  const title = runtime.run('zh', () => runtime.getTranslations('home')('heading'))
  assert.equal(title, '欢迎')
})

test('scope is not leaked outside run()', async () => {
  await runtime.run('zh', async () => {
    await sleep(1)
  })
  assert.equal(runtime.getScope, runtime.getScope) // same function, no state
  assert.throws(() => runtime.getLocale(), /no request scope/)
})

test('separate runtimes are isolated from each other', () => {
  const other = createI18nRuntime(defineI18n({ locales: ['fr'], defaultLocale: 'fr', messages: {
    fr: { common: { title: 'Bonjour' } },
  } }))
  const inOther = other.run('fr', () => other.t('common.title'))
  const inMain = runtime.run('en', () => runtime.t('common.title'))
  assert.equal(inOther, 'Bonjour')
  assert.equal(inMain, 'Hello')
})

test('assertLocaleParam accepts a string, a params object, or a catch-all array', () => {
  assert.equal(assertLocaleParam('zh'), 'zh')
  assert.equal(assertLocaleParam({ locale: 'zh' }), 'zh')
  assert.equal(assertLocaleParam({ language: 'zh' }, 'language'), 'zh')
  assert.equal(assertLocaleParam({ locale: ['zh'] }), 'zh')
})

test('assertLocaleParam throws on missing or empty params', () => {
  assert.throws(() => assertLocaleParam(undefined), /missing "locale" route param/)
  assert.throws(() => assertLocaleParam(''), /missing "locale" route param/)
  assert.throws(() => assertLocaleParam({}), /missing "locale" route param/)
})

test('assertLocaleParam refuses a Promise and points at resolveLocaleParam', () => {
  assert.throws(() => assertLocaleParam(Promise.resolve({ locale: 'zh' })), /await it first/)
})

test('resolveLocaleParam awaits Promise params', async () => {
  assert.equal(await resolveLocaleParam(Promise.resolve({ language: 'zh' }), 'language'), 'zh')
})
