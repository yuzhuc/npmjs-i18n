import test from 'node:test'
import assert from 'node:assert/strict'
import { defineI18n } from '../dist/esm/core.js'
import { createLocaleStore } from '../dist/esm/render.js'
import messages from './fixtures/messages.mjs'

const i18n = defineI18n({ locales: ['en', 'zh'], defaultLocale: 'en', messages })

test('the store starts where it is told and notifies on change', () => {
  const store = createLocaleStore(i18n, { locale: 'zh', persist: false })
  let notified = 0
  const unsubscribe = store.subscribe(() => notified++)

  assert.equal(store.getLocale(), 'zh')
  assert.equal(store.t('common.title'), '你好')

  store.setLocale('en')
  assert.equal(store.getLocale(), 'en')
  assert.equal(store.t('common.title'), 'Hello')
  assert.equal(notified, 1)

  store.setLocale('en')
  assert.equal(notified, 1, 'setting the same locale is a no-op')

  unsubscribe()
  store.setLocale('zh')
  assert.equal(notified, 1)
})

test('an unknown locale resolves to the default', () => {
  const store = createLocaleStore(i18n, { locale: 'fr', persist: false })
  assert.equal(store.getLocale(), 'en')
})

test('the stored cookie supplies the starting locale', () => {
  const previous = globalThis.document
  globalThis.document = { cookie: 'a=1; NEXT_LOCALE=zh' }
  try {
    assert.equal(createLocaleStore(i18n, { persist: false }).getLocale(), 'zh')
  } finally {
    if (previous === undefined) delete globalThis.document
    else globalThis.document = previous
  }
})

test('setLocale writes the choice back to the cookie', () => {
  const previous = globalThis.document
  let written = ''
  globalThis.document = {
    get cookie() {
      return written
    },
    set cookie(value) {
      written = value
    },
  }
  try {
    const store = createLocaleStore(i18n, { locale: 'en' })
    store.setLocale('zh')
    assert.match(written, /NEXT_LOCALE=zh/)
    store.setLocale('en')
    assert.match(written, /NEXT_LOCALE=en/)
  } finally {
    if (previous === undefined) delete globalThis.document
    else globalThis.document = previous
  }
})

test('detect starts from the browser languages when nothing else applies', () => {
  const previous = globalThis.navigator
  const previousWindow = globalThis.window
  globalThis.window = {}
  Object.defineProperty(globalThis, 'navigator', {
    value: { languages: ['zh-CN'], language: 'zh-CN' },
    configurable: true,
  })
  try {
    assert.equal(createLocaleStore(i18n, { persist: false, detect: true }).getLocale(), 'zh')
    assert.equal(
      createLocaleStore(i18n, { persist: false, detect: true, locale: 'en' }).getLocale(),
      'en',
      'an explicit locale wins over detection'
    )
    assert.equal(
      createLocaleStore(i18n, { persist: false }).getLocale(),
      'en',
      'detection is opt-in'
    )
  } finally {
    Object.defineProperty(globalThis, 'navigator', { value: previous, configurable: true })
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
  }
})
