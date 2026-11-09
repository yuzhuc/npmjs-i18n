/**
 * Loads the package through its own `exports` map — exactly how a consumer
 * resolves it — once as ESM and once as CJS, and checks the two agree.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

const ENTRY_POINTS = [
  '.',
  './ssr',
  './react',
  './next',
  './format',
  './seo',
  './head',
  './trans',
  './routing',
  './vue',
  './nuxt',
  './render',
]

test('every entry point resolves for both import and require', async () => {
  const esm = await Promise.all(
    ENTRY_POINTS.map(async (entry) => {
      const mod = await import(`@yuzhuc/i18n${entry === '.' ? '' : entry.slice(1)}`)
      return [entry, Object.keys(mod).sort()]
    })
  )
  const cjs = ENTRY_POINTS.map((entry) => {
    const mod = require(`@yuzhuc/i18n${entry === '.' ? '' : entry.slice(1)}`)
    return [entry, Object.keys(mod).sort()]
  })

  for (const [entry, keys] of esm) {
    assert.ok(keys.length > 0, `ESM ${entry} exported nothing`)
  }
  assert.deepEqual(cjs, esm, 'CJS and ESM entry points must export the same names')
})

test('the React entry keeps its client directive in both formats', () => {
  for (const file of ['dist/esm/react.js', 'dist/cjs/react.js']) {
    const first = require('node:fs').readFileSync(file, 'utf8').split('\n')[0].trim()
    assert.equal(first, "'use client';", `${file} must start with the client directive`)
  }
})

test('the CJS React entry is still strict mode', () => {
  const source = require('node:fs').readFileSync('dist/cjs/react.js', 'utf8')
  assert.ok(source.includes('"use strict";'), 'CJS entry lost its strict mode')
})
