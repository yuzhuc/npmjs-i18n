import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildTranslator,
  defineI18n,
  formatMessage,
  getLocaleDirection,
  isRTL,
  makeLocaleResolver,
  missingKeysIn,
  normalizeLocaleTag,
  placeholderMismatches,
  placeholdersIn,
  renderIcu,
  resolveMessage,
  resolveNode,
} from '../dist/esm/core.js'
import messages from './fixtures/messages.mjs'

const i18n = defineI18n({ locales: ['en', 'zh'], defaultLocale: 'en', messages })

test('resolves dotted keys', () => {
  assert.equal(i18n.createTranslator('en')('common.title'), 'Hello')
  assert.equal(i18n.createTranslator('zh')('common.title'), '你好')
})

test('interpolates values and leaves unknown placeholders alone', () => {
  const t = i18n.createTranslator('en')
  assert.equal(t('common.greeting', { name: 'Ada', count: 3 }), 'Hi Ada, you have 3 new messages.')
  assert.equal(t('common.greeting', { name: 'Ada' }), 'Hi Ada, you have {count} new messages.')
})

test('resolves keys relative to a namespace', () => {
  assert.equal(i18n.createTranslator('en', 'home')('heading'), 'Welcome')
  assert.equal(i18n.createTranslator('zh', 'home')('heading'), '欢迎')
})

test('falls back to the default locale, then to the key itself', () => {
  const t = i18n.createTranslator('zh')
  // present only in en
  assert.equal(t('home.intro'), 'Read <b>this</b> and <link>that</link>.')
  assert.equal(i18n.createTranslator('zh', 'home')('intro'), 'Read <b>this</b> and <link>that</link>.')
  // present nowhere
  assert.equal(t('common.missing'), 'common.missing')
})

test('does not fall back to itself through the default locale', () => {
  assert.equal(i18n.createTranslator('en')('common.missing'), 'common.missing')
})

test('normalizes and resolves locale tags', () => {
  assert.equal(normalizeLocaleTag(' zh_CN '), 'zh-cn')
  assert.equal(i18n.resolveLocale('ZH'), 'zh')
  assert.equal(i18n.resolveLocale('fr'), 'en')
  assert.equal(i18n.resolveLocale(null), 'en')
  assert.ok(i18n.hasLocale('zh'))
  assert.ok(!i18n.hasLocale('fr'))
})

test('getMessages always returns a dictionary', () => {
  assert.equal(i18n.getMessages('zh-CN').common.title, '你好')
  assert.deepEqual(i18n.getMessages('fr'), messages.en)
})

test('direction is derived from the language subtag', () => {
  assert.equal(getLocaleDirection('en'), 'ltr')
  assert.equal(getLocaleDirection('zh-CN'), 'ltr')
  assert.equal(getLocaleDirection('ar-EG'), 'rtl')
  assert.equal(getLocaleDirection('he'), 'rtl')
})

test('rejects a config whose default locale has no messages', () => {
  assert.throws(
    () => defineI18n({ locales: ['en', 'zh'], defaultLocale: 'zh', messages: { en: {} } }),
    /no messages provided for locale "zh"/
  )
  assert.throws(
    () => defineI18n({ locales: ['en'], defaultLocale: 'zh', messages: { en: {} } }),
    /is not listed in locales/
  )
})

test('surplus keys are reported, not silently ignored', () => {
  const loose = defineI18n({
    locales: ['en', 'zh'],
    defaultLocale: 'en',
    messages: {
      en: { a: 'A', ns: { k: 'K' } },
      zh: { a: 'A文', ns: { k: 'K文', extra: '多余' }, surplus: '多余键' },
    },
  })
  assert.deepEqual(loose.surplusKeys('zh'), ['ns.extra', 'surplus'])
  assert.deepEqual(loose.messageReport('zh'), {
    missing: [],
    surplus: ['ns.extra', 'surplus'],
  })
})

test('a shape mismatch counts as missing', () => {
  const mismatched = defineI18n({
    locales: ['en', 'zh'],
    defaultLocale: 'en',
    messages: { en: { ns: { k: 'K' } }, zh: { ns: 'oops' } },
  })
  assert.deepEqual(mismatched.missingKeys('zh'), ['ns'])
})

