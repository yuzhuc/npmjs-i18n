#!/usr/bin/env node
/**
 * The `yuc-i18n` command: `init` scaffolds an i18n directory, `check` audits
 * the dictionaries for missing keys and placeholder drift (for CI).
 *
 *   yuc-i18n init [dir] [--force]
 *   yuc-i18n check [dir] [--default <locale>]
 *   yuc-i18n sync [dir] [--default <locale>] [--write]
 *   yuc-i18n pseudo [dir] [--default <locale>] [--locale <code>] [--write]
 *
 * Writes config.ts, index.ts, README.md and dictionaries/en.json + zh.json,
 * plus plugins/i18n.ts and head.ts for Nuxt, proxy.ts for Next.js. The files
 * are framework-agnostic: Next.js, Nuxt, React and Vue apps import the same i18n.
 * Existing files are left alone unless --force is passed.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, extname, join, relative, resolve } from 'node:path'
import {
  flattenKeys,
  hasOwn,
  isMessageTree,
  missingKeysIn,
  placeholderMismatches,
} from './internal/dictionary.js'
import { pseudoLocalize } from './internal/pseudo.js'
import type { MessageTree } from './internal/types.js'

function usage(): string {
  return [
    'usage: yuc-i18n init [dir] [--force] [--no-backup]',
    '       yuc-i18n check [dir] [--default <locale>]',
    '       yuc-i18n sync [dir] [--default <locale>] [--write]',
    '       yuc-i18n pseudo [dir] [--default <locale>] [--locale <code>] [--write]',
    '       yuc-i18n keys [dir] [--source <dir>] [--default <locale>]',
    '',
    '  init     scaffold config.ts, index.ts, README.md and empty dictionaries',
    '  check    report missing keys and placeholder drift (exit 1 on problems)',
    '  sync     fill missing keys from the default locale (preview unless --write)',
    '  pseudo   scaffold an accented pseudo locale for screenshot passes',
    '  keys     report referenced-but-missing and unreferenced keys (exit 1 on missing)',
    '',
    '  dir       target directory (default: i18n)',
    '  --force   overwrite files that already exist (init)',
'  --no-backup  skip the .backup/<timestamp> copy (init)',
    '  --default compare against this locale (default: en)',
    '  --locale  pseudo-locale file to write (pseudo; default: qps-ploc)',
    '  --write   apply sync/pseudo changes (otherwise they only preview)',
    '  --source  source tree to scan for t() calls (keys; default: src)',
    '  --version print the package version and exit',
  ].join('\n')
}

const CONFIG_TS = [
  'export const locales = [\'en\', \'zh\'] as const',
  'export type Locale = (typeof locales)[number]',
  'export const defaultLocale: Locale = \'en\'',
  'export const displayNames = {',
  '  en: { native: \'English\', english: \'English\' },',
  '  zh: { native: \'中文\', english: \'Chinese\' },',
  '} as const',
  '',
].join('\n')

type Framework = 'next' | 'nuxt' | 'react' | 'vue'

/** The app framework from its manifest, for a wired-up index.ts. Absent when unknown. */
function detectFramework(): Framework | undefined {
  let manifest: { dependencies?: Record<string, string>; devDependencies?: Record<string, string> }
  try {
    manifest = JSON.parse(readFileSync('package.json', 'utf8'))
  } catch {
    return undefined
  }
  const deps = { ...manifest.devDependencies, ...manifest.dependencies }
  if (deps.next !== undefined) return 'next'
  if (deps.nuxt !== undefined) return 'nuxt'
  if (deps.react !== undefined) return 'react'
  if (deps.vue !== undefined) return 'vue'
  return undefined
}

const INDEX_BASE = [
  'import { defineI18n } from \'@yuzhuc/i18n\'',
  'import { defaultLocale, displayNames, locales } from \'./config.js\'',
  '// Plain JSON imports: bundlers take them as-is; for tsc set resolveJsonModule.',
  'import en from \'./dictionaries/en.json\'',
  'import zh from \'./dictionaries/zh.json\'',
  '',
  'export const i18n = defineI18n({ locales, defaultLocale, messages: { en, zh }, displayNames })',
  'export * from \'./config.js\'',
]

