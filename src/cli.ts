#!/usr/bin/env node
/**
 * The `yuc-i18n` command: `init` scaffolds an i18n directory, `check` audits
 * the dictionaries for missing keys and placeholder drift (for CI).
 *
 *   yuc-i18n init [dir] [--framework <fw>] [--render <mode>] [--force]
 *   yuc-i18n check [dir] [--default <locale>]
 *   yuc-i18n sync [dir] [--default <locale>] [--write]
 *   yuc-i18n pseudo [dir] [--default <locale>] [--locale <code>] [--write]
 *
 * Writes config.ts, index.ts, READMEs, templates/ and dictionaries/en.json
 * + zh.json, plus plugins/i18n.ts and head.ts for Nuxt. The files are
 * framework-agnostic: Next.js, Nuxt, React and Vue apps import the same i18n.
 * Existing files are left alone unless --force is passed.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, extname, join, relative, resolve } from 'node:path'
import { stdin as input, stdout as output } from 'node:process'
import { createInterface } from 'node:readline'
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
    'usage: yuc-i18n init [dir] [--framework <next|nuxt|react|vue>] [--render <server|static>] [--force] [--no-backup]',
    '       yuc-i18n check [dir] [--default <locale>]',
    '       yuc-i18n sync [dir] [--default <locale>] [--write]',
    '       yuc-i18n pseudo [dir] [--default <locale>] [--locale <code>] [--write]',
    '       yuc-i18n keys [dir] [--source <dir>] [--default <locale>]',
    '',
    '  init     scaffold config.ts, index.ts, READMEs, templates and empty dictionaries',
    '  check    report missing keys and placeholder drift (exit 1 on problems)',
    '  sync     fill missing keys from the default locale (preview unless --write)',
    '  pseudo   scaffold an accented pseudo locale for screenshot passes',
    '  keys     report referenced-but-missing and unreferenced keys (exit 1 on missing)',
    '',
    '  dir       target directory (default: i18n)',
    '  --force   overwrite files that already exist (init)',
    '  --no-backup  skip the .backup/<timestamp> copy (init)',
    '  --framework choose next|nuxt|react|vue (init; asks when omitted)',
    '  --render    server|static export (init; next/nuxt only, asks when omitted)',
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

function indexTs(framework: Framework): string {
  return [...INDEX_BASE, '', ...INDEX_EXTRA[framework], ''].join('\n')
}


const EMPTY_DICT = '{}\n'

type ReadmeLang = 'en' | 'zh'
type EntryKey =
  | 'config' | 'core' | 'next' | 'nuxt' | 'react' | 'react-trans' | 'vue'
  | 'head' | 'seo' | 'routing' | 'format' | 'ssr' | 'render'

/** Every import group the READMEs can list: source, names, one-line purpose. */
const README_GROUPS: Record<EntryKey, { source: string; names: string; en: string; zh: string }> = {
  config: {
    source: './config.js',
    names: '`locales`, `Locale`, `defaultLocale`, `displayNames`',
    en: 'your project owns this file',
    zh: '这个文件归你的项目所有',
  },
  core: {
    source: '@yuzhuc/i18n',
    names: '`buildTranslator`, `createLocaleLoader`, `createLocaleSwitch`, `defineI18n`, `defineLazyI18n`, `flattenKeys`, `formatMessage`, `getLocaleDirection`, `isMessageTree`, `isRTL`, `looksLikeIcu`, `makeLocaleResolver`, `missingKeysIn`, `normalizeLocaleTag`, `placeholderMismatches`, `placeholdersIn`, `pseudoLocalize`, `renderIcu`, `renderMessage`, `resolveMessage`, `resolveNode`, `rtlLocales`, `selectPluralForm`',
    en: 'instance, lazy loading, lookup and ICU helpers',
    zh: '实例、懒加载、查找与 ICU 工具',
  },
  next: {
    source: '@yuzhuc/i18n/next',
    names: '`createLocaleMiddleware`, `getI18n`, `getI18nLocale`, `getI18nLocaleOrNull`, `i18nStaticParams`, `localeMetadata`',
    en: 'static params, request locale, metadata, middleware',
    zh: '静态参数、请求语言、metadata、中间件',
  },
  nuxt: {
    source: '@yuzhuc/i18n/nuxt',
    names: '`createLocaleServerMiddleware`, `createNuxtI18nPlugin`',
    en: 'server middleware and the plugin factory',
    zh: '服务端中间件与插件工厂',
  },
  react: {
    source: '@yuzhuc/i18n/react',
    names: '`I18nProvider`, `TransFromContext`, `useDictionary`, `useFormatter`, `useI18n`, `useLazyLocale`, `useLocale`, `useLocaleStore`, `useTrans`, `useTranslations`, `useTranslator`',
    en: 'provider, hooks and context helpers',
    zh: 'provider、hooks 与 context 工具',
  },
  'react-trans': {
    source: '@yuzhuc/i18n/react-trans',
    names: '`Trans`, `createTrans`',
    en: 'rich-text <Trans>',
    zh: '富文本 <Trans>',
  },
  vue: {
    source: '@yuzhuc/i18n/vue',
    names: '`Trans`, `createI18nPlugin`, `useFormatter`, `useI18n`, `useLazyLocale`, `useLocale`, `useSetLocale`, `useTranslations`',
    en: 'plugin, hooks and <Trans>',
    zh: '插件、hooks 与 <Trans>',
  },
  head: {
    source: '@yuzhuc/i18n/head',
    names: '`localeHead`',
    en: 'head objects for useHead()',
    zh: '直接喂给 useHead() 的 head 对象',
  },
  seo: {
    source: '@yuzhuc/i18n/seo',
    names: '`buildPageMetadata`, `generateAlternates`, `generateRobots`, `generateSitemap`, `getBaseUrl`, `generateWebsiteJsonLd`, `getMetadataBase`, `getOgLocale`, `getOgLocaleAlternates`, `serializeJsonLd`, `serializeRobots`, `serializeSitemap`',
    en: 'hreflang, sitemap, robots, Open Graph, JSON-LD',
    zh: 'hreflang、sitemap、robots、Open Graph、JSON-LD',
  },
  routing: {
    source: '@yuzhuc/i18n/routing',
    names: '`LOCALE_COOKIE`, `negotiateLocale`, `normalizeLocalePath`, `planLocaleRedirect`, `readLocaleCookie`, `resolveClientLocale`, `stripLocale`, `switchLocalePath`, `writeLocaleCookie`',
    en: 'negotiation, redirects, switching, cookies',
    zh: '协商、重定向、切换、cookies',
  },
  format: {
    source: '@yuzhuc/i18n/format',
    names: '`createFormatter`, `formatCompactNumber`, `formatCurrency`, `formatDate`, `formatDateTime`, `formatDuration`, `formatList`, `formatLocaleName`, `formatNumber`, `formatRelativeDate`, `formatTime`',
    en: 'dates, times, numbers, lists, durations, language names',
    zh: '日期、时间、数字、列表、时长、语言名',
  },
  ssr: {
    source: '@yuzhuc/i18n/ssr',
    names: '`assertLocaleParam`, `createI18nRuntime`, `resolveLocaleParam`',
    en: 'Node-only request scope and route-param guards',
    zh: 'Node 专用的请求级 scope 与路由参数守卫',
  },
  render: {
    source: '@yuzhuc/i18n/render',
    names: '`bounceHtml`, `createIsrPlan`, `createLocaleStore`, `createPprPlan`, `createRenderPlan`, `createSsgPlan`, `localeParams`, `localeRoutes`, `staticLocale`',
    en: 'SSG/ISR/PPR plans and a framework-free locale store',
    zh: 'SSG/ISR/PPR 方案与无框架 locale store',
  },
}