test('displayNames drive the locale label, with a code fallback', () => {
  const named = defineI18n({
    locales: ['en', 'zh'],
    defaultLocale: 'en',
    messages: { en: {}, zh: {} },
    displayNames: { en: { native: 'English', english: 'English' }, zh: { native: '中文', english: 'Chinese' } },
  })
  assert.deepEqual(named.getLocaleLabel('zh'), { native: '中文', english: 'Chinese' })
  assert.deepEqual(i18n.getLocaleLabel('fr'), { native: 'en', english: 'en' })
})

test('getLocaleName returns the English name, falling back to the code', () => {
  const named = defineI18n({
    locales: ['en', 'zh'],
    defaultLocale: 'en',
    messages: { en: {}, zh: {} },
    displayNames: { en: { native: 'English', english: 'English' }, zh: { native: '中文', english: 'Chinese' } },
  })
  assert.equal(named.getLocaleName('zh'), 'Chinese')
  assert.equal(named.getLocaleName('fr'), 'English', 'unknown input resolves to the default')
})

test('placeholder drift is reported against the default locale', () => {
  const drifted = defineI18n({
    locales: ['en', 'zh'],
    defaultLocale: 'en',
    messages: {
      en: { hi: 'Hi {name}', both: '{a} and {b}' },
      zh: { hi: '你好', both: '{a} 和 {c}' },
    },
  })
  assert.deepEqual(drifted.placeholderReport('zh'), [
    { key: 'hi', missing: ['name'], surplus: [] },
    { key: 'both', missing: ['b'], surplus: ['c'] },
  ])
  assert.deepEqual(drifted.placeholderReport('en'), [])
})

