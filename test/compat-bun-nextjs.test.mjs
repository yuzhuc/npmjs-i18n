/**
 * The package must be able to stand in for the bun-nextjs app's own i18n layer.
 * This suite runs the shapes that project actually uses — `[language]` segment,
 * Promise params, its real dictionaries — so a regression in the package shows
 * up here rather than only in that app.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { defineI18n } from '../dist/esm/core.js'
import { getI18n, getI18nLocale, i18nStaticParams } from '../dist/esm/next.js'
import { generateAlternates, getOgLocale, getOgLocaleAlternates } from '../dist/esm/seo.js'
import projectMessages from './fixtures/bun-nextjs.dictionaries.json' with { type: 'json' }

const i18n = defineI18n({
  locales: ['en', 'zh', 'ja'],
  defaultLocale: 'en',
  messages: projectMessages,
})

// What bun-nextjs/src/i18n/metadata.ts keeps as ogLocaleMap.
const ogMap = { en: 'en_US', zh: 'zh_CN', ja: 'ja_JP' }

test('app/[language]/home/page.tsx: getTranslation(params) equivalent', async () => {
  const { t } = await getI18n(Promise.resolve({ language: 'en' }), i18n, { param: 'language' })
  assert.equal(t('home.greeting', { name: '访客' }), 'Hello, 访客!')
  assert.equal(t('home.intro'), 'Welcome to my website')
})

test('the same page renders in zh', async () => {
  const { t } = await getI18n({ language: 'zh' }, i18n, { param: 'language' })
  assert.equal(t('home.greeting', { name: '访客' }), '你好，访客！')
})

test('app/[language]/layout.tsx: generateLocaleStaticParams equivalent', () => {
  assert.deepEqual(i18nStaticParams(i18n, { param: 'language' })(), [
    { language: 'en' },
    { language: 'zh' },
    { language: 'ja' },
  ])
})

test('layout <html lang> comes from getLocale(params)', async () => {
  assert.equal(await getI18nLocale(Promise.resolve({ language: 'ja' }), i18n, { param: 'language' }), 'ja')
})

test('metadata.ts: generateAlternates + getOgLocale equivalent', () => {
  const alternates = generateAlternates(i18n, '/home', { baseUrl: 'https://example.com' })
  assert.equal(alternates.canonical, 'https://example.com/en/home')
  assert.equal(alternates.languages['x-default'], 'https://example.com/en/home')

  assert.equal(getOgLocale(i18n, 'zh', ogMap), 'zh_CN')
  assert.deepEqual(getOgLocaleAlternates(i18n, 'zh', ogMap), ['en_US', 'ja_JP'])
})

test('the project dictionaries are complete against en', () => {
  assert.deepEqual(i18n.missingKeys('zh'), [])
  assert.deepEqual(i18n.missingKeys('ja'), [])
})