/** Which groups each framework README lists; unknown frameworks get the full menu. */
const README_ENTRIES: Record<Framework, EntryKey[]> = {
  next: ['config', 'core', 'next', 'react', 'react-trans', 'seo', 'routing', 'format', 'ssr', 'render'],
  nuxt: ['config', 'core', 'nuxt', 'vue', 'head', 'seo', 'routing', 'format', 'ssr', 'render'],
  react: ['config', 'core', 'react', 'react-trans', 'seo', 'routing', 'format', 'render'],
  vue: ['config', 'core', 'vue', 'head', 'seo', 'routing', 'format', 'render'],
}

/** All config.ts fields: the template ships four, the rest are added as the app grows. */
function configFieldsMd(lang: ReadmeLang): string[] {
  if (lang === 'en') {
    return [
      '## config.ts fields',
      '',
      'Every language-level decision lives in `config.ts`. The template ships the',
      'first four; add the rest as the app grows:',
      '',
      '| Field | In template? | What for |',
      '| --- | --- |',
      '| `locales` | yes | language codes; drives negotiation, sitemap, hreflang |',
      '| `Locale` | yes | union type of `locales` |',
      '| `defaultLocale` | yes | fallback language |',
      '| `displayNames` | yes | native/english names for language switchers |',
      '| `localeParam` | no | route segment name, so pages and middleware agree |',
      '| `landingPath` | no | where a locale root redirects when every page sits under a sub-path |',
      '| `ogLocaleMap` | no | `og:locale` values (`en_US`…); falls back to the code |',
      '| `siteName` | no | site name for titles and JSON-LD |',
      '| `baseUrl` / `useBaseUrl()` | no | canonical origin (Next: env var; Nuxt: `useRuntimeConfig().public.siteUrl` via `getBaseUrl`) |',
      '',
    ]
  }
  return [
    '## config.ts 字段',
    '',
    '所有语言级决策都放 `config.ts`。模板自带前四个，其余按需加：',
    '',
    '| 字段 | 模板自带？ | 用途 |',
    '| --- | --- |',
    '| `locales` | 是 | 语言 code；驱动协商、sitemap、hreflang |',
    '| `Locale` | 是 | `locales` 的联合类型 |',
    '| `defaultLocale` | 是 | 兜底语言 |',
    '| `displayNames` | 是 | 语言切换器用的本地名/英文名 |',
    '| `localeParam` | 否 | 路由段名，让页面和中间件对上 |',
    '| `landingPath` | 否 | 页面全在子路径下时，语言根往哪跳 |',
    '| `ogLocaleMap` | 否 | `og:locale` 值（`en_US`…），不写回退 code |',
    '| `siteName` | 否 | 站名，给标题和 JSON-LD 用 |',
    '| `baseUrl` / `useBaseUrl()` | 否 | canonical 域名（Next：环境变量；Nuxt：`useRuntimeConfig().public.siteUrl` 经 `getBaseUrl`） |',
    '',
  ]
}