test('checkMessages warns about placeholder drift in development', () => {
  const drifted = defineI18n({
    locales: ['en', 'zh'],
    defaultLocale: 'en',
    messages: { en: { hi: 'Hi {name}' }, zh: { hi: '你好' } },
  })
  const warnings = []
  const original = console.warn
  const previousEnv = process.env.NODE_ENV
  process.env.NODE_ENV = 'development'
  console.warn = (message) => warnings.push(message)
  try {
    drifted.checkMessages()
  } finally {
    console.warn = original
    if (previousEnv === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = previousEnv
  }
  assert.ok(warnings.some((line) => line.includes('"hi"') && line.includes('{name}')))
})

test('RTL covers the scripts the old list missed', () => {
  assert.equal(getLocaleDirection('ug'), 'rtl')
  assert.equal(getLocaleDirection('sd'), 'rtl')
  assert.equal(getLocaleDirection('ckb'), 'rtl')
})

// --- raw helpers (exported, used by hand-written layers) -----------------

test('resolveNode returns a namespace; resolveMessage refuses one', () => {
  const dict = { ns: { a: 'A' }, top: 'T' }
  assert.deepEqual(resolveNode(dict, 'ns'), { a: 'A' })
  assert.equal(resolveNode(dict, ['ns', 'a']), 'A')
  assert.equal(resolveNode(dict, 'nope'), undefined)
  assert.equal(resolveMessage(dict, 'top'), 'T')
  assert.equal(resolveMessage(dict, 'ns'), undefined, 'a namespace is not a message')
})

test('buildTranslator takes a namespace and a fallback dictionary', () => {
  const dict = { ns: { a: 'A {x}', only: 'Only here' } }
  const fallback = { ns: { a: 'A {x}', b: 'B from fallback' } }

  assert.equal(buildTranslator(dict, 'ns')('a', { x: 1 }), 'A 1')
  assert.equal(buildTranslator(dict, 'ns')('b'), 'b', 'no fallback: the key comes back')
  assert.equal(buildTranslator(dict, 'ns', fallback)('b'), 'B from fallback')
  assert.equal(buildTranslator(dict, 'ns', fallback)('only'), 'Only here', 'current wins')
  assert.throws(() => buildTranslator({ top: 'T' }, 'top'), /is not an object/)
})

test('formatMessage leaves unknown placeholders visible', () => {
  assert.equal(formatMessage('Hi {name}', { name: 'Ada' }), 'Hi Ada')
  assert.equal(formatMessage('Hi {name} {missing}', { name: 'Ada' }), 'Hi Ada {missing}')
  assert.equal(formatMessage('plain', { extra: 1 }), 'plain')
  assert.equal(formatMessage('{n}', { n: 0 }), '0', 'zero is not falsy here')
})

test('makeLocaleResolver falls back through exact, base language, default', () => {
  const resolve = makeLocaleResolver(['en', 'zh-CN', 'ja'], 'en')
  assert.equal(resolve('zh-CN'), 'zh-CN')
  assert.equal(resolve('zh-cn'), 'zh-CN', 'normalizes case and separators')
  assert.equal(resolve('zh-TW'), 'zh-CN', 'same base language')
  assert.equal(resolve('fr'), 'en')
  assert.equal(resolve(), 'en')
  assert.equal(resolve(null), 'en')
})

test('placeholdersIn ignores ICU quoted text', () => {
  assert.deepEqual(placeholdersIn('Hi {name}'), ['name'])
  assert.deepEqual(placeholdersIn('{count, plural, one {# item} other {# items}}'), ['count'])
  assert.deepEqual(placeholdersIn("literal '{name}' only"), [], 'quoted braces are text')
  assert.deepEqual(placeholdersIn('no placeholders'), [])
})

test('placeholderMismatches walks namespaces and reports both directions', () => {
  assert.deepEqual(
    placeholderMismatches(
      { ns: { a: 'Hi {name}' }, b: '{n, number}' },
      { ns: { a: 'Hi' }, b: '{n} {extra}' }
    ),
    [
      { key: 'ns.a', missing: ['name'], surplus: [] },
      { key: 'b', missing: [], surplus: ['extra'] },
    ]
  )
})

test('renderIcu is usable directly with a resolver', () => {
  const resolve = (name) => ({ n: 2, who: 'Ada' })[name]
  assert.equal(renderIcu('{n, plural, one {# item} other {# items}}', resolve, 'en'), '2 items')
  assert.equal(renderIcu('Hi {who}', resolve, 'en'), 'Hi Ada')
  assert.equal(renderIcu('Hi {missing}', resolve, 'en'), 'Hi {missing}')
  assert.equal(renderIcu('# outside a plural', resolve, 'en'), '# outside a plural')
})

test('missingKeysIn reports absent keys and shape mismatches', () => {
  // A missing namespace is reported once, not once per key inside it.
  assert.deepEqual(missingKeysIn({ a: 'A', ns: { b: 'B' } }, { a: 'A' }), ['ns'])
  assert.deepEqual(missingKeysIn({ ns: { b: 'B' } }, { ns: 'oops' }), ['ns'])
  assert.deepEqual(missingKeysIn({ ns: { b: 'B' } }, { ns: {} }), ['ns.b'])
  assert.deepEqual(missingKeysIn({ a: 'A' }, { a: 'A' }), [])
})

test('cached templates do not leak values between calls', () => {
  // The translator memoizes each key's template and its parse; repeated
  // renders must still produce their own output.
  const t = i18n.createTranslator('en')
  assert.equal(t('common.greeting', { name: 'A', count: 1 }), 'Hi A, you have 1 new messages.')
  assert.equal(t('common.greeting', { name: 'B', count: 2 }), 'Hi B, you have 2 new messages.')
  assert.equal(t('common.title'), 'Hello')
  assert.equal(t('common.title'), 'Hello')
})

test('direction falls back to the platform for languages outside the list', () => {
  assert.equal(isRTL('en'), false)
  assert.equal(isRTL('sd'), true, 'a listed language stays rtl')
  let platformRtl = false
  try {
    platformRtl = new Intl.Locale('nqo').textInfo?.direction === 'rtl'
  } catch {
    // Older runtimes have no textInfo; the list alone decides.
  }
  assert.equal(isRTL('nqo'), platformRtl, 'an unlisted language follows the platform')
})

test('hasKey answers for one locale without falling back', () => {
  const gappy = defineI18n({
    locales: ['en', 'zh'],
    defaultLocale: 'en',
    messages: { en: { a: 'A', ns: { b: 'B' } }, zh: { a: '甲', ns: { b: '乙' } } },
  })
  assert.equal(gappy.hasKey('zh', 'a'), true)
  assert.equal(gappy.hasKey('zh', 'ns.b'), true)
  assert.equal(gappy.hasKey('zh', 'ns'), false, 'a namespace is not a message')
  assert.equal(gappy.hasKey('zh', 'nope'), false)
  assert.equal(gappy.hasKey('fr', 'a'), true, 'an unknown locale resolves first')
})

test('defineI18n freezes dictionaries so the template caches cannot go stale', () => {
  const messages = { en: { a: 'A', ns: { b: 'B' } }, zh: { a: '甲', ns: { b: '乙' } } }
  const frozen = defineI18n({ locales: ['en', 'zh'], defaultLocale: 'en', messages })

  assert.equal(Object.isFrozen(messages.en), true)
  assert.equal(Object.isFrozen(messages.en.ns), true, 'nested dictionaries are frozen too')
  assert.throws(() => {
    messages.en.a = 'changed'
  }, TypeError)
  assert.equal(frozen.createTranslator('en')('a'), 'A')
})

test('placeholders never resolve through the prototype chain', () => {
  const dict = { m: 'Hi {toString}' }
  assert.equal(buildTranslator(dict)('m', {}), 'Hi {toString}')
  assert.equal(formatMessage('Hi {toString}', {}), 'Hi {toString}')
})

test('onMissing reports keys missing everywhere, once per translator', () => {
  const seen = []
  const withHook = defineI18n({
    locales: ['en', 'zh'],
    defaultLocale: 'en',
    messages: { en: { a: 'A', only: 'Only en' }, zh: { a: 'A zh' } },
    onMissing: (info) => seen.push(info),
  })
  const t = withHook.createTranslator('zh')
  assert.equal(t('missing'), 'missing')
  assert.equal(t('missing'), 'missing')
  assert.equal(t('only'), 'Only en')
  assert.deepEqual(seen, [{ locale: 'zh', key: 'missing' }])
})

test('onMissing reports the full key inside a namespace', () => {
  const seen = []
  const withHook = defineI18n({
    locales: ['en'],
    defaultLocale: 'en',
    messages: { en: { ns: { a: 'A' } } },
    onMissing: (info) => seen.push(info),
  })
  withHook.createTranslator('en', 'ns')('nope')
  assert.deepEqual(seen, [{ locale: 'en', key: 'ns.nope' }])
})

test('the translator template cache is bounded', () => {
  const seen = []
  const bound = defineI18n({
    locales: ['en'],
    defaultLocale: 'en',
    messages: { en: { a: 'A' } },
    onMissing: (info) => seen.push(info),
  })
  const t = bound.createTranslator('en')
  t('first')
  assert.equal(seen.length, 1)
  for (let i = 0; i < 2000; i++) t(`key.${i}`)
  // The cap cleared the cache, so `first` reports again.
  t('first')
  assert.equal(seen.length, 2002)
  assert.equal(t('a'), 'A', 'real keys still resolve after the clear')
})
test('rejects a dictionary that is not a tree of strings', () => {
  assert.throws(
    () => defineI18n({ locales: ['en'], defaultLocale: 'en', messages: { en: { a: 42 } } }),
    /not a dictionary of strings/
  )
})
test('t() renders defaultValue when the key is missing everywhere', () => {
  const seen = []
  const i18n = defineI18n({
    locales: ['en', 'zh'],
    defaultLocale: 'en',
    messages: { en: { a: 'A' }, zh: {} },
    onMissing: (info) => seen.push(info),
  })
  const t = i18n.createTranslator('zh')
  assert.equal(t('nope', { name: 'Z' }, { defaultValue: 'Hi {name}' }), 'Hi Z')
  assert.equal(t('a', undefined, { defaultValue: 'X' }), 'A')
  assert.equal(t('nope'), 'nope')
  assert.deepEqual(seen, [{ locale: 'zh', key: 'nope' }])
})