/** One import away: the framework's usual helpers, re-exported from the same module. */
const INDEX_EXTRA: Record<Framework, string[]> = {
  next: [
    'export { createLocaleMiddleware, getI18n, getI18nLocale, getI18nLocaleOrNull, i18nStaticParams, localeMetadata } from \'@yuzhuc/i18n/next\'',
    'export { I18nProvider, TransFromContext, useLocale, useTranslations } from \'@yuzhuc/i18n/react\'',
    'export { Trans } from \'@yuzhuc/i18n/react-trans\'',
  ],
  nuxt: [
    'export { useLocalePageMeta } from \'./head.js\'',
    'export { createLocaleServerMiddleware, createNuxtI18nPlugin } from \'@yuzhuc/i18n/nuxt\'',
    'export { Trans, createI18nPlugin, useI18n, useLocale, useTranslations } from \'@yuzhuc/i18n/vue\'',
    'export { localeHead } from \'@yuzhuc/i18n/head\'',
  ],
  react: [
    'export { I18nProvider, TransFromContext, useLocale, useLocaleStore, useTranslations } from \'@yuzhuc/i18n/react\'',
    'export { Trans } from \'@yuzhuc/i18n/react-trans\'',
    'export { createLocaleStore } from \'@yuzhuc/i18n/render\'',
  ],
  vue: [
    'export { Trans, createI18nPlugin, useI18n, useLocale, useTranslations } from \'@yuzhuc/i18n/vue\'',
    'export { createLocaleStore } from \'@yuzhuc/i18n/render\'',
  ],
}

function indexTs(framework: Framework | undefined): string {
  const lines = [...INDEX_BASE]
  if (framework !== undefined) lines.push('', ...INDEX_EXTRA[framework])
  lines.push('')
  return lines.join('\n')
}


const EMPTY_DICT = '{}\n'

/** What init leaves in the target directory: layout, import groups, add-a-language. */
const README_MD = [
  '# i18n',
  '',
  'Scaffolded by `yuc-i18n init`. Everything imports from `./index.ts`, so adding',
  'a locale or swapping a helper touches one directory.',
  '',
  '## Layout',
  '',
  '| File | What lives here |',
  '| --- | --- |',
  '| `config.ts` | `locales`, `defaultLocale`, `displayNames` \u2014 the source of truth for languages |',
  '| `index.ts` | the `i18n` instance plus framework helpers, re-exported in one place |',
  '| `dictionaries/*.json` | one file per locale; keys must match exactly |',
  '| `../plugins/i18n.ts` | Nuxt only: the plugin that installs `i18n` for pages |',
  '| `head.ts` | Nuxt only: `useLocalePageMeta(path, title, description)` |',
  '| `../proxy.ts` | Next.js only: locale negotiation and redirects for server rendering |',
  '',
  '## Import from here',
  '',
  'The packages this module draws from. `index.ts` re-exports your framework\'s',
  'subset; re-export more from the same entries as the app grows:',
  '',
  '- `./config.js` \u2014 `locales`, `Locale`, `defaultLocale`, `displayNames`',
  '- `@yuzhuc/i18n` \u2014 `defineI18n`, `getLocaleDirection`, locale utilities',
  '- `@yuzhuc/i18n/seo` \u2014 `buildPageMetadata`, `generateAlternates`, `generateRobots`, `generateSitemap`, `getBaseUrl`, `generateWebsiteJsonLd`, `getOgLocale`, `getOgLocaleAlternates`, `serializeJsonLd`, `serializeRobots`, `serializeSitemap` (`getMetadataBase` for Next.js metadata)',
  '- `@yuzhuc/i18n/routing` \u2014 `LOCALE_COOKIE`, `negotiateLocale`, `normalizeLocalePath`, `planLocaleRedirect`, `readLocaleCookie`, `resolveClientLocale`, `stripLocale`, `switchLocalePath`, `writeLocaleCookie`',
  '- `@yuzhuc/i18n/next` \u2014 `createLocaleMiddleware`, `getI18n`, `getI18nLocale`, `getI18nLocaleOrNull`, `i18nStaticParams`, `localeMetadata`',
  '- `@yuzhuc/i18n/nuxt` \u2014 `createLocaleServerMiddleware`, `createNuxtI18nPlugin`',
  '- `@yuzhuc/i18n/react` \u2014 `I18nProvider`, `TransFromContext`, `useI18n`, `useLocale`, `useLocaleStore`, `useTranslations`; `@yuzhuc/i18n/react-trans` adds `Trans`, `createTrans`',
  '- `@yuzhuc/i18n/vue` \u2014 `Trans`, `createI18nPlugin`, `useFormatter`, `useI18n`, `useLocale`, `useTranslations`',
  '- `@yuzhuc/i18n/head` \u2014 `localeHead` (title/meta/link/script objects for `useHead()`)',
  '- `@yuzhuc/i18n/render` \u2014 render-mode plans and `createLocaleStore`',
  '',
  '## Add a language',
  '',
  '1. Add the code to `locales` in `config.ts`, import its dictionary in `index.ts` and pass it to `messages`.',
  '2. Copy `dictionaries/en.json` to `dictionaries/<code>.json` and translate it (keys must match `en.json` exactly).',
  '3. Run `yuc-i18n check` to verify keys and placeholders.',
  '',
  'As the app grows, centralize app-owned values in `config.ts` (`landingPath`,',
  '`localeParam`, `ogLocaleMap`, `siteName`, \u2026) and pass them into `useLocalePageMeta`',
  '(Nuxt, via `extra`) or `buildPageMetadata` (Next.js).',
  '',
  '## Commands',
  '',
  '- `yuc-i18n check` \u2014 missing keys, surplus keys, placeholder drift (CI-ready)',
  '- `yuc-i18n sync --write` \u2014 backfill missing keys from the default locale',
  '- `yuc-i18n pseudo --write` \u2014 scaffold an accented pseudo locale for screenshot passes',
  '- `yuc-i18n keys --source <dir>` \u2014 keys referenced by `t()` calls but missing from dictionaries',
  '',
  'Full docs: the `@yuzhuc/i18n` package README.',
  '',
].join('\n')

