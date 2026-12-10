import test from 'node:test'
import assert from 'node:assert/strict'
import { defineI18n } from '../dist/esm/core.js'
import {
  createFormatter,
  formatCompactNumber,
  formatCurrency,
  formatDate,
  formatDateTime,
  formatDuration,
  formatList,
  formatLocaleName,
  formatNumber,
  formatTime,
  formatRelativeDate,
} from '../dist/esm/format.js'
import { generateAlternates, generateRobots, getBaseUrl, getOgLocale, getOgLocaleAlternates, serializeRobots } from '../dist/esm/seo.js'

const i18n = defineI18n({
  locales: ['en', 'zh', 'ja'],
  defaultLocale: 'en',
  messages: { en: {}, zh: {}, ja: {} },
})

test('formatDate honours the style and the locale', () => {
  const date = new Date(Date.UTC(2024, 0, 15))
  assert.equal(typeof formatDate(date, 'en', 'short'), 'string')
  assert.notEqual(formatDate(date, 'en', 'long'), formatDate(date, 'zh', 'long'))
})

test('formatRelativeDate produces a relative phrase', () => {
  const twoDaysAgo = Date.now() - 2 * 24 * 60 * 60 * 1000
  assert.match(formatRelativeDate(twoDaysAgo, 'en'), /2 days ago/)
})

test('formatNumber and currency follow the locale', () => {
  assert.equal(formatNumber(1234567.89, 'en'), '1,234,567.89')
  assert.equal(formatNumber(1234567.89, 'zh'), '1,234,567.89')
  assert.match(formatCurrency(12.5, 'en', 'USD'), /\$12\.50/)
  assert.match(formatCompactNumber(1200, 'en'), /1\.2K/)
})

test('createFormatter binds the locale once', () => {
  const fmt = createFormatter('zh')
  assert.equal(fmt.number(1000), '1,000')
  assert.equal(typeof fmt.date(new Date()), 'string')
})

test('getBaseUrl normalizes a domain into an origin', () => {
  assert.equal(getBaseUrl('example.com'), 'https://example.com')
  assert.equal(getBaseUrl('https://example.com'), 'https://example.com')
  assert.equal(getBaseUrl(undefined), '')
})

test('generateAlternates emits canonical plus hreflang and x-default', () => {
  const alternates = generateAlternates(i18n, '/home', { baseUrl: 'https://example.com' })
  assert.equal(alternates.canonical, 'https://example.com/en/home')
  assert.equal(alternates.languages.en, 'https://example.com/en/home')
  assert.equal(alternates.languages.zh, 'https://example.com/zh/home')
  assert.equal(alternates.languages.ja, 'https://example.com/ja/home')
  assert.equal(alternates.languages['x-default'], alternates.canonical)
})

test('og locale tags come from the locale code, or from a supplied map', () => {
  // Declared locales without a region produce the bare code…
  assert.equal(getOgLocale(i18n, 'zh'), 'zh')
  // …and one whose input is not a declared locale resolves to the default first.
  assert.equal(getOgLocale(i18n, 'en-US'), 'en')
  const map = { en: 'en_US', zh: 'zh_CN', ja: 'ja_JP' }
  assert.equal(getOgLocale(i18n, 'zh', map), 'zh_CN')
  assert.deepEqual(getOgLocaleAlternates(i18n, 'zh', map), ['en_US', 'ja_JP'])
})

test('a locale declared with a region converts to an OG tag', () => {
  const regional = defineI18n({
    locales: ['en', 'zh-CN', 'ja'],
    defaultLocale: 'en',
    messages: { en: {}, 'zh-CN': {}, ja: {} },
  })
  assert.equal(getOgLocale(regional, 'zh-CN'), 'zh_CN')
})

test('formatDate accepts a timeZone so server and client agree', () => {
  const instant = new Date('2024-01-15T23:30:00Z')
  assert.equal(formatDate(instant, 'en-US', 'short', { timeZone: 'UTC' }), '1/15/2024')
  assert.equal(formatDate(instant, 'en-US', 'short', { timeZone: 'Asia/Shanghai' }), '1/16/2024')
})

test('createFormatter binds the timeZone once', () => {
  const fmt = createFormatter('en-US', { timeZone: 'UTC' })
  assert.equal(fmt.date(new Date('2024-01-15T23:30:00Z'), 'short'), '1/15/2024')
})

