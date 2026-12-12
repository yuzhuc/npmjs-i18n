# @yuzhuc/i18n

[中文](./README.md)

One core, many entry points: **compile-time type safety, zero runtime dependencies**.

- `key` and `values` are both derived from the dictionaries: a misspelled name or a forgotten placeholder fails the build
- Messages support interpolation, inline plurals, and ICU (plural / select / selectordinal / number / date / time / style arguments)
- Negotiation, redirects, cookie preference, and SEO (hreflang / sitemap / robots / JSON-LD) are all in the box
- Every render mode: SSG / ISR / PPR / SSR / CSR, with bindings for React, Next, Vue 3, and Nuxt 3

JSON dictionaries check `key` only, not placeholders; switch to `.ts` dictionaries with `as const` for compile-time placeholder checks.

```sh
npm i @yuzhuc/i18n
```

## Entry points

| Entry | Responsibility |
| --- | --- |
| `@yuzhuc/i18n` | `defineI18n`, `t()`, locale utilities, message checks |
| `@yuzhuc/i18n/render` | Render modes: `createSsgPlan` / `createIsrPlan` / `createPprPlan` / `createRenderPlan` / `createLocaleStore` / `bounceHtml` / `rootRedirectScript` |
| `@yuzhuc/i18n/ssr` | Request-scoped `createI18nRuntime` (Node, needs `node:async_hooks`) |
| `@yuzhuc/i18n/next` | `getI18n` / `getI18nLocale` / `i18nStaticParams` / `localeMetadata` |
| `@yuzhuc/i18n/react` | `I18nProvider`, `useTranslations`, `useFormatter`, `useTrans` |
| `@yuzhuc/i18n/vue` | Vue 3 plugin, `useI18n` / `useTranslations` / `useFormatter` / `<Trans>` |
| `@yuzhuc/i18n/nuxt` | Nuxt plugin factory, header / cookie negotiation |
| `@yuzhuc/i18n/routing` | Negotiation, redirect plans, locale-switch paths, cookies, `resolveClientLocale` |
| `@yuzhuc/i18n/format` | Dates / times / numbers / lists / durations / language names |
| `@yuzhuc/i18n/seo` | hreflang, sitemap, robots, Open Graph, JSON-LD |
| `@yuzhuc/i18n/head` | Title / meta / link / script objects for `useHead()` (Vue, Nuxt) |
| `@yuzhuc/i18n/react-trans` | React `<Trans>` rich-text component |

`react` and `vue` are both **optional peers**: server-only or routing-only apps skip them.

## CLI

```sh
npx yuc-i18n init [dir] --framework <next|nuxt|react|vue> [--render <server|static>] [--force]
```

Scaffolds nine framework-agnostic files in the target directory (default `./i18n`):

```
i18n/
  .gitignore         # ignores the .backup/ directory
  config.ts          # locales / defaultLocale / displayNames
  index.ts           # defineI18n wiring, exports i18n
  README.md          # layout, import groups, add-a-language
  README_zh.md       # the same in Chinese
  CONFIG.md          # wiring guide: files to create, do/don't, snippets
  CONFIG_zh.md       # the same in Chinese
  dictionaries/
    en.json          # empty dictionary, fill it in
    zh.json          # empty dictionary, fill it in
```

Existing files are skipped; `--force` overwrites the scaffolded files (dictionaries and .gitignore are never overwritten - your content is kept). Anything about to be overwritten is first copied to `.backup/<timestamp>/`, unless `--no-backup` is passed. Then wire up your framework below. `init` takes `--framework <next|nuxt|react|vue` (asks when omitted; scripts must pass it) and, for Next/Nuxt, `--render <server|static>` (asks when omitted). The framework wires helpers into `index.ts`, so pages import from one module. Omit `dir` and `init` follows the project layout: `app/i18n` for a Nuxt 4 `app/` layout, `src/i18n` when the source lives under `src/` (Next `src/app`, Vite, Vue), root `i18n/` otherwise; the other commands default to whichever exists. For Nuxt, `init` also writes `plugins/i18n.ts` (`app/plugins/i18n.ts` in the `app/` layout), which installs `i18n` and checks dictionaries in dev; that file is never overwritten, even with `--force`. Nuxt also gets `head.ts` (a self-contained `useLocalePageMeta`, re-exported from `index.ts`). The generated `README.md`/`README_zh.md` are framework-aware: each lists only its own entries. `CONFIG.md`/`CONFIG_zh.md` are the per-framework wiring guide: which files to create, what to do and avoid, with code snippets.