/** Nuxt plugin wiring: installs i18n, checks dictionaries in dev. Kept always. */
const NUXT_PLUGIN = [
  'import { createNuxtI18nPlugin } from \'@yuzhuc/i18n/nuxt\'',
  'import { i18n } from \'~/i18n\'',
  '',
  'export default defineNuxtPlugin((nuxtApp) => {',
  '  // Development only: missing keys and placeholder drift, once per locale.',
  '  // Server-side keeps it out of the browser console.',
  '  if (import.meta.dev && import.meta.server) i18n.checkMessages()',
  '',
  '  createNuxtI18nPlugin(i18n)(nuxtApp)',
  '})',
  '',
].join('\n')

/** Nuxt page-head helper: localeHead fed to useHead, app values via `extra`. */
const HEAD_TS = [
  'import { localeHead, type LocaleHeadInput } from \'@yuzhuc/i18n/head\'',
  'import { useI18n } from \'@yuzhuc/i18n/vue\'',
  'import type { Locale } from \'./config.js\'',
  'import { i18n } from \'./index.js\'',
  '',
  '/**',
  ' * Canonical, hreflang, Open Graph and JSON-LD for one localised page.',
  ' * App-owned values (baseUrl, siteName, maps) come through `extra`, so this',
  ' * file stays free of project specifics.',
  ' */',
  'export function useLocalePageMeta(',
  '  path: string,',
  '  title: () => string,',
  '  description: () => string,',
  '  extra: Partial<LocaleHeadInput<Locale>> = {},',
  '): void {',
  '  const { locale } = useI18n()',
  '  useHead(() =>',
  '    localeHead(i18n, {',
  '      ...extra,',
  '      locale: locale.value,',
  '      path,',
  '      title: title(),',
  '      description: description(),',
  '    }),',
  '  )',
  '}',
  '',
].join('\n')

/** Next.js locale negotiation. Outside the i18n directory; kept always. */
const PROXY_TS = [
  'import { createLocaleMiddleware } from \'@yuzhuc/i18n/next\'',
  'import { i18n } from \'./i18n\'',
  '',
  '// No matcher: the middleware skips assets and /api itself.',
  'export const proxy = createLocaleMiddleware(i18n)',
  '',
].join('\n')

/**
 * True when the source lives under `src/` (Next `src/app`, Vite, Vue):
 * scaffolding follows it there.
 */
function isSrcLayout(): boolean {
  if (existsSync(join('src', 'app')) || existsSync(join('src', 'pages'))) return true
  return ['main.ts', 'main.tsx', 'main.js', 'main.vue', 'App.vue', 'App.tsx'].some((entry) => existsSync(join('src', entry)))
}