/** Everything `useLocalePageMeta` takes through `extra`, all optional. Nuxt only. */
function headExtraMd(lang: ReadmeLang): string[] {
  const fields = '`baseUrl`, `siteName`, `image`, `type`, `ogLocaleMap`, `hreflangMap`, `trailingSlash`, `noIndex`, `website`, `jsonLd`, `domains`, `protocol`, `strategy`, `basePath`'
  if (lang === 'en') {
    return [
      '## head.ts extra',
      '',
      '`useLocalePageMeta(path, title, description, extra)` — everything else goes in',
      `\`extra\`, all optional: ${fields}.`,
      '',
    ]
  }
  return [
    '## head.ts extra',
    '',
    `\`useLocalePageMeta(path, title, description, extra)\`——其余全走 \`extra\`，全可选：${fields}。`,
    '',
  ]
}

/** One README per framework per language; each lists only its own entries. */
function readmeMd(framework: Framework, lang: ReadmeLang, render: Render | undefined): string {
  const entries = README_ENTRIES[framework]
  const en = lang === 'en'
  const renderNote = render === undefined ? '' : en ? ` (${render})` : render === 'static' ? '·静态导出' : '·服务端导出'
  const edition = en ? ` for **${framework}**${renderNote}` : `（**${framework}** 专版${renderNote}）`
  const lines = [
    '# i18n',
    '',
    ...(en
      ? [
          `Scaffolded by \`yuc-i18n init\`${edition}. Everything imports from \`./index.ts\`, so adding`,
          'a locale or swapping a helper touches one directory.',
          '',
          'Chinese version: `README_zh.md`.',
        ]
      : [
          `由 \`yuc-i18n init\` 生成${edition}。所有东西都从 \`./index.ts\` 导入，所以加语言或换 helper 只动一个目录。`,
          '',
          'English version: `README.md`.',
        ]),
    '',
    en ? '## Layout' : '## 布局',
    '',
    ...(en
      ? [
          '| File | What lives here |',
          '| --- | --- |',
          '| `config.ts` | `locales`, `defaultLocale`, `displayNames` — the source of truth for languages |',
          '| `index.ts` | the `i18n` instance plus framework helpers, re-exported in one place |',
          '| `dictionaries/*.json` | one file per locale; keys must match exactly |',
        ]
      : [
          '| 文件 | 内容 |',
          '| --- | --- |',
          '| `config.ts` | `locales`、`defaultLocale`、`displayNames`——语言的唯一真相源 |',
          '| `index.ts` | `i18n` 实例 + 框架 helper 的统一再出口 |',
          '| `dictionaries/*.json` | 每个语言一个文件，key 必须完全一致 |',
        ]),
    ...(framework === 'nuxt'
      ? en
        ? [
            '| `head.ts` | `useLocalePageMeta(path, title, description, extra)` — page head for Nuxt |',
            '| `../plugins/i18n.ts` | the plugin that installs `i18n` for pages |',
          ]
        : [
            '| `head.ts` | `useLocalePageMeta(path, title, description, extra)`——Nuxt 页面 head |',
            '| `../plugins/i18n.ts` | 给页面安装 `i18n` 的插件 |',
          ]
      : []),
    '',
    en ? '## Import from here' : '## 从这里导入',
    '',
    ...(en
      ? [
          'The packages this module draws from. `index.ts` re-exports your framework\u2019s',
          'subset; re-export more from the same entries as the app grows:',
        ]
      : ['本模块引用的包。`index.ts` 再导出了你框架的子集；app 变大后从同一入口多导即可：']),
    '',
    ...entries.map((key) => {
      const group = README_GROUPS[key]
      return `- \`${group.source}\` — ${group.names} (${en ? group.en : group.zh})`
    }),
    '',
    ...configFieldsMd(lang),
    ...templatesMd(framework, render, lang),
    ...(framework === 'nuxt' ? headExtraMd(lang) : []),
    ...(en
      ? [
          '## Add a language',
          '',
          '1. Add the code to `locales` in `config.ts`, import its dictionary in `index.ts` and pass it to `messages`.',
          '2. Copy `dictionaries/en.json` to `dictionaries/<code>.json` and translate it (keys must match `en.json` exactly).',
          '3. Run `yuc-i18n check` to verify keys and placeholders.',
          '',
          'JSON checks keys, not placeholders; switch to `.ts` dictionaries with `as const` for compile-time placeholder checks.',
          '',
          '## Commands',
          '',
          '- `yuc-i18n check` — missing keys, surplus keys, placeholder drift (CI-ready)',
          '- `yuc-i18n sync --write` — backfill missing keys from the default locale',
          '- `yuc-i18n pseudo --write` — scaffold an accented pseudo locale for screenshot passes',
          '- `yuc-i18n keys --source <dir>` — keys referenced by `t()` calls but missing from dictionaries',
          '',
          'Full docs: the `@yuzhuc/i18n` package README.',
          '',
        ]
      : [
          '## 加语言',
          '',
          '1. `config.ts` 的 `locales` 加 code，`index.ts` import 对应字典并传给 `messages`。',
          '2. 复制 `dictionaries/en.json` 为 `dictionaries/<code>.json` 并翻译（key 必须和 `en.json` 完全一致）。',
          '3. 跑 `yuc-i18n check` 校验 key 和占位符。',
          '',
          'JSON 只校验 key 不校验占位符；换成 `.ts` 字典 + `as const` 可在编译期校验占位符。',
          '',
          '## 命令',
          '',
          '- `yuc-i18n check`——缺键、多余键、占位符漂移（可进 CI）',
          '- `yuc-i18n sync --write`——用默认语言回填缺失键',
          '- `yuc-i18n pseudo --write`——生成重音伪语言做截图验收',
          '- `yuc-i18n keys --source <dir>`——报告 `t()` 引用了但字典缺的 key',
          '',
          '完整文档见 `@yuzhuc/i18n` 包的 README。',
          '',
        ]),
  ]
  return lines.join('\n')
}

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