```sh
npx yuc-i18n check [dir] [--default <locale>]
```

Audits the dictionaries: reports missing keys, surplus keys, and placeholder drift per locale, and exits 1 on any problem - drop it into CI. Compares against `en.json` by default (`--default` overrides; falls back to the first file when there is no `en`). Accepts both the `init` layout (with `dictionaries/`) and a flat directory of `.json` files. Each locale line ends with its translated percentage.

```sh
npx yuc-i18n sync [dir] [--default <locale>] [--write]
```

Fills missing keys from the default locale. Previews only; `--write` applies. Add-only: shape mismatches are left for `check` and a human.

```sh
npx yuc-i18n pseudo [dir] [--default <locale>] [--locale <code>] [--write]
```

Scaffolds an accented pseudo locale (`qps-ploc.json` by default) for screenshot passes. Previews only; `--write` writes it (`--force` overwrites).

```sh
npx yuc-i18n keys [dir] [--source <dir>] [--default <locale>]
```

Scans `--source` (default `src/`) for `t('key')` calls and reports keys the default dictionary lacks (exit 1) plus dictionary keys nothing references (warning only, exit 0). One namespace per file is assumed: `t('title')` under `useTranslations(i18n, 'home')` resolves to `home.title`. Dynamic keys, custom render-function names from `useTrans`, and dotless `<Trans id>` are skipped, not guessed.

## Quick start

### 1. Define the dictionaries

```ts
// src/i18n/config.ts
import { defineI18n } from '@yuzhuc/i18n'
import en from './dictionaries/en.json'
import zh from './dictionaries/zh.json'

export const locales = ['en', 'zh'] as const
export type Locale = (typeof locales)[number]
export const localeParam = 'locale' as const
export const landingPath = '/dashboard'

export const i18n = defineI18n({
  locales,
  defaultLocale: 'en',
  messages: { en, zh },
  displayNames: {
    en: { native: 'English', english: 'English' },
    zh: { native: '中文', english: 'Chinese' },
  },
})
```

`defineI18n` does three things: it checks that `defaultLocale` is in `locales`, that every locale has a dictionary, and that *every locale key set exactly matches the default locale* (a compile error otherwise). At runtime it also **deep-freezes** the dictionaries - every cache in the package assumes they never change.

### 2. Layout and Provider

```tsx
// app/[locale]/layout.tsx
import { notFound } from 'next/navigation'
import { getI18n, getI18nLocaleOrNull, i18nStaticParams } from '@yuzhuc/i18n/next'
import { I18nProvider } from '@yuzhuc/i18n/react'
import { getLocaleDirection } from '@yuzhuc/i18n'
import { i18n } from '@/i18n'

export const generateStaticParams = i18nStaticParams(i18n)

export default async function LocaleLayout({ children, params }) {
  // Unknown locale -> 404: never render the default language under a foreign URL.
  if ((await getI18nLocaleOrNull(params, i18n)) === null) notFound()
  const { locale, dictionary } = await getI18n(params, i18n)
  return (
    <html lang={locale} dir={getLocaleDirection(locale)}>
      <body>
        <I18nProvider locale={locale} messages={dictionary} defaultMessages={i18n.defaultMessages}>
          {children}
        </I18nProvider>
      </body>
    </html>
  )
}
```

The `getI18nLocaleOrNull` check in the layout is the ISR gate: unknown locales 404 instead of caching default-locale content under a foreign URL (see Render modes).

The server and the client must build the Provider from the **same source**, or the prerendered HTML and the client disagree.

### 3. Use it