/**
 * A Nuxt 4 `app/` layout: `nuxt.config` plus the directory. Both halves
 * matter - a root-mode Next.js app also has a top-level `app/`.
 */
function isNuxtAppLayout(): boolean {
  if (existsSync('app') === false) return false
  return ['nuxt.config.ts', 'nuxt.config.mts', 'nuxt.config.mjs', 'nuxt.config.js'].some((entry) => existsSync(entry))
}

/** Where an omitted directory points: whichever of `app/i18n`, `src/i18n` exists, else `i18n`. */
function autoDir(): string {
  if (existsSync(join('app', 'i18n'))) return join('app', 'i18n')
  return existsSync(join('src', 'i18n')) ? join('src', 'i18n') : 'i18n'
}

type Plan = { file: string; content: string; keep?: boolean }

/** Local `YYYYMMDD-HHmmss` for a backup directory. */
function backupStamp(now: Date = new Date()): string {
  const part = (n: number): string => String(n).padStart(2, '0')
  return `${now.getFullYear()}${part(now.getMonth() + 1)}${part(now.getDate())}-${part(now.getHours())}${part(now.getMinutes())}${part(now.getSeconds())}`
}

/**
 * Copies the existing directory aside before `init --backup` writes over it.
 * Skips `.backup` itself, so backups never nest; a taken stamp gets `-2`.
 */
function copyTree(src: string, dest: string): void {
  mkdirSync(dest, { recursive: true })
  for (const entry of readdirSync(src, { withFileTypes: true })) {
    if (entry.name === '.backup') continue
    const from = join(src, entry.name)
    const to = join(dest, entry.name)
    if (entry.isDirectory()) copyTree(from, to)
    else if (entry.isFile()) copyFileSync(from, to)
  }
}

function backupExisting(dir: string): string {
  const base = join(dir, '.backup', backupStamp())
  let dest = base
  for (let n = 2; existsSync(dest); n++) dest = `${base}-${n}`
  copyTree(dir, dest)
  return relative(process.cwd(), dest)
}
function init(args: string[]): number {
  const force = args.includes('--force')
  const backup = args.includes('--no-backup') === false
  const positional = args.filter((arg) => arg !== '--force' && arg !== '--no-backup')
  for (const arg of positional) {
    if (arg.startsWith('-')) {
      console.error('yuc-i18n: unknown option ' + arg)
      return 1
    }
  }
  if (positional.length > 1) {
    console.error('yuc-i18n: init takes at most one directory')
    return 1
  }
  const dir = resolve(
    positional[0] ?? (isNuxtAppLayout() ? join('app', 'i18n') : isSrcLayout() ? join('src', 'i18n') : 'i18n')
  )
  const framework = detectFramework()
  if (framework !== undefined) console.log('detected ' + framework + ', wiring index.ts for it')
  const plans: Plan[] = [
    { file: join(dir, 'config.ts'), content: CONFIG_TS },
    { file: join(dir, 'index.ts'), content: indexTs(framework) },
    { file: join(dir, 'README.md'), content: README_MD },
    { file: join(dir, 'dictionaries', 'en.json'), content: EMPTY_DICT },
    { file: join(dir, 'dictionaries', 'zh.json'), content: EMPTY_DICT },
  ]
  // The Nuxt plugin lives outside the i18n directory and follows the project
  // layout, not the target directory.
  if (framework === 'nuxt') {
    plans.push({ file: join(dir, 'head.ts'), content: HEAD_TS })
    plans.push({
      file: resolve(isNuxtAppLayout() ? join('app', 'plugins', 'i18n.ts') : join('plugins', 'i18n.ts')),
      content: NUXT_PLUGIN,
      keep: true,
    })
  }
  if (framework === 'next') {
    plans.push({
      file: resolve(isSrcLayout() ? join('src', 'proxy.ts') : 'proxy.ts'),
      content: PROXY_TS,
      keep: true,
    })
  }

  const willWrite = plans.some((plan) => {
    if (existsSync(plan.file) === false) return true
    if (plan.file.endsWith('.json') || plan.keep === true) return false
    return force
  })
  if (backup && willWrite && existsSync(dir)) console.log('backup ' + backupExisting(dir))
  for (const plan of plans) {
    const shown = relative(process.cwd(), plan.file)
    if (existsSync(plan.file)) {
      // Dictionaries and the Nuxt plugin are user content: kept always, even under --force.
      if (plan.file.endsWith('.json') || plan.keep === true) {
        console.log('skip ' + shown + ' (exists; your content is kept)')
        continue
      }
      if (force === false) {
        console.log('skip ' + shown + ' (exists; pass --force to overwrite)')
        continue
      }
    }
    mkdirSync(dirname(plan.file), { recursive: true })
    writeFileSync(plan.file, plan.content)
    console.log('wrote ' + shown)
  }
  return 0
}