type Render = 'server' | 'static'
type TemplateFile = { name: string; dest: string; content: string }

/** Merge snippet: JSON dictionary imports need this under tsc. */
const TSCONFIG_JSON = [
  '{',
  '  "compilerOptions": {',
  '    "resolveJsonModule": true',
  '  }',
  '}',
  '',
].join('\n')

/** Bare site domain; the app code adds https://. */
const ENV_NEXT = [
  '# Bare site domain for canonical / hreflang / sitemap absolute URLs.',
  '# Domain only, no scheme: example.com (the code adds https://).',
  '# Leave empty for relative URLs.',
  'NEXT_PUBLIC_SITE_DOMAIN=',
  '',
].join('\n')

/** Site origin for canonical / hreflang; getBaseUrl takes both forms. */
const ENV_NUXT = [
  '# 站点域名：canonical / hreflang / og:image / sitemap 用它拼绝对地址。',
  '# 两种写法都认：example.com 或 https://example.com（内部补 https://、去尾斜杠）。',
  '# 服务端版是运行时读取，改完重启即可；留空则输出相对地址。',
  'NUXT_PUBLIC_SITE_URL=',
  '',
].join('\n')

/** Site origin; read it with getBaseUrl(), which takes both forms. */
const ENV_VITE = [
  '# Site domain for canonical / hreflang / sitemap absolute URLs.',
  '# example.com or https://example.com both work (read it with getBaseUrl()).',
  '# Leave empty for relative URLs.',
  'VITE_SITE_URL=',
  '',
].join('\n')