```tsx
// Server Component
const { t } = await getI18n(params, i18n)
t('home.title')

// Client Component
const t = useTranslations(i18n)          // full-path keys
const t = useTranslations(i18n, 'home')  // namespace-relative keys
```

## Type safety

> JSON dictionaries only type `key`: the `values` errors below need `.ts` dictionaries with `as const`.

```ts
// keys come from the default locale dictionary
t('home.titel')                 // error - no such key
t('home')                       // error - a namespace is not a message

// values come from the message placeholders
en: { greeting: 'Hi {name}' }
t('greeting', { name: 'Ada' })  // ok
t('greeting')                   // error - placeholders make values required
t('greeting', {})               // error - name is required
t('greeting', { nome: 'Ada' })  // error - no such placeholder
t('greeting', { name: true })   // error - only string | number | Date
```

`{count}` is always optional: the plural count can ride `values.count` or `options.count`. Messages without placeholders fall back to the loose `Record<string, string | number | Date>`.

Placeholders inside branches count too: `'{count, plural, one {{name} replied} other {#}}'` still requires `values.name`.

`getMessages()` / `useDictionary(i18n)` return `Widen<dictionary>`: the key structure is kept, but leaves are `string` instead of the default locale literals.

The public types use `NoInfer`, so consumers need TypeScript >= 5.4.

## Message syntax

```ts
// interpolation
'Hi {name}'

// inline plurals
'one:{count} item|other:{count} items'

// ICU
'{count, plural, one {# item} other {# items}}'
'{g, select, male {He} other {They}}'
'{pos, selectordinal, one {#st} two {#nd} few {#rd} other {#th}}'
'{n, number, percent}'                 // 25%
'{n, number, ::currency/USD}'          // $12.50
'{d, date, short}'                     // 1/15/24
'{d, time, short}'
```

> `<Trans>` text only interpolates `{name}`; ICU plurals and selects need `t` + `id`.

- Plural rules come from `Intl.PluralRules`, so every CLDR language is right
- Apostrophes follow ICU DOUBLE_OPTIONAL: `it's` and `l'article` are plain text; only `'{'` / `'#'` escape
- A malformed message degrades to literal text; it never throws during render

Formatting options:

```ts
t('posted', { d: date }, { timeZone: 'UTC', locale: 'en-US' })
```

**Always pass the time zone**: the server formats in the host zone and the browser in the visitor zone, so one timestamp near midnight renders as two different dates.

## Development checks

```ts
if (process.env.NODE_ENV === 'development') i18n.checkMessages()
// [i18n] Missing keys in "zh": site.title
// [i18n] "home.greeting" in "zh" does not match "en": missing {name}
```

Or read the pieces directly:

```ts
i18n.missingKeys('zh')        // keys zh is missing
i18n.surplusKeys('zh')        // keys zh has extra
i18n.placeholderReport('zh')  // entries with drifted placeholders
i18n.hasKey('zh', 'home.title')
```

Missing-key reporting: `defineI18n({ ..., onMissing: ({ locale, key }) => ... })` fires once per key per `t()`, with the full dotted `key`; React passes it as `<I18nProvider onMissing={...}>`.

Missing-key fallback: `t('key', values, { defaultValue: '...' })` renders the default (with `values`) when the key is missing everywhere; `onMissing` still fires.

Pseudo-localization: `pseudoLocalize(en)` returns an accented copy of a dictionary padded ~33% longer; placeholders, ICU branches, and quoted literals keep their structure, so it renders exactly like the source and screenshots reveal untranslated strings and clipped layouts.

```ts
import { pseudoLocalize } from '@yuzhuc/i18n'
// every message reads '[!! accented prose + ~~~ padding !!]',
// placeholders and ICU branches untouched
const pseudo = pseudoLocalize(en)
```

## Routing and negotiation

```ts
// proxy.ts (Next.js)
import { createLocaleMiddleware } from '@yuzhuc/i18n/next'

export const proxy = createLocaleMiddleware(i18n, { landingPath: '/dashboard' })
```

