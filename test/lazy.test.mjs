/**
 * Lazy dictionaries: every locale is declared up front, but only the default
 * ships with the bundle. The rest load through 'registerMessages', typically
 * from a dynamic import, and reads fail fast until they do.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { defineLazyI18n } from '../dist/esm/core.js'
import { negotiateLocale, planLocaleRedirect, switchLocalePath } from '../dist/esm/routing.js'

const en = {
  common: { title: 'Hello', greeting: 'Hi {name}' },
  home: { heading: 'Welcome' },
}

function defineDefaultOnly() {
  return defineLazyI18n({
    locales: ['en', 'zh'],
    defaultLocale: 'en',
    messages: { en },
  })
}

// Runs 'run' with NODE_ENV stubbed and console.warn captured, then puts both
// back. Mirrors the warning tests in core.test.mjs.
function withWarnings(env, run) {
  const warnings = []
  const original = console.warn
  const previousEnv = process.env.NODE_ENV
  if (env === undefined) delete process.env.NODE_ENV
  else process.env.NODE_ENV = env
  console.warn = (message) => warnings.push(message)
  try {
    run()
  } finally {
    console.warn = original
    if (previousEnv === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = previousEnv
  }
  return warnings
}

test('defines with only the default dictionary', () => {
  const i18n = defineDefaultOnly()
  assert.deepEqual([...i18n.locales], ['en', 'zh'])
  assert.equal(i18n.defaultLocale, 'en')
  assert.equal(i18n.createTranslator('en')('common.title'), 'Hello')
  assert.equal(i18n.createTranslator('en')('common.greeting', { name: 'Ada' }), 'Hi Ada')
  assert.ok(i18n.hasKey('en', 'common.title'))
})

test('the default locale must be declared and loaded', () => {
  assert.throws(
    () =>
      defineLazyI18n({
        locales: ['en', 'zh'],
        defaultLocale: 'fr',
        messages: { en },
      }),
    /not listed in locales/
  )
  assert.throws(
    () =>
      defineLazyI18n({
        locales: ['en', 'zh'],
        defaultLocale: 'zh',
        messages: { en },
      }),
    /no messages provided for the default locale/
  )
})

test('isLoaded reports declared, loaded, and unknown locales', () => {
  const i18n = defineDefaultOnly()
  assert.equal(i18n.isLoaded('en'), true)
  assert.equal(i18n.isLoaded('zh'), false)
  assert.equal(i18n.isLoaded('fr'), false)
})

test('reads on unloaded locales throw an actionable error', () => {
  const i18n = defineDefaultOnly()
  assert.throws(() => i18n.getMessages('zh'), /not loaded/)
  assert.throws(() => i18n.createTranslator('zh'), /not loaded/)
  assert.throws(() => i18n.hasKey('zh', 'common.title'), /not loaded/)
  assert.throws(() => i18n.missingKeys('zh'), /not loaded/)
})

test('registerMessages loads the locale', () => {
  const i18n = defineDefaultOnly()
  assert.ok(!i18n.isLoaded('zh'))
  i18n.registerMessages('zh', {
    common: { title: 'ZH title', greeting: 'ZH hi {name}' },
    home: { heading: 'ZH welcome' },
  })
  assert.ok(i18n.isLoaded('zh'))
  assert.equal(i18n.createTranslator('zh')('common.title'), 'ZH title')
  assert.equal(i18n.getMessages('zh').home.heading, 'ZH welcome')
  assert.ok(i18n.hasKey('zh', 'common.greeting'))
})

test('registerMessages rejects non-dictionaries', () => {
  const i18n = defineDefaultOnly()
  assert.throws(() => i18n.registerMessages('zh', { common: { title: 1 } }), /not a dictionary/)
  assert.throws(() => i18n.registerMessages('zh', null), /not a dictionary/)
  assert.throws(() => i18n.registerMessages('zh', ['nope']), /not a dictionary/)
  assert.ok(!i18n.isLoaded('zh'))
})

test('registerMessages rejects undeclared locales', () => {
  const i18n = defineDefaultOnly()
  assert.throws(() => i18n.registerMessages('fr', { a: 'A' }), /not a declared locale/)
})

test('re-registering invalidates the cached translators', () => {
  const i18n = defineDefaultOnly()
  i18n.registerMessages('zh', {
    common: { title: 'ZH title', greeting: 'ZH hi {name}' },
    home: { heading: 'ZH welcome' },
  })
  const first = i18n.createTranslator('zh')
  assert.equal(first('common.title'), 'ZH title')
  i18n.registerMessages('zh', {
    common: { title: 'ZH title v2', greeting: 'ZH hi {name}' },
    home: { heading: 'ZH welcome' },
  })
  const second = i18n.createTranslator('zh')
  assert.notEqual(first, second)
  assert.equal(second('common.title'), 'ZH title v2')
  assert.equal(i18n.createTranslator('en')('common.title'), 'Hello')
})

test('partial dictionaries fall back to the default locale per key', () => {
  const i18n = defineDefaultOnly()
  withWarnings('production', () => {
    i18n.registerMessages('zh', { common: { title: 'ZH title', greeting: 'ZH hi {name}' } })
  })
  const t = i18n.createTranslator('zh')
  assert.equal(t('common.title'), 'ZH title')
  assert.equal(t('home.heading'), 'Welcome')
  assert.equal(t('common.missing'), 'common.missing')
})

test('registerMessages warns about missing and surplus keys in development', () => {
  const i18n = defineDefaultOnly()
  const warnings = withWarnings('development', () => {
    i18n.registerMessages('zh', {
      common: { title: 'ZH title' },
      extra: { key: 'surplus' },
    })
  })
  assert.ok(warnings.some((line) => line.includes('Missing keys in "zh"')))
  assert.ok(warnings.some((line) => line.includes('absent from "en"')))
})

test('registerMessages warns about placeholder drift in development', () => {
  const i18n = defineDefaultOnly()
  const warnings = withWarnings('development', () => {
    i18n.registerMessages('zh', {
      common: { title: 'ZH title', greeting: 'ZH hi' },
      home: { heading: 'ZH welcome' },
    })
  })
  assert.ok(warnings.some((line) => line.includes('"common.greeting"') && line.includes('{name}')))
})

test('registerMessages stays silent outside development', () => {
  const i18n = defineDefaultOnly()
  const warnings = withWarnings('production', () => {
    i18n.registerMessages('zh', { common: { title: 'ZH title' } })
  })
  assert.deepEqual(warnings, [])
})

test('re-registering the default locale skips the drift check', () => {
  const i18n = defineDefaultOnly()
  const warnings = withWarnings('development', () => {
    i18n.registerMessages('en', { common: { title: 'Hello v2' } })
  })
  assert.deepEqual(warnings, [])
  assert.equal(i18n.createTranslator('en')('common.title'), 'Hello v2')
})

test('checkMessages skips unloaded locales but reports loaded ones', () => {
  const i18n = defineDefaultOnly()
  const silent = withWarnings('development', () => i18n.checkMessages())
  assert.deepEqual(silent, [])
  withWarnings('production', () => {
    i18n.registerMessages('zh', { common: { title: 'ZH title' } })
  })
  const reported = withWarnings('development', () => i18n.checkMessages())
  assert.ok(reported.some((line) => line.includes('Missing keys in "zh"')))
})

test('a lazy instance works with the routing helpers', () => {
  const i18n = defineDefaultOnly()
  assert.equal(negotiateLocale(i18n, 'zh-CN,zh;q=0.9'), 'zh')
  assert.equal(planLocaleRedirect(i18n, '/', 'zh'), '/zh')
  assert.equal(switchLocalePath(i18n, '/settings', 'zh'), '/zh/settings')
})

test('onMissing reports through a lazy instance', () => {
  const seen = []
  const i18n = defineLazyI18n({
    locales: ['en', 'zh'],
    defaultLocale: 'en',
    messages: { en: { a: 'A' } },
    onMissing: (info) => seen.push(info),
  })
  assert.equal(i18n.createTranslator('en')('nope'), 'nope')
  assert.deepEqual(seen, [{ locale: 'en', key: 'nope' }])
})

const zh = {
  common: { title: 'ZH-Title', greeting: 'ZH-Hi {name}' },
  home: { heading: 'ZH-Welcome' },
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

test('createLocaleLoader loads and registers on demand', async () => {
  const { createLocaleLoader } = await import('../dist/esm/core.js')
  const i18n = defineDefaultOnly()
  let calls = 0
  const loadLocale = createLocaleLoader(i18n, async (locale) => {
    calls++
    assert.equal(locale, 'zh')
    return zh
  })
  assert.equal(i18n.isLoaded('zh'), false)
  assert.equal(await loadLocale('zh'), 'zh')
  assert.equal(i18n.isLoaded('zh'), true)
  assert.equal(i18n.createTranslator('zh')('common.title'), 'ZH-Title')
  assert.equal(calls, 1)
  await loadLocale('zh')
  assert.equal(calls, 1, 'a loaded locale resolves without the importer')
})

test('concurrent loads of one locale share a single import', async () => {
  const { createLocaleLoader } = await import('../dist/esm/core.js')
  const i18n = defineDefaultOnly()
  let calls = 0
  const loadLocale = createLocaleLoader(i18n, async () => {
    calls++
    await sleep(10)
    return zh
  })
  const [first, second] = await Promise.all([loadLocale('zh'), loadLocale('zh')])
  assert.deepEqual([first, second], ['zh', 'zh'])
  assert.equal(calls, 1)
})

test('a failed load can be retried', async () => {
  const { createLocaleLoader } = await import('../dist/esm/core.js')
  const i18n = defineDefaultOnly()
  let calls = 0
  const loadLocale = createLocaleLoader(i18n, async () => {
    calls++
    if (calls === 1) throw new Error('network down')
    return zh
  })
  await assert.rejects(() => loadLocale('zh'), /network down/)
  assert.equal(await loadLocale('zh'), 'zh')
  assert.equal(calls, 2)
})

test('an import namespace unwraps its default', async () => {
  const { createLocaleLoader } = await import('../dist/esm/core.js')
  const i18n = defineDefaultOnly()
  const loadLocale = createLocaleLoader(i18n, async () => ({ default: zh }))
  await loadLocale('zh')
  assert.equal(i18n.createTranslator('zh')('common.title'), 'ZH-Title')
})

test('garbage from the importer surfaces the registration error', async () => {
  const { createLocaleLoader } = await import('../dist/esm/core.js')
  const i18n = defineDefaultOnly()
  const loadLocale = createLocaleLoader(i18n, async () => ({ nope: 42 }))
  await assert.rejects(() => loadLocale('zh'), /not a dictionary/)
})

test('createLocaleSwitch starts idle and flips after the load', async () => {
  const { createLocaleSwitch } = await import('../dist/esm/core.js')
  let release
  const gate = new Promise((resolve) => {
    release = resolve
  })
  const sw = createLocaleSwitch({
    initialLocale: 'en',
    loadLocale: async (locale) => {
      await gate
      return locale
    },
  })
  assert.deepEqual(sw.getState(), { locale: 'en', isLoading: false })
  const pending = sw.switchLocale('zh')
  assert.equal(sw.getState().isLoading, true)
  assert.equal(sw.getState().locale, 'en')
  release()
  assert.equal(await pending, true)
  assert.deepEqual(sw.getState(), { locale: 'zh', isLoading: false })
})

test('rapid switches resolve latest-wins', async () => {
  const { createLocaleSwitch } = await import('../dist/esm/core.js')
  const releases = []
  const sw = createLocaleSwitch({
    initialLocale: 'en',
    loadLocale: (locale) => new Promise((resolve) => releases.push(() => resolve(locale))),
  })
  const first = sw.switchLocale('zh')
  const second = sw.switchLocale('ja')
  releases[0]()
  assert.equal(await first, false)
  releases[1]()
  assert.equal(await second, true)
  assert.equal(sw.getState().locale, 'ja')
})

test('switching to the current locale still ensures it is loaded', async () => {
  const { createLocaleSwitch } = await import('../dist/esm/core.js')
  let calls = 0
  const sw = createLocaleSwitch({
    initialLocale: 'en',
    loadLocale: async (locale) => {
      calls++
      return locale
    },
  })
  assert.equal(await sw.switchLocale('en'), true)
  assert.equal(calls, 1)
  assert.deepEqual(sw.getState(), { locale: 'en', isLoading: false })
})

test('a failed switch resets loading and rethrows', async () => {
  const { createLocaleSwitch } = await import('../dist/esm/core.js')
  const sw = createLocaleSwitch({
    initialLocale: 'en',
    loadLocale: async () => {
      throw new Error('boom')
    },
  })
  await assert.rejects(() => sw.switchLocale('zh'), /boom/)
  assert.deepEqual(sw.getState(), { locale: 'en', isLoading: false })
})

test('subscribers are notified until they unsubscribe', async () => {
  const { createLocaleSwitch } = await import('../dist/esm/core.js')
  const sw = createLocaleSwitch({ initialLocale: 'en', loadLocale: async (locale) => locale })
  let calls = 0
  const stop = sw.subscribe(() => {
    calls++
  })
  await sw.switchLocale('zh')
  assert.equal(calls, 2)
  stop()
  await sw.switchLocale('en')
  assert.equal(calls, 2)
})
test('rejects an initial dictionary that is not a tree of strings', () => {
  assert.throws(
    () =>
      defineLazyI18n({
        locales: ['en', 'zh'],
        defaultLocale: 'en',
        messages: { en: { a: 42 } },
      }),
    /not a dictionary of strings/
  )
})

test('registerMessages rejects a dictionary that is not a tree of strings', () => {
  const i18n = defineDefaultOnly()
  assert.throws(() => i18n.registerMessages('zh', { a: 42 }), /not a dictionary of strings/)
})
