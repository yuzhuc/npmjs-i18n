/**
 * Micro-benchmark for the render hot path. Run with `npm run bench`.
 *
 * The caches in `message.ts` and `translator.ts` exist because of these
 * numbers; re-run this before and after touching either.
 * Baseline output lives in `scripts/bench.baseline.txt`.
 */
import { defineI18n } from '../dist/esm/core.js'
import { createLocaleStore } from '../dist/esm/render.js'

const i18n = defineI18n({
  locales: ['en'],
  defaultLocale: 'en',
  messages: {
    en: {
      plain: 'Hello there',
      hi: 'Hi {name}',
      items: '{count, plural, one {# item} other {# items}}',
      inline: 'one:{count} item|other:{count} items',
    },
  },
})

const t = i18n.createTranslator('en')

function bench(label, iterations, fn) {
  for (let i = 0; i < 2000; i++) fn()
  const start = process.hrtime.bigint()
  for (let i = 0; i < iterations; i++) fn()
  const ms = Number(process.hrtime.bigint() - start) / 1e6
  console.log(`${label.padEnd(10)} ${(iterations / ms / 1000).toFixed(0).padStart(4)}M ops/s  ${ms.toFixed(0)}ms`)
}

bench('plain', 1e6, () => t('plain'))
bench('interp', 5e5, () => t('hi', { name: 'A' }))
bench('icu', 3e5, () => t('items', { count: 2 }))
bench('inline', 3e5, () => t('inline', { count: 2 }))
bench('missing', 1e6, () => t('nope'))

// Translators live in the core cache; this is the path Vue and
// React's useSyncExternalStore bindings actually call.
const store = createLocaleStore(i18n, { locale: 'en', persist: false })
bench('store.t', 5e5, () => store.t('hi', { name: 'A' }))
