import test from 'node:test'
import assert from 'node:assert/strict'
import { defineI18n, looksLikeIcu, renderMessage } from '../dist/esm/core.js'

const en = (template, values, options) => renderMessage(template, values, options, 'en')

test('ICU plural picks by count and replaces #', () => {
  const msg = '{count, plural, one {# item} other {# items}}'
  assert.equal(en(msg, {}, { count: 1 }), '1 item')
  assert.equal(en(msg, {}, { count: 3 }), '3 items')
  assert.equal(en(msg, { count: 3 }, undefined), '3 items')
})

test('ICU select picks a branch, falling back to other', () => {
  const msg = '{gender, select, male {He} female {She} other {They}} replied'
  assert.equal(en(msg, { gender: 'male' }), 'He replied')
  assert.equal(en(msg, { gender: 'female' }), 'She replied')
  assert.equal(en(msg, { gender: 'x' }), 'They replied')
  assert.equal(en(msg, {}), 'They replied', 'missing value falls back to other')
})

test('ICU number and date format with the locale', () => {
  assert.equal(en('{n, number} items', { n: 1234567.891 }), '1,234,567.891 items')
  assert.match(en('{d, date}', { d: '2024-01-15' }), /Jan 15, 2024/)
})

test('ICU selectordinal uses ordinal rules', () => {
  const msg = '{pos, selectordinal, one {#st} two {#nd} few {#rd} other {#th}}'
  assert.equal(en(msg, { pos: 1 }), '1st')
  assert.equal(en(msg, { pos: 2 }), '2nd')
  assert.equal(en(msg, { pos: 3 }), '3rd')
  assert.equal(en(msg, { pos: 11 }), '11th')
  assert.equal(en(msg, { pos: 21 }), '21st')
})

test('ICU plural honors an exact branch and offset', () => {
  assert.equal(en('{n, plural, =0 {none} one {# left} other {# left}}', { n: 0 }), 'none')
  assert.equal(en('{n, plural, offset:1 =0 {nobody} one {only you} other {# others}}', { n: 3 }), '2 others')
})

test('ICU nests', () => {
  const msg = '{count, plural, one {{gender, select, other {# item for them}}} other {# items}}'
  assert.equal(en(msg, { gender: 'x' }, { count: 1 }), '1 item for them')
  assert.equal(en(msg, {}, { count: 2 }), '2 items')
})

test('plain interpolation and inline plurals still work', () => {
  assert.equal(en('Hi {name}', { name: 'Ada' }), 'Hi Ada')
  assert.equal(en('one:{count} item|other:{count} items', {}, { count: 2 }), '2 items')
})

test('a malformed ICU message degrades to literal text', () => {
  assert.equal(en('{count, plural, one {oops', {}, { count: 1 }), '{count, plural, one {oops')
})

test('looksLikeIcu distinguishes the two syntaxes', () => {
  assert.equal(looksLikeIcu('{n, plural, one {a} other {b}}'), true)
  assert.equal(looksLikeIcu('one:a|other:b'), false)
  assert.equal(looksLikeIcu('Hi {name}'), false)
})

test('ICU works through createTranslator', () => {
  const i18n = defineI18n({
    locales: ['en', 'zh'],
    defaultLocale: 'en',
    messages: {
      en: { cart: '{count, plural, one {# item} other {# items}}', sealed: '{g, select, other {ok}}' },
      zh: { cart: '{count, plural, other {# 个项目}}', sealed: '{g, select, other {好}}' },
    },
  })
  assert.equal(i18n.createTranslator('en')('cart', {}, { count: 4 }), '4 items')
  assert.equal(i18n.createTranslator('zh')('cart', {}, { count: 4 }), '4 个项目')
  assert.equal(i18n.createTranslator('zh')('sealed', { g: 'x' }), '好')
})

test('an apostrophe in ordinary text does not swallow the rest of the message', () => {
  const msg = "{count, plural, one {it's {n}} other {they're {n}}}"
  assert.equal(en(msg, { n: 'X' }, { count: 1 }), "it's X")
  assert.equal(en(msg, { n: 'X' }, { count: 2 }), "they're X")
  assert.equal(en("Don't stop", {}), "Don't stop")
  assert.equal(en("{count, plural, one {l'article} other {# articles}}", {}, { count: 1 }), "l'article")
})

test('quoted syntax characters stay literal', () => {
  assert.equal(en("{n, plural, other {'#' literal}}", { n: 2 }), '# literal')
  assert.equal(en("Quote: '{'", {}), 'Quote: {')
  assert.equal(en("{n, plural, other {it''s #}}", { n: 2 }), "it's 2")
})

test('ICU number styles are applied', () => {
  assert.equal(en('{n, number, percent}', { n: 0.25 }), '25%')
  assert.equal(en('{n, number, integer}', { n: 3.7 }), '4')
  assert.equal(en('{n, number, ::currency/USD}', { n: 12.5 }), '$12.50')
  assert.equal(en('{n, number, ::compact-short}', { n: 1500 }), '1.5K')
})

test('ICU date and time styles are applied', () => {
  const date = new Date('2024-01-15T12:00:00Z')
  assert.equal(en('{d, date, short}', { d: date }, { timeZone: 'UTC' }), '1/15/24')
  assert.match(en('{d, date, full}', { d: date }, { timeZone: 'UTC' }), /Monday, January 15, 2024/)
  assert.equal(en('{d, time, short}', { d: date }, { timeZone: 'UTC' }), '12:00 PM')
})

test('timeZone pins date formatting for server and client', () => {
  const instant = new Date('2024-01-15T23:30:00Z')
  assert.equal(en('{d, date, short}', { d: instant }, { timeZone: 'UTC' }), '1/15/24')
  assert.equal(en('{d, date, short}', { d: instant }, { timeZone: 'Asia/Shanghai' }), '1/16/24')
})

test('exact branches accept decimals and negatives', () => {
  assert.equal(
    renderMessage('{n, plural, =1.5 {one and a half} other {#}}', { n: 1.5 }, undefined, 'en'),
    'one and a half'
  )
  assert.equal(
    renderMessage('{n, plural, =-1 {minus one} other {#}}', { n: -1 }, undefined, 'en'),
    'minus one'
  )
})

test('an invalid date degrades to raw text instead of throwing', () => {
  assert.equal(en('{d, date, short}', { d: 'garbage' }), '{d, date, short}')
  assert.equal(en('{d, date, short}', { d: new Date(NaN) }), '{d, date, short}')
})

test('{d, date, relative} renders like formatDate', () => {
  const threeDaysAgo = new Date(Date.now() - 3 * 864e5)
  assert.equal(en('{d, date, relative}', { d: threeDaysAgo }), '3 days ago')
})