test('formatTime and formatDateTime honor the style and the zone', () => {
  const instant = new Date('2024-01-15T23:30:00Z')
  assert.equal(formatTime(instant, 'en-US', 'short', { timeZone: 'UTC' }), '11:30 PM')
  assert.equal(formatDateTime(instant, 'en-US', 'short', { timeZone: 'UTC' }), '1/15/24, 11:30 PM')
})

test('createFormatter binds time and dateTime too', () => {
  const fmt = createFormatter('en-US', { timeZone: 'UTC' })
  const instant = new Date('2024-01-15T23:30:00Z')
  assert.equal(fmt.time(instant, 'short'), '11:30 PM')
  assert.equal(fmt.dateTime(instant, 'short'), '1/15/24, 11:30 PM')
})

test('formatRelativeDate takes the reference instant', () => {
  const now = new Date('2024-01-15T12:00:00Z')
  assert.equal(formatRelativeDate(new Date('2024-01-15T11:00:00Z'), 'en', now), '1 hour ago')
  assert.equal(formatRelativeDate(new Date('2024-01-15T13:00:00Z'), 'en', now), 'in 1 hour')
})

test('createFormatter passes the reference instant through', () => {
  const fmt = createFormatter('en')
  const now = new Date('2024-01-15T12:00:00Z')
  assert.equal(fmt.relativeDate(new Date('2024-01-15T09:00:00Z'), now), '3 hours ago')
})

test('formatList joins with the locale conjunction', () => {
  assert.equal(formatList(['a', 'b', 'c'], 'en'), 'a, b, and c')
  assert.equal(formatList(['a', 'b'], 'zh'), 'a和b')
  assert.equal(formatList(['a', 'b'], 'en', 'disjunction'), 'a or b')
  assert.equal(createFormatter('en').list(['a', 'b']), 'a and b')
})

test('an invalid date renders empty instead of throwing', () => {
  // Intl throws RangeError on an invalid date; one bad row must not take the
  // page down, and "Invalid Date" would leak English into a translated page.
  const bad = new Date('nope')
  assert.equal(formatDate(bad, 'en'), '')
  assert.equal(formatTime(bad, 'en'), '')
  assert.equal(formatDateTime(bad, 'en'), '')
  assert.equal(formatRelativeDate(bad, 'en'), '')
  assert.equal(formatRelativeDate(new Date(), 'en', bad), '', 'an invalid reference is handled too')
})

test('formatLocaleName names a language in another language', () => {
  assert.equal(formatLocaleName('zh', 'en'), 'Chinese')
  assert.equal(formatLocaleName('zh', 'zh'), '中文')
  assert.equal(formatLocaleName('US', 'en', 'region'), 'United States')
  assert.equal(formatLocaleName('zz', 'en'), 'zz', 'an unknown code comes back as itself')
})

test('formatDuration renders a localized duration', () => {
  const duration = { hours: 2, minutes: 30 }
  const expected =
    typeof Intl.DurationFormat === 'function'
      ? new Intl.DurationFormat('en', { style: 'long' }).format(duration)
      : '2 hours, 30 minutes'
  assert.equal(formatDuration(duration, 'en'), expected)
  assert.equal(formatDuration({ days: 1 }, 'en'), typeof Intl.DurationFormat === 'function' ? new Intl.DurationFormat('en', { style: 'long' }).format({ days: 1 }) : '1 day')
})

test('createFormatter binds localeName and duration', () => {
  const fmt = createFormatter('en')
  assert.equal(fmt.localeName('zh'), 'Chinese')
  assert.match(fmt.duration({ minutes: 5 }), /5/)
})

test('a locale with script and region converts to an OG tag', () => {
  const scripted = defineI18n({
    locales: ['en', 'zh-Hant-TW'],
    defaultLocale: 'en',
    messages: { en: {}, 'zh-Hant-TW': {} },
  })
  assert.equal(getOgLocale(scripted, 'zh-Hant-TW'), 'zh_TW')
})
test('serializeRobots emits robots.txt text', () => {
  assert.equal(
    serializeRobots(generateRobots({ baseUrl: 'https://example.com' })),
    'User-agent: *\nAllow: /\nSitemap: https://example.com/sitemap.xml\n'
  )
  assert.equal(
    serializeRobots({
      rules: [
        { userAgent: 'a', disallow: ['/x', '/y'], crawlDelay: 5 },
        { userAgent: 'b', allow: '/' },
      ],
      host: 'example.com',
    }),
    'User-agent: a\nDisallow: /x\nDisallow: /y\nCrawl-delay: 5\n\nUser-agent: b\nAllow: /\nHost: example.com\n'
  )
})