type Loaded = {
  dictDir: string
  locales: string[]
  fallback: string
  dictionaries: Map<string, MessageTree>
}

/** Reads and validates every dictionary once; check, sync and pseudo share it. */
function loadDictionaries(
  dir: string | undefined,
  defaultLocale: string | undefined
): Loaded | null {
  const root = resolve(dir ?? autoDir())
  const nested = join(root, 'dictionaries')
  const dictDir = existsSync(nested) ? nested : root
  const shown = relative(process.cwd(), dictDir)
  let files: string[]
  try {
    files = readdirSync(dictDir).filter((name) => name.endsWith('.json')).sort()
  } catch {
    console.error('yuc-i18n: cannot read ' + shown)
    return null
  }
  if (files.length === 0) {
    console.error('yuc-i18n: no dictionaries in ' + shown)
    return null
  }
  const locales = files.map((file) => file.slice(0, -'.json'.length))
  const fallback = defaultLocale ?? (locales.includes('en') ? 'en' : locales[0])
  if (locales.includes(fallback) === false) {
    console.error('yuc-i18n: no ' + fallback + '.json in ' + shown)
    return null
  }
  const dictionaries = new Map<string, MessageTree>()
  for (const locale of locales) {
    let parsed: unknown
    try {
      parsed = JSON.parse(readFileSync(join(dictDir, locale + '.json'), 'utf8'))
    } catch {
      console.error('yuc-i18n: ' + locale + '.json is not valid JSON')
      return null
    }
    if (isMessageTree(parsed) === false) {
      console.error('yuc-i18n: ' + locale + '.json is not a dictionary of strings')
      return null
    }
    dictionaries.set(locale, parsed)
  }
  return { dictDir, locales, fallback, dictionaries }
}

/** `97.20` -> `'97.2'`, `100.00` -> `'100'`: coverage reads clean either way. */
function percent(value: number): string {
  return String(Number(value.toFixed(1)))
}

function check(args: string[]): number {
  let dir: string | undefined
  let defaultLocale: string | undefined
  let wantValue = false
  for (const arg of args) {
    if (wantValue) {
      wantValue = false
      if (arg.startsWith('-')) {
        console.error('yuc-i18n: --default needs a locale')
        return 1
      }
      defaultLocale = arg
    } else if (arg === '--default') {
      wantValue = true
    } else if (arg.startsWith('-')) {
      console.error('yuc-i18n: unknown option ' + arg)
      return 1
    } else if (dir !== undefined) {
      console.error('yuc-i18n: check takes at most one directory')
      return 1
    } else {
      dir = arg
    }
  }
  if (wantValue) {
    console.error('yuc-i18n: --default needs a locale')
    return 1
  }
  const loaded = loadDictionaries(dir, defaultLocale)
  if (loaded === null) return 1
  const { locales, fallback, dictionaries } = loaded
  // The fallback is validated above, so it is always present.
  const reference = dictionaries.get(fallback) as MessageTree
  const total = flattenKeys(reference).length
  let problems = 0
  let missingTotal = 0
  for (const locale of locales) {
    if (locale === fallback) continue
    // Every listed locale was just parsed, so this is always present.
    const target = dictionaries.get(locale) as MessageTree
    const missing = missingKeysIn(reference, target)
    const surplus = missingKeysIn(target, reference)
    const drift = placeholderMismatches(reference, target)
    if (missing.length === 0 && surplus.length === 0 && drift.length === 0) continue
    problems++
    missingTotal += missing.length
    const coverage =
      total === 0 ? '' : `, ${percent(((total - missing.length) / total) * 100)}% translated`
    console.log(fallback + ' -> ' + locale + ': ' + missing.length + ' missing, ' + surplus.length + ' surplus, ' + drift.length + ' placeholder drift' + coverage)
    for (const key of missing) console.log('  missing: ' + key)
    for (const key of surplus) console.log('  surplus: ' + key)
    for (const { key, missing: gone, surplus: extra } of drift) {
      console.log('  drift: ' + key + ' (missing ' + (gone.join(', ') || '-') + '; surplus ' + (extra.join(', ') || '-') + ')')
    }
  }
  const compared = locales.length - 1
  const overall =
    compared === 0 || total === 0
      ? ''
      : ` (${percent(((total * compared - missingTotal) / (total * compared)) * 100)}% translated)`
  if (problems > 0) {
    console.log('check failed: ' + problems + ' locale(s) differ from ' + fallback + overall)
    return 1
  }
  console.log('check ok: ' + locales.length + ' locale(s), all keys match ' + fallback + overall)
  return 0
}