Handles four cases at once: collapsing repeated prefixes (`/en/zh/home` → `/zh/home`), fixing prefix casing (`/EN` → `/en`), passing through prefixed paths, and prefixing bare ones from `Accept-Language`. `/_next`, `/api`, and dotted paths are skipped inside the package (`ignore` overrides). **No `config.matcher` needed** - in Next 16 a nested matcher with `.*\..*` silently matches nothing but `/`.

To decide redirects yourself, call `planLocaleRedirect` (`@yuzhuc/i18n/routing`) directly - the function above just wraps its result in a `Response`.

**The built-in matcher has no CLDR table**: with `['zh-Hans', 'zh-Hant']` declared, `Accept-Language: zh-TW` lands on the first `zh-*`. When declarations carry a region or script, always pass `match`.

Persist the visitor choice:

```ts
import { LOCALE_COOKIE, readLocaleCookie, writeLocaleCookie } from '@yuzhuc/i18n/routing'

readLocaleCookie(request.headers.get('cookie'))  // 'zh' | null
writeLocaleCookie('zh')                          // call on the client; writes the cookie back
```

Language-switch links:

```ts
switchLocalePath(i18n, '/en/settings', 'zh')   // '/zh/settings'
switchLocalePath(i18n, '/', 'zh')              // '/zh'
```

A `not-found` page gets no params, so it recovers the locale from the URL (`resolveClientLocale(i18n, location.pathname)` reads the prefix, else negotiates from `navigator.languages`).

Pass `strategy: 'as-needed'` to serve the default locale without a prefix: unprefixed paths pass through for the default locale, and `/en/…` redirects to the bare path (`/en` → `/`, or the landing page when `landingPath` is set). The app itself must serve those bare paths (optional locale segment); `switchLocalePath` only emits bare paths for the default locale when it gets `strategy` too; prerender plans take it as well (`createSsgPlan(i18n, { strategy: 'as-needed' })`), or the route list keeps the prefixed URLs.

One host per language: pass `domains` for domain routing. `en.example.com` serves English at bare paths; when the negotiated locale lives on another host, the middleware jumps across first and the target host's own middleware finishes prefixing. Unknown hosts (localhost, preview deploys) fall through to path routing, so development never redirects. The SEO helpers (`generateAlternates` / `generateSitemap` / `buildPageMetadata`) take the same `domains`: locales with a host get absolute URLs, the rest fall back to `baseUrl` prefixes:

```ts
const domains = [
  { domain: 'en.example.com', defaultLocale: 'en' },
  { domain: 'zh.example.com', defaultLocale: 'zh' },
]
createLocaleMiddleware(i18n, { domains })
switchDomainUrl(i18n, 'en.example.com', '/home', 'zh', { domains })
// 'https://zh.example.com/zh/home' (language-picker links go absolute across hosts)
```

### Simplified and Traditional Chinese

**A declared locale code must exactly match its URL segment**, or the prefix is not recognized and you get `/en/zh-TW/...`.

Recommended: `zh` (Simplified) + `zh-Hant` (Traditional): short URLs (`/zh`, `/zh-Hant`), `hreflang` emits `zh` + `zh-Hant`, and the browser tags go to the CLDR matcher:

| Browser | Built-in matcher | With `match` |
| --- | --- | --- |
| zh-CN | zh | zh |
| zh-TW | zh | zh-Hant |
| zh-HK | zh | zh-Hant |

Open Graph wants `zh_CN`/`zh_TW`, which a script tag cannot derive - map them yourself:

```ts
export const ogLocaleMap = { zh: 'zh_CN', 'zh-Hant': 'zh_TW' }
```

## Render modes

Every mode lives in `/render`, sharing one implementation:

```ts
import {
  createSsgPlan, createIsrPlan, createPprPlan,
  createRenderPlan, createLocaleStore,
  localeParams, localeRoutes, staticLocale, rootRedirectScript,
} from '@yuzhuc/i18n/render'

const plan = createSsgPlan(i18n, { paths: ['/', '/about'], landingPath: '/dashboard' })
plan.params          // [{ locale: 'en' }, { locale: 'zh' }]  feed to generateStaticParams
plan.routes          // ['/en/dashboard', '/en/about', …]      prerender list
plan.dynamicParams   // false                                  Next dynamicParams
plan.resolveLocale('fr')  // null - a prefix that was never built
```

