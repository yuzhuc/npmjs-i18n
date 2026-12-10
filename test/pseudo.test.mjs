/**
 * `pseudoLocalize` accents prose but keeps every placeholder, ICU branch,
 * and quoted literal structurally intact: a pseudo dictionary must render
 * through the same parser, with values substituted and plurals selected
 * exactly as the source message would.
 *
 * Expectations use code points rather than accented glyphs so the file
 * stays ASCII: C(0x0126, 0x00ec) is "Hi" pseudo-localized.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { buildTranslator, pseudoLocalize } from '../dist/esm/core.js'

const C = (...codes) => String.fromCharCode(...codes)
const t = (dict, key, values) => buildTranslator(dict, undefined, undefined, 'en')(key, values)

test('plain text is accented, marked, and padded', () => {
  assert.equal(pseudoLocalize({ m: 'Hi' }).m, '[!! ' + C(0x0126, 0x00ec) + '~ !!]')
})

test('placeholders stay verbatim while prose around them is accented', () => {
  assert.equal(
    pseudoLocalize({ m: 'Hi {name}' }).m,
    '[!! ' + C(0x0126, 0x00ec) + ' {name}~~~ !!]'
  )
  assert.equal(t(pseudoLocalize({ m: 'Hi {name}' }), 'm', { name: 'Al' }), '[!! ' + C(0x0126, 0x00ec) + ' Al~~~ !!]')
})

test('ICU plurals keep their branches and still render counts', () => {
  const dict = pseudoLocalize({ cart: '{count, plural, one {# item} other {# items}}' })
  assert.ok(dict.cart.includes('{count, plural, '))
  assert.ok(dict.cart.includes('one {# ') && dict.cart.includes('other {# '))
  assert.ok(!dict.cart.includes('item'), 'prose must be accented, not left raw')
  const item = C(0x00ec, 0x0167, 0x00eb, 0x1e41)
  const items = item + C(0x0161)
  assert.ok(t(dict, 'cart', { count: 1 }).startsWith('[!! 1 ' + item))
  assert.ok(t(dict, 'cart', { count: 5 }).startsWith('[!! 5 ' + items))
})

test('ICU selects keep their branches and still dispatch on values', () => {
  const dict = pseudoLocalize({ msg: '{gender, select, male {He} female {She} other {They}}' })
  assert.ok(dict.msg.includes('{gender, select, male {'))
  assert.ok(t(dict, 'msg', { gender: 'male' }).startsWith('[!! ' + C(0x0126, 0x00eb)))
  assert.ok(t(dict, 'msg', { gender: 'female' }).startsWith('[!! ' + C(0x0160, 0x0127, 0x00eb)))
  assert.ok(t(dict, 'msg', { gender: 'x' }).startsWith('[!! ' + C(0x0166, 0x0127, 0x00eb, 0x00ff)))
})

test('plural offsets and exact branches survive pseudo-localization', () => {
  const dict = pseudoLocalize({
    msg: '{n, plural, offset:1 =0 {nobody} one {# friend} other {# friends}}',
  })
  assert.ok(dict.msg.includes('offset:1'))
  assert.ok(dict.msg.includes('=0 {'))
  assert.ok(
    t(dict, 'msg', { n: 0 }).includes(C(0x00f1, 0x00f2, 0x1e03, 0x00f2, 0x010f, 0x00ff))
  )
  assert.ok(t(dict, 'msg', { n: 2 }).startsWith('[!! 1 '))
})

test('inline one:/other: forms wrap per form and still take counts', () => {
  const src = 'one:{count} item|other:{count} items'
  const item = C(0x00ec, 0x0167, 0x00eb, 0x1e41)
  assert.equal(
    pseudoLocalize({ m: src }).m,
    'one:[!! {count} ' + item + '~~~~ !!]|other:[!! {count} ' + item + C(0x0161) + '~~~~~ !!]'
  )
  const dict = pseudoLocalize({ m: src })
  assert.ok(t(dict, 'm', { count: 1 }).includes('1 ' + item))
  assert.ok(t(dict, 'm', { count: 3 }).includes('3 ' + item + C(0x0161)))
})

test('quoted sections stay quoted and render literally', () => {
  const said = C(0x0161, 0x00e0, 0x00ec, 0x010f)
  assert.equal(
    pseudoLocalize({ m: "said '{name}'" }).m,
    "[!! " + said + " '{name}'~~~~~ !!]"
  )
  const rendered = t(pseudoLocalize({ m: "said '{name}'" }), 'm', { name: 'Al' })
  assert.ok(rendered.includes('{name}') && !rendered.includes("Al"), 'quoted braces must not substitute')
  assert.ok(!rendered.includes('Al'))
  assert.ok(t(pseudoLocalize({ m: "it''s" }), 'm').includes("'"))
})

test('the source dictionary is never mutated', () => {
  const src = Object.freeze({ a: 'Hi', ns: Object.freeze({ b: 'Bye' }) })
  const snap = JSON.stringify(src)
  const out = pseudoLocalize(src)
  assert.equal(JSON.stringify(src), snap)
  assert.ok(Object.isFrozen(src) && Object.isFrozen(src.ns))
  assert.notEqual(out, src)
  assert.notEqual(out.ns, src.ns)
  assert.equal(out.ns.b, '[!! ' + C(0x1e02, 0x00ff, 0x00eb) + '~ !!]')
})

test('__proto__ keys survive as own data properties', () => {
  const src = JSON.parse('{"__proto__": "Hi", "ok": "Bye"}')
  const out = pseudoLocalize(src)
  assert.ok(Object.hasOwn(out, '__proto__'))
  assert.equal(Object.getPrototypeOf(out), Object.prototype)
  assert.equal(out['__proto__'], '[!! ' + C(0x0126, 0x00ec) + '~ !!]')
})

test('an empty message still wraps', () => {
  assert.equal(pseudoLocalize({ m: '' }).m, '[!!  !!]')
})

test('every ASCII letter maps to exactly one BMP stand-in', () => {
  const abc = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
  const out = pseudoLocalize({ m: abc }).m
  assert.equal(out.length, 4 + 52 + 18 + 4)
  assert.ok(!/[A-Za-z]/.test(out))
  assert.ok(out.startsWith('[!! ') && out.endsWith(' !!]'))
})

test('number, date, and unknown spans stay verbatim and render values', () => {
  const dict = pseudoLocalize({ m: '{n, number} / {x, foo} / {d, date}' })
  assert.ok(dict.m.includes('{n, number}'))
  assert.ok(dict.m.includes('{x, foo}'))
  assert.ok(dict.m.includes('{d, date}'))
  const rendered = t(dict, 'm', { n: 1234.5, x: 'x', d: new Date('2026-01-02T00:00:00Z') })
  assert.ok(rendered.includes('1,234.5'))
  assert.ok(rendered.includes('{x, foo}'))
})

test('inline forms with pipes inside braces wrap per form', () => {
  const msg = 'one:{g, select, a {x|y} other {z}}|other:{n}'
  const dict = pseudoLocalize({ m: msg })
  assert.ok(dict.m.startsWith('one:[!! {g, select, '))
  assert.equal(dict.m.split('|other:').length, 2)
  const rendered = t(dict, 'm', { count: 1, g: 'a' })
  assert.ok(rendered.includes(C(0x1e8b) + '|' + C(0x00ff)))
})
