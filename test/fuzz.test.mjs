import test from 'node:test'
import assert from 'node:assert/strict'
import { renderMessage } from '../dist/esm/internal/message.js'
import { parseRich } from '../dist/esm/internal/rich.js'
import { pseudoLocalize } from '../dist/esm/internal/pseudo.js'
import { flattenKeys, isMessageTree } from '../dist/esm/internal/dictionary.js'

// A seeded PRNG (mulberry32): the fuzz corpus is identical on every run,
// so a failure reproduces by seed instead of flaking in CI.
function rng(seed) {
  let state = seed >>> 0
  return () => {
    state |= 0
    state = (state + 0x6d2b79f5) | 0
    let word = Math.imul(state ^ (state >>> 15), 1 | state)
    word = (word + Math.imul(word ^ (word >>> 7), 61 | word)) ^ word
    return ((word ^ (word >>> 14)) >>> 0) / 4294967296
  }
}

const GLYPHS = ['{', '}', '|', '<', '>', '/', "'", '#', 'a', 'n', '0', ' ', '=', '.', ',']

function soup(rand, max) {
  const length = Math.floor(rand() * max)
  let out = ''
  for (let i = 0; i < length; i++) out += GLYPHS[Math.floor(rand() * GLYPHS.length)]
  return out
}

test('renderMessage never throws on brace-heavy templates', () => {
  const rand = rng(20261211)
  for (let i = 0; i < 10000; i++) {
    const template = soup(rand, 40)
    const values = rand() < 0.5 ? { n: Math.floor(rand() * 5), name: soup(rand, 8) } : undefined
    const options = rand() < 0.25 ? { count: Math.floor(rand() * 5) } : undefined
    const out = renderMessage(template, values, options, 'en')
    assert.equal(typeof out, 'string')
  }
})

test('parseRich never throws on tag soup', () => {
  const rand = rng(77)
  for (let i = 0; i < 5000; i++) {
    const nodes = parseRich(soup(rand, 30))
    assert.equal(Array.isArray(nodes), true)
  }
})

test('pseudoLocalize never throws and keeps every key', () => {
  const rand = rng(913)
  for (let i = 0; i < 2000; i++) {
    const tree = {}
    const keys = 1 + Math.floor(rand() * 4)
    for (let k = 0; k < keys; k++) {
      if (rand() < 0.3) tree['k' + k] = { nested: soup(rand, 24) }
      else tree['k' + k] = soup(rand, 24)
    }
    const out = pseudoLocalize(tree)
    assert.equal(isMessageTree(out), true)
    assert.deepEqual(flattenKeys(out).sort(), flattenKeys(tree).sort())
  }
})