| Mode | Prerender | `dynamicParams` | Unknown locale |
| --- | --- | --- | --- |
| `ssg` | yes | `false` | `null` (should 404) |
| `isr` | yes | `true` | guard with `staticLocale`, then `notFound()` |
| `ppr` | yes (shell) | `false` | `null` |
| `ssr` | no | `false` | falls back to the default locale |
| `csr` | no | `false` | falls back to the default locale |

**The ISR trap**: `resolveLocale` falls back to the default locale, and once cached that is English content under a French URL. So:

```ts
const locale = staticLocale(i18n, params.locale)
if (locale === null) notFound()
```

Under Cache Components (`use cache`), tag dictionary reads per locale,
or one language's cache entry gets reused for another:

```ts
import { cacheTag } from 'next/cache'

async function getDictionary(locale: Locale) {
  'use cache'
  cacheTag(`i18n-${locale}`)
  return i18n.getMessages(locale)
}
```

CSR:

```ts
const store = createLocaleStore(i18n)   // reads the cookie, default locale when absent
store.setLocale('zh')                    // writes the cookie back and notifies subscribers
store.subscribe(fn)                      // pairs with useSyncExternalStore / shallowRef
```

Pass `detect: true` to start from the browser languages when no cookie exists (client-only): `createLocaleStore(i18n, { detect: true })`.

SSR request isolation has its own entry (`/ssr`, `createI18nRuntime`), because it depends on `node:async_hooks`, which must not reach a browser bundle.

A static export (`output: 'export'`) has no middleware, so the bare root `/`
never redirects. Add a static root page pointing it at the default locale
(a meta refresh, so it works without JS):

Locale roots (`/zh` → `/zh/dashboard`) need the same shape from a build script: `bounceHtml('/zh/dashboard')` emits it as a string (noindex + refresh + canonical).

```tsx
// app/page.tsx
import { i18n } from './i18n'

export default function Root() {
  const target = `/${i18n.defaultLocale}`
  return (
    <html>
      <head>
        <meta httpEquiv="refresh" content={`0;url=${target}`} />
        <link rel="canonical" href={target} />
      </head>
      <body><a href={target}>Continue</a></body>
    </html>
  )
}
```

## Lazy loading per locale

Ship only the default locale in the first bundle; dynamic-import the rest:

```ts
import { createLocaleLoader, createLocaleSwitch, defineLazyI18n } from '@yuzhuc/i18n'

export const i18n = defineLazyI18n({
  locales: ['en', 'zh'] as const,
  defaultLocale: 'en',
  messages: { en }, // only English ships; an omitted locale is lazy
})

export const loadLocale = createLocaleLoader(i18n, (locale) =>
  import(`./dictionaries/${locale}.json`)
)
export const localeSwitch = createLocaleSwitch({ initialLocale: 'en', loadLocale })

await localeSwitch.switchLocale('zh') // flips only after the load; rapid clicks apply latest-wins
```

- Load, then switch: reading an unloaded locale throws (`getMessages` / `createTranslator` / `hasKey` / `missingKeys` alike), and the message tells you to call `registerMessages` first; never dynamic-import on the render path
- Bundlers split `import('./dictionaries/zh.json')` into its own chunk; config like `resolveJsonModule` is the same as the static setup
- Strictness in three layers: compile time only checks the shipped dictionaries against the default locale (`DictionaryParity`); `registerMessages` warns about missing/surplus keys and placeholder drift in development; `yuc-i18n check` gates full parity in CI
- Re-registering overwrites and invalidates that locale's cached translators, so HMR just calls it again
- In components, use `useLazyLocale(localeSwitch)` (same name in React and Vue): `locale` holds the old value until the load lands, `isLoading` drives the spinner; concurrent loads of one locale share a single import, and a failure can be retried