/**
 * Copies the reference text into missing keys. Adds, never overwrites:
 * shape mismatches stay for `check` to report and a human to resolve.
 */
function fillMissing(reference: MessageTree, target: MessageTree): string[] {
  const filled: string[] = []
  const visit = (ref: MessageTree, tgt: MessageTree, path: string): void => {
    for (const key of Object.keys(ref)) {
      const full = path ? `${path}.${key}` : key
      if (!hasOwn(tgt, key)) {
        // Dictionaries are JSON, so a round trip copies subtrees exactly.
        ;(tgt as Record<string, unknown>)[key] = JSON.parse(JSON.stringify(ref[key]))
        filled.push(full)
        continue
      }
      const expected = ref[key]
      const actual = tgt[key]
      if (typeof expected === 'object' && typeof actual === 'object') {
        visit(expected, actual, full)
      }
    }
  }
  visit(reference, target, '')
  return filled
}

/** The indent the file already uses, so `--write` keeps its style. */
function detectIndent(text: string): string {
  const match = /\n([ \t]+)\S/.exec(text)
  return match === null ? '  ' : match[1]
}

function sync(args: string[]): number {
  let dir: string | undefined
  let defaultLocale: string | undefined
  let wantValue = false
  let write = false
  for (const arg of args) {
    if (wantValue) {
      wantValue = false
      if (arg.startsWith('-')) {
        console.error('yuc-i18n: --default needs a locale')
        return 1
      }
      defaultLocale = arg
    } else if (arg === '--default') {
      wantValue = true
    } else if (arg === '--write') {
      write = true
    } else if (arg.startsWith('-')) {
      console.error('yuc-i18n: unknown option ' + arg)
      return 1
    } else if (dir !== undefined) {
      console.error('yuc-i18n: sync takes at most one directory')
      return 1
    } else {
      dir = arg
    }
  }
  if (wantValue) {
    console.error('yuc-i18n: --default needs a locale')
    return 1
  }
  const loaded = loadDictionaries(dir, defaultLocale)
  if (loaded === null) return 1
  const { dictDir, locales, fallback, dictionaries } = loaded
  const reference = dictionaries.get(fallback) as MessageTree
  let filledTotal = 0
  for (const locale of locales) {
    if (locale === fallback) continue
    const target = dictionaries.get(locale) as MessageTree
    const filled = fillMissing(reference, target)
    if (filled.length === 0) continue
    filledTotal += filled.length
    if (write) {
      const file = join(dictDir, locale + '.json')
      writeFileSync(file, JSON.stringify(target, null, detectIndent(readFileSync(file, 'utf8'))) + '\n')
    }
    console.log(
      locale +
        (write ? ': filled ' : ': would fill ') +
        filled.length +
        ' keys from ' +
        fallback +
        ' (' +
        filled.join(', ') +
        ')'
    )
  }
  if (filledTotal === 0) {
    console.log('sync ok: ' + locales.length + ' locale(s), nothing to fill')
    return 0
  }
  console.log(write ? 'sync ok: filled ' + filledTotal + ' keys' : 'pass --write to apply')
  return 0
}