/** Static export switch. Server rendering needs none of this. */
const NEXT_CONFIG_STATIC = [
  '// Reference only: merge into your root next.config.ts for a static export',
  '// (`output: \'export\'`). Server rendering does not need this file.',
  'import type { NextConfig } from \'next\'',
  '',
  'const nextConfig: NextConfig = {',
  '  output: \'export\',',
  '  images: { unoptimized: true },',
  '}',
  '',
  'export default nextConfig',
  '',
].join('\n')

/** Static hosting for a Next export (.html files). Static only. */
const NGINX_NEXT = [
  '# 静态站 nginx 配置：友好 URL + 缓存 + 压缩',
  'server {',
  '    listen 80;',
  '    server_name _;',
  '    root /usr/share/nginx/html;',
  '    index index.html;',
  '',
  '    # 去掉尾部斜杠：/en/dashboard/ -> /en/dashboard',
  '    # 否则 try_files 的 $uri/ 会命中 out/en/dashboard/ 目录，而目录里没有 index.html，返回 403',
  '    location ~ ^/(.+)/$ {',
  '        return 301 /$1$is_args$args;',
  '    }',
  '',
  '    # 友好 URL：/en/dashboard -> /en/dashboard.html；未知路径 404；HTML 短缓存（页面更新即时生效）',
  '    location / {',
  '        try_files $uri $uri.html $uri/ =404;',
  '        error_page 404 /404.html;',
  '        add_header Cache-Control "public, max-age=0, must-revalidate";',
  '    }',
  '',
  '    # 带 hash 的静态资源（JS/CSS/图片/字体）：immutable 一年，二次访问零请求',
  '    location ~* \\.(?:js|css|woff2?|png|jpe?g|gif|svg|ico|webp)$ {',
  '        try_files $uri =404;',
  '        expires 1y;',
  '        add_header Cache-Control "public, immutable";',
  '    }',
  '',
  '    # 压缩文本类资源，加速首屏传输（含 3D JS）',
  '    gzip on;',
  '    gzip_comp_level 5;',
  '    gzip_min_length 256;',
  '    gzip_types text/css text/plain text/xml application/json application/javascript image/svg+xml;',
  '    gzip_vary on;',
  '}',
  '',
].join('\n')