## Framework bindings

### React / Next.js

```tsx
const t = useTranslations(i18n, 'home')
const fmt = useFormatter({ timeZone: 'UTC' })
<Trans t={t} id="intro" components={{ b: <strong />, link: <a href="/x" /> }} />
```

One shot for `generateMetadata`:

```ts
export async function generateMetadata({ params }) {
  return localeMetadata(i18n, params, {
    path: '/dashboard',
    baseUrl,
    siteName: 'My Site',
    strict: true,            // ISR: undeclared locales get empty metadata
    build: ({ t }) => ({ title: t('site.title'), description: t('site.description') }),
  })
}
```

Sub-path deployment (`basePath: '/docs'` in `next.config`): pass the same base in,
and redirects, language links and SEO all stay under it, while paths outside the base pass through:

```ts
export const proxy = createLocaleMiddleware(i18n, { basePath: '/docs' })
// generateAlternates / generateSitemap / localeMetadata / localeRoutes take basePath too
```

Read the current request's locale in middleware / Route Handlers:

```ts
import { localeFromRequest } from '@yuzhuc/i18n/next'
const locale = localeFromRequest(i18n, request)  // cookie -> Accept-Language -> default
```

### Vue 3

```ts
// main.ts
createApp(App).use(createI18nPlugin(i18n, { locale: 'zh' })).mount('#app')
```

```vue
<script setup lang="ts">
import { Trans, useI18n, useTranslations } from '@yuzhuc/i18n/vue'
const { locale, dir, setLocale } = useI18n()
const t = useTranslations(i18n, 'home')
</script>

<template>
  <div :dir="dir">{{ t('heading') }}</div>
  <Trans :t="t" id="intro" :components="{ b: 'strong', link: 'a' }" />
</template>
```

Pass `router` to wire vue-router: unprefixed paths gain a prefix from the cookie, then the browser languages, and `/[locale]/…` navigations sync the current locale.

```ts
createApp(App)
  .use(createI18nPlugin(i18n, { router, param: 'locale', landingPath: '/dashboard' }))
  .mount('#app')
```

Guard redirects keep the query string and hash; `setLocale` writes the cookie back by default (`persist: false` disables it), and `detect: true` resolves the initial locale from the cookie, then the browser languages.

Pure-CSR React apps pair `createLocaleStore` with `useLocaleStore`, no routing involved:

```tsx
const store = createLocaleStore(i18n)                    // @yuzhuc/i18n/render
const { locale, t, setLocale } = useLocaleStore(store)   // @yuzhuc/i18n/react
```

### Nuxt 3

```ts
// plugins/i18n.ts
import { defineNuxtPlugin } from '#imports'
import { createNuxtI18nPlugin } from '@yuzhuc/i18n/nuxt'
import { i18n } from '~/i18n'

export default defineNuxtPlugin(createNuxtI18nPlugin(i18n))
```

The server resolves **cookie → `Accept-Language` → default locale**, reading headers from all four positions (`event.headers`, `event.node.req.headers`, `event.web.request.headers`, `event.req.headers`). The package never imports `nuxt`, so the plugin factory takes `nuxtApp` itself.

No hand-written server redirect needed:

```ts
// server/middleware/i18n.ts
import { createLocaleServerMiddleware } from '@yuzhuc/i18n/nuxt'
import { i18n, landingPath } from '~/i18n'

export default createLocaleServerMiddleware(i18n, { landingPath })
```

Sub-path deployment (`app.baseURL: '/docs/'` in `nuxt.config`): pass `basePath: '/docs'`,
same behaviour as Next; `localeRoutes` (the prerender list) and SEO take it too.

Included: prefixed paths pass through, `/en/zh/home` collapses, prefix casing is fixed, bare paths gain a prefix, `Vary: Accept-Language`, and `/_nuxt`, `/__nuxt`, `/api`, and dotted paths are skipped (`ignore` overrides). Default `307`; pass `status: 308` for CDN caching. On h3 v1 the redirect goes through `event.node.res`; on h3 v2 (and web-only runtimes without a Node response) it returns a standard `Response` instead - both event shapes are accepted.