function pseudo(args: string[]): number {
  let dir: string | undefined
  let defaultLocale: string | undefined
  let locale = 'qps-ploc'
  let wantDefault = false
  let wantLocale = false
  let write = false
  let force = false
  for (const arg of args) {
    if (wantDefault) {
      wantDefault = false
      if (arg.startsWith('-')) {
        console.error('yuc-i18n: --default needs a locale')
        return 1
      }
      defaultLocale = arg
    } else if (wantLocale) {
      wantLocale = false
      if (arg.startsWith('-')) {
        console.error('yuc-i18n: --locale needs a code')
        return 1
      }
      locale = arg
    } else if (arg === '--default') {
      wantDefault = true
    } else if (arg === '--locale') {
      wantLocale = true
    } else if (arg === '--write') {
      write = true
    } else if (arg === '--force') {
      force = true
    } else if (arg.startsWith('-')) {
      console.error('yuc-i18n: unknown option ' + arg)
      return 1
    } else if (dir !== undefined) {
      console.error('yuc-i18n: pseudo takes at most one directory')
      return 1
    } else {
      dir = arg
    }
  }
  if (wantDefault) {
    console.error('yuc-i18n: --default needs a locale')
    return 1
  }
  if (wantLocale) {
    console.error('yuc-i18n: --locale needs a code')
    return 1
  }
  // The code becomes a file name; anything but a plain code could escape the directory.
  if (/^[A-Za-z0-9_-]+$/.test(locale) === false) {
    console.error('yuc-i18n: --locale takes a plain code like qps-ploc')
    return 1
  }
  const loaded = loadDictionaries(dir, defaultLocale)
  if (loaded === null) return 1
  const { dictDir, fallback, dictionaries } = loaded
  const reference = dictionaries.get(fallback) as MessageTree
  const keys = flattenKeys(reference).length
  const file = join(dictDir, locale + '.json')
  const shown = relative(process.cwd(), file)
  if (write && existsSync(file) && force === false) {
    console.log('skip ' + shown + ' (exists; pass --force to overwrite)')
    return 0
  }
  if (write === false) {
    console.log('would write ' + shown + ' (' + keys + ' keys from ' + fallback + ')')
    console.log('pass --write to apply')
    return 0
  }
  writeFileSync(file, JSON.stringify(pseudoLocalize(reference), null, 2) + '\n')
  console.log('wrote ' + shown + ' (' + keys + ' keys from ' + fallback + ')')
  return 0
}
const KEY_EXTENSIONS = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.vue'])
const KEY_SKIP_DIRS = new Set(['node_modules', 'dist', '.git', '.next', '.nuxt', 'coverage', 'build', '.backup'])

/** Source files worth scanning: code, not tests, types, or build output. */
function sourceFiles(root: string): string[] {
  const out: string[] = []
  const visit = (dir: string): void => {
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        if (KEY_SKIP_DIRS.has(entry.name) === false) visit(full)
      } else if (entry.isFile()) {
        if (
          KEY_EXTENSIONS.has(extname(entry.name)) &&
          /\.test\.|\.spec\.|\.d\.ts$/.test(entry.name) === false
        ) {
          out.push(full)
        }
      }
    }
  }
  visit(root)
  return out.sort()
}

/** A `t('key')` sighting: `absolute` came from `something.t(`, already a full path. */
type KeyRef = { key: string; absolute: boolean }

/**
 * One file's namespaces and key references. A file is assumed to use one
 * namespace (the common layout: one `useTranslations(i18n, 'home')` at the
 * top); files with several still resolve, per reference, against each of them.
 * Dynamic keys (`` t(`a.${b}`) ``) are skipped, not guessed.
 */