/** Static hosting for a Nuxt export (directory pages). Static only. */
const NGINX_NUXT = [
  '# 静态站 nginx 配置：目录式页面 + 404 + 缓存 + 压缩',
  'server {',
  '    listen 80;',
  '    server_name _;',
  '    root /usr/share/nginx/html;',
  '    index index.html;',
  '',
  '    # Nuxt 产出的是目录式页面（zh/dashboard/index.html），所以直接找 $uri/index.html，',
  '    # 而不是像 Next 那样找 $uri.html；最后才退回目录，触发 nginx 自己的尾斜杠跳转。',
  '    location / {',
  '        try_files $uri $uri/index.html $uri/ =404;',
  '        error_page 404 /404.html;',
  '        # 页面短缓存：语言跳转页和 404 改了要立刻生效',
  '        add_header Cache-Control "public, max-age=0, must-revalidate";',
  '    }',
  '',
  '    # 带 hash 的构建资源：immutable 一年，二次访问零请求',
  '    location /_nuxt/ {',
  '        try_files $uri =404;',
  '        expires 1y;',
  '        add_header Cache-Control "public, immutable";',
  '    }',
  '',
  '    location ~* \\.(?:png|jpe?g|gif|svg|ico|webp|woff2?)$ {',
  '        try_files $uri =404;',
  '        expires 1y;',
  '        add_header Cache-Control "public, immutable";',
  '    }',
  '',
  '    # 压缩文本类资源，加速首屏传输',
  '    gzip on;',
  '    gzip_comp_level 5;',
  '    gzip_min_length 256;',
  '    gzip_types text/css text/plain text/xml application/json application/javascript image/svg+xml application/manifest+json;',
  '    gzip_vary on;',
  '}',
  '',
].join('\n')

const TSCONFIG: TemplateFile = { name: 'tsconfig.json', dest: 'merge into `tsconfig.json`', content: TSCONFIG_JSON }
const ENV_NEXT_FILE: TemplateFile = { name: '.env.example', dest: 'merge into `.env`', content: ENV_NEXT }
const ENV_NUXT_FILE: TemplateFile = { name: '.env.example', dest: 'merge into `.env`', content: ENV_NUXT }
const ENV_VITE_FILE: TemplateFile = { name: '.env.example', dest: 'merge into `.env`', content: ENV_VITE }
const NEXT_CONFIG_STATIC_FILE: TemplateFile = { name: 'next.config.ts', dest: 'merge into root `next.config.ts`', content: NEXT_CONFIG_STATIC }
const NGINX_NEXT_FILE: TemplateFile = { name: 'nginx.conf', dest: 'static hosting (project root, see Dockerfile)', content: NGINX_NEXT }
const NGINX_NUXT_FILE: TemplateFile = { name: 'nginx.conf', dest: 'static hosting (project root, see Dockerfile)', content: NGINX_NUXT }