Prerender every locale (SSG), or pre-warm ISR, from the same plan:

```ts
// nuxt.config.ts
import { createSsgPlan } from '@yuzhuc/i18n/render'
import { i18n } from '~/i18n'

export default defineNuxtConfig({
  nitro: { prerender: { routes: createSsgPlan(i18n, { paths: ['/', '/about'] }).routes } },
})
```

Unlike Next, Nuxt does not inline env vars: read the origin from `runtimeConfig.public` at render time, so one source serves both SSR (runtime env) and static export (build-time env):

```ts
// app/i18n/config.ts
import { getBaseUrl } from '@yuzhuc/i18n/seo'

export const useBaseUrl = (): string => getBaseUrl(useRuntimeConfig().public.siteUrl)
```

Page head in one call:

```ts
import { localeHead } from '@yuzhuc/i18n/head'
useHead(localeHead(i18n, {
  locale: locale.value, path: '/home', baseUrl, siteName: 'My Site',
  title: t('site.title.home'), description: t('site.description.home'),
  image: { url: '/og.png', width: 1200, height: 630, alt: 'My Site' },
  website: {},      // plus WebSite JSON-LD
}))
```

Returns `{ htmlAttrs, title, meta, link, script }` - the object form `useHead()` takes. It imports no head library; pure data. `noIndex: true` adds the `robots` meta, `jsonLd: [...]` appends structured data.

## Formatting

```ts
import { createFormatter } from '@yuzhuc/i18n/format'

const fmt = createFormatter(locale, { timeZone: 'UTC' })
fmt.date(value, 'long')
fmt.time(value, 'short')
fmt.dateTime(value, 'medium')
fmt.relativeDate(value, now)
fmt.number(1234.5)
fmt.currency(12.5, 'CNY')
fmt.compact(1234567)
fmt.list(['a', 'b'])                    // 'a and b'
fmt.duration({ hours: 2, minutes: 30 }) // '2 hours, 30 minutes'
fmt.localeName('zh')                    // 'Chinese'
```

An invalid date (`new Date('nope')`) renders as an empty string instead of throwing `RangeError`.

## SEO

```ts
import {
  generateAlternates, generateSitemap, generateRobots, serializeRobots,
  buildPageMetadata, generateWebsiteJsonLd, serializeJsonLd,
  getBaseUrl, getMetadataBase, getOgLocale,
} from '@yuzhuc/i18n/seo'

generateAlternates(i18n, '/home', { baseUrl, locale: 'zh' })
// { canonical: '…/zh/home', languages: { en: …, zh: …, 'x-default': …} }

generateSitemap(i18n, [{ path: '/', changeFrequency: 'monthly' }], { baseUrl })
generateRobots({ baseUrl })
serializeRobots(generateRobots({ baseUrl })) // robots.txt text (Nuxt serves it)
```

To emit `zh-Hans` instead of the declared `zh` as hreflang, pass `hreflangMap`:

```ts
generateAlternates(i18n, '/home', { baseUrl, hreflangMap: { zh: 'zh-Hans' } })
```
Breadcrumb trails show in search results; large sites split the sitemap by entry count (routes times locales grows fast with many languages):

```ts
import { generateBreadcrumbJsonLd, serializeSitemap, serializeSitemapIndex, splitSitemapRoutes } from '@yuzhuc/i18n/seo'

jsonLd: [generateBreadcrumbJsonLd([{ name: 'Docs', item: '/en/docs' }, { name: 'Routing' }], { baseUrl })]

const chunks = splitSitemapRoutes(i18n, routes) // 45,000 urls per file by default
chunks.map((chunk) => serializeSitemap(generateSitemap(i18n, chunk, { baseUrl })))
serializeSitemapIndex(chunks.map((_, id) => ({ url: `${baseUrl}/sitemap/${id}.xml` })))
```

Entry images go in `images` (`SitemapRoute.images`); relative paths resolve against `baseUrl`.