function fileRefs(text: string): { namespaces: string[]; refs: KeyRef[] } {
  const namespaces: string[] = []
  // Matches React's and Vue's `useTranslations(i18n, 'home')` alike, plus `useTrans`.
  const declare = (name: string): void => {
    if (namespaces.includes(name) === false) namespaces.push(name)
  }
  for (const match of text.matchAll(/useTrans(?:lations)?\s*\(\s*[^,()]+,\s*['"]([^'"]+)['"]/g)) {
    declare(match[1])
  }
  for (const match of text.matchAll(/namespace\s*=\s*\{?\s*['"]([^'"}]+)['"]/g)) {
    declare(match[1])
  }
  const refs: KeyRef[] = []
  // `t('a.b')` and `$t('a.b')`, but not `store.t('a.b')`: that one is absolute.
  for (const match of text.matchAll(/(?:^|[^\w.])t\s*\(\s*['"`]([^'"`$]+)['"`]/g)) {
    refs.push({ key: match[1], absolute: false })
  }
  for (const match of text.matchAll(/\.t\s*\(\s*['"`]([^'"`$]+)['"`]/g)) {
    refs.push({ key: match[1], absolute: true })
  }
  // `<Trans id="a.b">`: only dotted ids — a bare `id="submit"` is HTML, not a key.
  if (/<\s*\w*Trans[\s>]/.test(text)) {
    for (const match of text.matchAll(/\bid\s*=\s*['"]([^'"]*\.[^'"]*)['"]/g)) {
      refs.push({ key: match[1], absolute: false })
    }
  }
  return { namespaces, refs }
}

function keys(args: string[]): number {
  let dir: string | undefined
  let defaultLocale: string | undefined
  let source = 'src'
  let wantDefault = false
  let wantSource = false
  for (const arg of args) {
    if (wantDefault) {
      wantDefault = false
      if (arg.startsWith('-')) {
        console.error('yuc-i18n: --default needs a locale')
        return 1
      }
      defaultLocale = arg
    } else if (wantSource) {
      wantSource = false
      if (arg.startsWith('-')) {
        console.error('yuc-i18n: --source needs a directory')
        return 1
      }
      source = arg
    } else if (arg === '--default') {
      wantDefault = true
    } else if (arg === '--source') {
      wantSource = true
    } else if (arg.startsWith('-')) {
      console.error('yuc-i18n: unknown option ' + arg)
      return 1
    } else if (dir !== undefined) {
      console.error('yuc-i18n: keys takes at most one directory')
      return 1
    } else {
      dir = arg
    }
  }
  if (wantDefault) {
    console.error('yuc-i18n: --default needs a locale')
    return 1
  }
  if (wantSource) {
    console.error('yuc-i18n: --source needs a directory')
    return 1
  }
  const loaded = loadDictionaries(dir, defaultLocale)
  if (loaded === null) return 1
  const { fallback, dictionaries } = loaded
  const reference = dictionaries.get(fallback) as MessageTree
  const known = new Set(flattenKeys(reference))
  const sourceRoot = resolve(source)
  if (existsSync(sourceRoot) === false) {
    console.error('yuc-i18n: no source directory at ' + source + '; pass --source <dir>')
    return 1
  }
  const missing = new Map<string, string>()
  const used = new Set<string>()
  let total = 0
  for (const file of sourceFiles(sourceRoot)) {
    let text: string
    try {
      text = readFileSync(file, 'utf8')
    } catch {
      continue
    }
    const { namespaces, refs } = fileRefs(text)
    const where = relative(process.cwd(), file)
    for (const ref of refs) {
      total++
      if (known.has(ref.key)) {
        used.add(ref.key)
        continue
      }
      const hit =
        ref.absolute === false
          ? namespaces.find((ns) => known.has(ns + '.' + ref.key))
          : undefined
      if (hit !== undefined) {
        used.add(hit + '.' + ref.key)
        continue
      }
      // A lone namespace means the author meant it: report the full path.
      const shown = namespaces.length === 1 && ref.absolute === false ? namespaces[0] + '.' + ref.key : ref.key
      if (missing.has(shown) === false) missing.set(shown, where)
    }
  }
  const unused = [...known].filter((key) => used.has(key) === false).sort()
  for (const [key, where] of missing) console.log('  missing: ' + key + ' (' + where + ')')
  for (const key of unused) console.log('  unused: ' + key)
  if (missing.size > 0) {
    console.log('keys failed: ' + missing.size + ' referenced key(s) missing from ' + fallback + ', ' + unused.length + ' unused')
    return 1
  }
  console.log('keys ok: ' + total + ' reference(s), ' + used.size + ' of ' + known.size + ' ' + fallback + ' key(s) used, ' + unused.length + ' unused')
  return 0
}
function version(): number {
  try {
    const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version?: unknown };
    console.log(typeof pkg.version === 'string' ? pkg.version : 'unknown');
  } catch {
    console.log('unknown');
  }
  return 0
}
function main(argv: string[]): number {
  const command = argv[2]
  if (command === 'init') return init(argv.slice(3))
  if (command === 'check') return check(argv.slice(3))
  if (command === 'sync') return sync(argv.slice(3))
  if (command === 'pseudo') return pseudo(argv.slice(3))
  if (command === 'keys') return keys(argv.slice(3))
  if (command === '--version') return version()
  if (command === '-V') return version()
  console.log(usage())
  if (command === undefined) return 0
  if (command === '--help') return 0
  if (command === '-h') return 0
  return 1
}

process.exitCode = main(process.argv)