/** nuxt.config.ts reference: site URL always, prerender routes for static only. */
function nuxtConfigTs(render: Render): string {
  const lines = [
    '// Reference only: merge the i18n parts into your root nuxt.config.ts,',
    '// never copy this file over it. Assumes the default init layout.',
  ]
  if (render === 'static') {
    lines.push(
      "import { createSsgPlan } from '@yuzhuc/i18n/render'",
      "import { i18n } from './app/i18n' // './i18n' without the app/ layout",
      '',
      '// Static export only (`nuxt generate`): every URL must exist after the build.',
      '// List every page route here, without locale prefixes.',
      "const plan = createSsgPlan(i18n, { paths: ['/', '/home'] })",
      'const prerenderRoutes = [',
      "  '/',",
      '  ...i18n.locales.map((locale) => `/${locale}`),',
      '  ...plan.routes,',
      "  '/sitemap.xml',",
      "  '/robots.txt',",
      "  '/site.webmanifest',",
      ']',
      '',
    )
  }
  lines.push(
    '// https://nuxt.com/docs/api/configuration/nuxt-config',
    'export default defineNuxtConfig({',
    "  compatibilityDate: '2025-07-15',",
    '  runtimeConfig: {',
    '    public: {',
    '      // Canonical / hreflang / sitemap origin; relative URLs if left empty.',
    "      siteUrl: '',",
    '    },',
    '  },',
  )
  if (render === 'static') {
    lines.push('  // Server rendering leaves this block out.', '  nitro: { prerender: { routes: prerenderRoutes } },')
  }
  lines.push('})', '')
  return lines.join('\n')
}

/** Copy-paste references per framework and render mode. Manually merged, never placed. */
function templatesFor(framework: Framework, render: Render | undefined): TemplateFile[] {
  if (framework === 'next') {
    return render === 'static' ? [TSCONFIG, ENV_NEXT_FILE, NEXT_CONFIG_STATIC_FILE, NGINX_NEXT_FILE] : [TSCONFIG, ENV_NEXT_FILE]
  }
  if (framework === 'nuxt') {
    const config: TemplateFile = { name: 'nuxt.config.ts', dest: 'merge into root `nuxt.config.ts`', content: nuxtConfigTs(render ?? 'server') }
    return render === 'static' ? [config, ENV_NUXT_FILE, NGINX_NUXT_FILE] : [config, ENV_NUXT_FILE]
  }
  return [TSCONFIG, ENV_VITE_FILE]
}

/** The templates/ section: file, real destination. */
function templatesMd(framework: Framework, render: Render | undefined, lang: ReadmeLang): string[] {
  const head = lang === 'en'
    ? ['## templates', '', 'Copy-paste references, never imported. Merge each into the real file instead of overwriting it:', '']
    : ['## templates', '', '复制即用的参考，从未被 import。合并进真实文件，不要直接覆盖：', '']
  return [...head, ...templatesFor(framework, render).map((tpl) => `- \`templates/${tpl.name}\` → ${tpl.dest}`), '']
}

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
const FRAMEWORKS: Framework[] = ['next', 'nuxt', 'react', 'vue']

/** A number or name against the options. Undefined when it matches nothing. */
function pickOption(options: string[], answer: string): string | undefined {
  const pick = answer.trim().toLowerCase()
  const byNumber = new RegExp(`^[1-${options.length}]$`).test(pick) ? options[Number(pick) - 1] : undefined
  return byNumber ?? (options.includes(pick) ? pick : undefined)
}

/** stdin is a pipe, file or closed handle here: slurp it, never prompt line by line. */
async function readPipedLines(): Promise<string[]> {
  input.setEncoding('utf8')
  let text = ''
  for await (const chunk of input) text += chunk
  return text.split(/\r?\n/)
}

/** One numbered question on a live terminal; Ctrl-D resolves null. */
async function askLive(rl: ReturnType<typeof createInterface>, title: string, options: string[]): Promise<string | null> {
  console.log(title + ':')
  options.forEach((name, i) => console.log(`  ${i + 1}) ${name}`))
  for (;;) {
    const answer: string | null = await new Promise((resolve) => {
      const onClose = (): void => resolve(null)
      rl.once('close', onClose)
      rl.question(`${title.toLowerCase()} [1-${options.length} or name]: `, (line: string) => {
        rl.removeListener('close', onClose)
        resolve(line)
      })
    })
    if (answer === null) return null
    const found = pickOption(options, answer)
    if (found !== undefined) return found
    console.log(`pick 1-${options.length} or a name`)
  }
}