Serve the index from a route, and each chunk from a parameterized one (Nuxt: `server/routes/sitemap.xml.ts` and `server/routes/sitemap/[id].ts`):

```ts
// app/sitemap.xml/route.ts
export async function GET(): Promise<Response> {
  const chunks = splitSitemapRoutes(i18n, routes)
  const xml = serializeSitemapIndex(chunks.map((_, id) => ({ url: `${baseUrl}/sitemap/${id}.xml` })))
  return new Response(xml, { headers: { 'Content-Type': 'application/xml' } })
}

// app/sitemap/[id]/route.ts
export async function GET(_request: Request, { params }: { params: { id: string } }): Promise<Response> {
  const chunks = splitSitemapRoutes(i18n, routes)
  const xml = serializeSitemap(generateSitemap(i18n, chunks[Number(params.id)] ?? [], { baseUrl }))
  return new Response(xml, { headers: { 'Content-Type': 'application/xml' } })
}
```

Bare `getBaseUrl()` reads `NEXT_PUBLIC_SITE_DOMAIN`, but **Next.js only inlines `NEXT_PUBLIC_*` in app source** - read it once on the app side and pass it in for static rendering.

As-needed sites pass `strategy` to SEO as well (`generateAlternates` / `generateSitemap` / `buildPageMetadata` all take it), or the default locale keeps prefixed canonicals.

## Build and release

```
npm run build            # tsc dual output + postbuild (markers/directives/exec bit)
npm test                 # 409 tests: behavior + types + ESM/CJS parity
npm run typecheck        # type tests (types/)
npm run bench            # render hot-path benchmark (baseline: scripts/bench.baseline.txt)
```

- ESM + CJS dual output, with `exports` pointing `import` / `require` at one build each; the `'use client'` in `dist/cjs/react.js` is pinned back to line 1 by `scripts/postbuild.mjs`
- Minification is comments-only, controlled by `removeComments` in the three tsconfigs; formatting stays readable, no minify step
- `.github/workflows/build.yml`: manual or PR trigger; after tests, `npm pack` attaches the `.tgz` to a Release (PR runs skip the release)
- `.github/workflows/deploy-branch.yml`: on push to `main`, publishes the build output to the `build` branch, installable via `npm i github:yuzhuc/npmjs-i18n#build`

## Known limits

- **No per-namespace splitting**: `defineLazyI18n` splits per locale; an oversized single-locale dictionary still needs its own project
- **The CLI scaffolds, audits and backfills, nothing more**: `yuc-i18n init` generates config and empty dictionaries, `check` finds missing keys and placeholder drift in CI, `sync` fills them, `pseudo` scaffolds a screenshot locale; key extraction and unused-key detection need the app running with `checkMessages()`
- `/render` only computes params and URLs; it renders nothing
- Vue `<Trans>` takes a `components` prop instead of slots (to match the React version)
- Caches assume immutable dictionaries - `defineI18n` enforces it with a deep freeze

## Migration map

| Hand-rolled | This package |
| --- | --- |
| `locales` / `defaultLocale` / `localeNames` | `defineI18n({ locales, defaultLocale, displayNames })` |
| `createTranslator` / `getDictionary` | `i18n.createTranslator(locale)` / `i18n.getMessages(locale)` |
| `Record<Locale, Dictionary>` type checking | built-in key-set checking in `defineI18n` |
| dev-time missing-key `console.warn` | `i18n.checkMessages()` |
| `handlePlural` | `selectPluralForm(text, count, locale)` or `t(key, { count })` |
| `deepCompareKeys` / `getNestedValue` / `interpolate` | `missingKeysIn` / `resolveNode` / `formatMessage` |
| `getTextDirection` / `isRTL` / `rtlLocales` | `getLocaleDirection` / `isRTL` / `rtlLocales` |
| `getTranslation(params)` | `getI18n(params, i18n, { param })` |
| `generateLocaleStaticParams` | `i18nStaticParams(i18n, { param })` |
| `generateAlternates` / `getOgLocale` | same names, in `/seo` |