async function init(args: string[]): Promise<number> {
  const force = args.includes('--force')
  const backup = args.includes('--no-backup') === false
  let dirArg: string | undefined
  let framework: Framework | undefined
  let render: Render | undefined
  let want: 'framework' | 'render' | undefined
  for (const arg of args) {
    if (want === 'framework') {
      want = undefined
      if ((FRAMEWORKS as string[]).includes(arg) === false) {
        console.error('yuc-i18n: --framework takes next, nuxt, react or vue')
        return 1
      }
      framework = arg as Framework
    } else if (want === 'render') {
      want = undefined
      if (arg !== 'server' && arg !== 'static') {
        console.error('yuc-i18n: --render takes server or static')
        return 1
      }
      render = arg as Render
    } else if (arg === '--framework') {
      want = 'framework'
    } else if (arg === '--render') {
      want = 'render'
    } else if (arg === '--force' || arg === '--no-backup') {
      continue
    } else if (arg.startsWith('-')) {
      console.error('yuc-i18n: unknown option ' + arg)
      return 1
    } else if (dirArg !== undefined) {
      console.error('yuc-i18n: init takes at most one directory')
      return 1
    } else {
      dirArg = arg
    }
  }
  if (want !== undefined) {
    console.error('yuc-i18n: --' + want + ' needs a value')
    return 1
  }
  if (framework === undefined || ((framework === 'next' || framework === 'nuxt') && render === undefined)) {
    if (input.isTTY === true) {
      const rl = createInterface({ input, output })
      try {
        if (framework === undefined) {
          const picked = await askLive(rl, 'Choose a framework', [...FRAMEWORKS])
          if (picked === null) {
            console.error('yuc-i18n: init needs --framework <next|nuxt|react|vue>')
            return 1
          }
          framework = picked as Framework
        }
        if ((framework === 'next' || framework === 'nuxt') && render === undefined) {
          const picked = await askLive(rl, 'Server or static export', ['server', 'static'])
          if (picked === null) {
            console.error('yuc-i18n: ' + framework + ' needs --render <server|static>')
            return 1
          }
          render = picked as Render
        }
      } finally {
        rl.close()
      }
    } else {
      const piped = await readPipedLines()
      let at = 0
      const nextLine = (): string | undefined => (at < piped.length ? piped[at++] : undefined)
      if (framework === undefined) {
        const line = nextLine()
        const found = line === undefined ? undefined : pickOption([...FRAMEWORKS], line)
        if (found === undefined) {
          console.error('yuc-i18n: init needs --framework <next|nuxt|react|vue>')
          return 1
        }
        framework = found as Framework
      }
      if ((framework === 'next' || framework === 'nuxt') && render === undefined) {
        const line = nextLine()
        const found = line === undefined ? undefined : pickOption(['server', 'static'], line)
        if (found === undefined) {
          console.error('yuc-i18n: ' + framework + ' needs --render <server|static>')
          return 1
        }
        render = found as Render
      }
    }
  }
  if (render !== undefined && framework !== 'next' && framework !== 'nuxt') {
    console.error('yuc-i18n: --render is only for next and nuxt')
    return 1
  }
  const dir = resolve(
    dirArg ?? (isNuxtAppLayout() ? join('app', 'i18n') : isSrcLayout() ? join('src', 'i18n') : 'i18n')
  )
  console.log('scaffolding for ' + framework + (render === undefined ? '' : ' (' + render + ')'))
  const plans: Plan[] = [
    { file: join(dir, 'config.ts'), content: CONFIG_TS },
    { file: join(dir, 'index.ts'), content: indexTs(framework) },
    { file: join(dir, 'README.md'), content: readmeMd(framework, 'en', render) },
    { file: join(dir, 'README_zh.md'), content: readmeMd(framework, 'zh', render) },
    { file: join(dir, 'dictionaries', 'en.json'), content: EMPTY_DICT },
    { file: join(dir, 'dictionaries', 'zh.json'), content: EMPTY_DICT },
  ]
  for (const tpl of templatesFor(framework, render)) {
    plans.push({ file: join(dir, 'templates', tpl.name), content: tpl.content })
  }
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
async function main(argv: string[]): Promise<number> {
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

main(process.argv).then((code) => {
  process.exitCode = code
})
