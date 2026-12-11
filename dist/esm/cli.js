#!/usr/bin/env node
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { stdin as input, stdout as output } from 'node:process';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { flattenKeys, hasOwn, isMessageTree, missingKeysIn, placeholderMismatches, } from './internal/dictionary.js';
import { pseudoLocalize } from './internal/pseudo.js';
function usage() {
    return [
        'usage: yuc-i18n init [dir] [--framework <next|nuxt|react|vue>] [--render <server|static>] [--force] [--no-backup]',
        '       yuc-i18n check [dir] [--default <locale>]',
        '       yuc-i18n sync [dir] [--default <locale>] [--write]',
        '       yuc-i18n pseudo [dir] [--default <locale>] [--locale <code>] [--write]',
        '       yuc-i18n keys [dir] [--source <dir>] [--default <locale>]',
        '',
        '  init     scaffold config.ts, index.ts, READMEs, config guides, empty dictionaries and .gitignore',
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
    ].join('\n');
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
].join('\n');
const INDEX_BASE = [
    'import { defineI18n } from \'@yuzhuc/i18n\'',
    'import { defaultLocale, displayNames, locales } from \'./config.js\'',
    '// Plain JSON imports: bundlers take them as-is; for tsc set resolveJsonModule.',
    'import en from \'./dictionaries/en.json\'',
    'import zh from \'./dictionaries/zh.json\'',
    '',
    'export const i18n = defineI18n({ locales, defaultLocale, messages: { en, zh }, displayNames })',
    'export * from \'./config.js\'',
];
const INDEX_EXTRA = {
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
};
function indexTs(framework) {
    return [...INDEX_BASE, '', ...INDEX_EXTRA[framework], ''].join('\n');
}
const EMPTY_DICT = '{}\n';
const GITIGNORE = '# yuc-i18n --force backups\n/.backup/\n';
const README_GROUPS = {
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
        names: '`bounceHtml`, `createIsrPlan`, `createLocaleStore`, `createPprPlan`, `createRenderPlan`, `createSsgPlan`, `localeParams`, `localeRoutes`, `rootRedirectScript`, `staticLocale`',
        en: 'SSG/ISR/PPR plans and a framework-free locale store',
        zh: 'SSG/ISR/PPR 方案与无框架 locale store',
    },
};
const README_ENTRIES = {
    next: ['config', 'core', 'next', 'react', 'react-trans', 'seo', 'routing', 'format', 'ssr', 'render'],
    nuxt: ['config', 'core', 'nuxt', 'vue', 'head', 'seo', 'routing', 'format', 'ssr', 'render'],
    react: ['config', 'core', 'react', 'react-trans', 'seo', 'routing', 'format', 'render'],
    vue: ['config', 'core', 'vue', 'head', 'seo', 'routing', 'format', 'render'],
};
function configFieldsMd(lang) {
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
            '| `localeParam` | no | route segment name, shared by pages and helpers |',
            '| `landingPath` | no | where a locale root redirects when every page sits under a sub-path |',
            '| `ogLocaleMap` | no | `og:locale` values (`en_US`…); falls back to the code |',
            '| `siteName` | no | site name for titles and JSON-LD |',
            '| `baseUrl` / `useBaseUrl()` | no | canonical origin (Next: env var; Nuxt: `useRuntimeConfig().public.siteUrl` via `getBaseUrl`) |',
            '',
        ];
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
        '| `localeParam` | 否 | 路由段名，页面和 helper 共用 |',
        '| `landingPath` | 否 | 页面全在子路径下时，语言根往哪跳 |',
        '| `ogLocaleMap` | 否 | `og:locale` 值（`en_US`…），不写回退 code |',
        '| `siteName` | 否 | 站名，给标题和 JSON-LD 用 |',
        '| `baseUrl` / `useBaseUrl()` | 否 | canonical 域名（Next：环境变量；Nuxt：`useRuntimeConfig().public.siteUrl` 经 `getBaseUrl`） |',
        '',
    ];
}
function headExtraMd(lang) {
    const fields = '`baseUrl`, `siteName`, `image`, `type`, `ogLocaleMap`, `hreflangMap`, `trailingSlash`, `noIndex`, `website`, `jsonLd`, `domains`, `protocol`, `strategy`, `basePath`';
    if (lang === 'en') {
        return [
            '## head.ts extra',
            '',
            '`useLocalePageMeta(path, title, description, extra)` — everything else goes in',
            `\`extra\`, all optional: ${fields}.`,
            '',
        ];
    }
    return [
        '## head.ts extra',
        '',
        `\`useLocalePageMeta(path, title, description, extra)\`——其余全走 \`extra\`，全可选：${fields}。`,
        '',
    ];
}
function editCopyMd(lang) {
    if (lang === 'en') {
        return [
            '## Edit copy',
            '',
            'Edit `dictionaries/en.json` first — it is the key baseline every other locale is checked against — then sync the rest.',
            'Pass `values` for every placeholder the message declares; `{count}` may also ride in `options` (`t(key, { count: 3 })` and `t(key, {}, { count: 3 })` both work).',
            '```ts',
            '// en.json: "greeting": "Hi {name}"',
            "t('greeting', { name: 'Ada' })   // ok",
            "t('greeting')                    // missing {name} — `yuc-i18n check` flags it",
            '```',
            'When copy drifts, `i18n.checkMessages()` prints missing keys and placeholder mismatches in development; `yuc-i18n check` does the same in CI.',
            '',
        ];
    }
    return [
        '## 改文案',
        '',
        '先改 `dictionaries/en.json`——它是其它语言的 key 基准——再同步其它语言。',
        '消息里声明了占位符，`t()` 就必须传对应的 `values`；`{count}` 例外，可以走 `options`（`t(key, { count: 3 })` 和 `t(key, {}, { count: 3 })` 都行）。',
        '```ts',
        '// en.json: "greeting": "Hi {name}"',
        "t('greeting', { name: 'Ada' })   // ok",
        "t('greeting')                    // 缺 {name}，跑 check 会报",
        '```',
        '文案漂移时开发期调 `i18n.checkMessages()` 打印缺键和占位符不一致，CI 里用 `yuc-i18n check`。',
        '',
    ];
}
function usageMd(framework, lang) {
    const en = lang === 'en';
    const head = en ? '## Use in pages' : '## 页面里怎么用';
    if (framework === 'next' || framework === 'react') {
        const server = framework === 'next'
            ? "const { t } = await getI18n(params, i18n)   // server component (Next: pass { param: localeParam })"
            : null;
        return [
            head,
            '',
            '```tsx',
            ...(server === null ? [] : [server]),
            "const t = useTranslations(i18n, 'home')     // client component, namespaced",
            '<Trans t={t} id="intro" components={{ b: <strong /> }} />   // rich text',
            "t('cart.items', { count: 3 })                // ICU plural",
            '```',
            '',
            ...(en
                ? ['Dates and numbers go through `createFormatter(locale, { timeZone: \'UTC\' })`, so the server and the browser agree.', '']
                : ['日期数字走 `createFormatter(locale, { timeZone: \'UTC\' })`，服务端和浏览器才一致。', '']),
            ...(framework === 'next' && en
                ? ['`generateMetadata` can skip the plumbing with `localeMetadata` (canonical + hreflang in one call).', '']
                : []),
            ...(framework === 'next' && !en
                ? ['`generateMetadata` 直接用 `localeMetadata`，canonical + hreflang 一次生成。', '']
                : []),
        ];
    }
    return [
        head,
        '',
        '```vue',
        '<script setup lang="ts">',
        "const t = useTranslations(i18n, 'home')   // namespaced; drop 'home' for full paths",
        '</script>',
        '<template>',
        "  <p>{{ t('title') }}</p>",
        '  <Trans :t="t" id="intro" :components="{ b: \'strong\' }" />',
        '</template>',
        '```',
        '',
        ...(en
            ? [
                "ICU lives in the message: `t('cart.items', { count: 3 })` renders `{count, plural, one {# item} other {# items}}`.",
                'Dates and numbers go through `createFormatter(locale, { timeZone: \'UTC\' })`, so the server and the browser agree.',
                '',
            ]
            : [
                "ICU 写在消息里：`t('cart.items', { count: 3 })` 渲染 `{count, plural, one {# item} other {# items}}`。",
                '日期数字走 `createFormatter(locale, { timeZone: \'UTC\' })`，服务端和浏览器才一致。',
                '',
            ]),
    ];
}
function readmeMd(framework, lang, render) {
    const entries = README_ENTRIES[framework];
    const en = lang === 'en';
    const renderNote = render === undefined ? '' : en ? ` (${render})` : render === 'static' ? '·静态导出' : '·服务端导出';
    const edition = en ? ` for **${framework}**${renderNote}` : `（**${framework}** 专版${renderNote}）`;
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
            const group = README_GROUPS[key];
            return `- \`${group.source}\` — ${group.names} (${en ? group.en : group.zh})`;
        }),
        '',
        ...configFieldsMd(lang),
        ...(framework === 'nuxt' ? headExtraMd(lang) : []),
        ...(en
            ? [
                '## Add a language',
                '',
                'Korean (`ko`) as an example. Three edits:',
                '',
                '1. `config.ts`: add the code to `locales` and a row to `displayNames`:',
                '',
                '   ```ts',
                "   export const locales = ['en', 'zh', 'ko'] as const",
                "   ko: { native: '한국어', english: 'Korean' },   // inside displayNames",
                '   ```',
                '',
                '2. `index.ts`: import the dictionary and pass it to `messages`:',
                '',
                '   ```ts',
                "   import ko from './dictionaries/ko.json'",
                '   messages: { en, zh, ko },',
                '   ```',
                '',
                '3. Copy `dictionaries/en.json` to `dictionaries/ko.json` and translate it. Keys must match `en.json` exactly — one missing or extra key is a type error:',
                '',
                '   ```',
                "   Property '__dictionaryMismatch' is missing …",
                '   "Every locale needs the same keys as \\"en\\""',
                '   ```',
                '',
                'Optionally add `ogLocaleMap`: `ko: \'ko_KR\'` (without it `og:locale` renders `ko`).',
                '',
                'Everything else follows `locales` on its own: negotiation, sitemap, hreflang, JSON-LD `inLanguage`, the 404 copy and `<html lang>`.',
                '',
                'Run `yuc-i18n check` to verify keys and placeholders.',
                '',
                'JSON checks keys, not placeholders; switch to `.ts` dictionaries with `as const` for compile-time placeholder checks.',
                '',
                ...editCopyMd(lang),
                ...usageMd(framework, lang),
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
                '以韩语（`ko`）为例。改三处：',
                '',
                '1. `config.ts`：`locales` 加 code，`displayNames` 加一行：',
                '',
                '   ```ts',
                "   export const locales = ['en', 'zh', 'ko'] as const",
                "   ko: { native: '한국어', english: 'Korean' },   // 写在 displayNames 里",
                '   ```',
                '',
                '2. `index.ts`：import 字典并传给 `messages`：',
                '',
                '   ```ts',
                "   import ko from './dictionaries/ko.json'",
                '   messages: { en, zh, ko },',
                '   ```',
                '',
                '3. 复制 `dictionaries/en.json` 为 `dictionaries/ko.json` 并翻译。key 必须和 `en.json` 完全一致，少一个或多一个都是类型错误：',
                '',
                '   ```',
                "   Property '__dictionaryMismatch' is missing …",
                '   "Every locale needs the same keys as \\"en\\""',
                '   ```',
                '',
                '可选：`ogLocaleMap` 加 `ko: \'ko_KR\'`（不写则 `og:locale` 输出 `ko`）。',
                '',
                '其余自动跟 `locales` 走：协商、sitemap、hreflang、JSON-LD 的 `inLanguage`、404 文案、`<html lang>`，不用再改别处。',
                '',
                '跑 `yuc-i18n check` 校验 key 和占位符。',
                '',
                'JSON 只校验 key 不校验占位符；换成 `.ts` 字典 + `as const` 可在编译期校验占位符。',
                '',
                ...editCopyMd(lang),
                ...usageMd(framework, lang),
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
    ];
    return lines.join('\n');
}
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
].join('\n');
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
].join('\n');
function snippet(title, fence, body) {
    return ['### ' + title, '', '```' + fence, ...body, '```', ''];
}
function redirectTable(variant, lang) {
    const en = lang === 'en';
    const title = en ? '### Redirect examples' : '### 跳转示例';
    const intro = en
        ? '`<locale>` is the negotiated locale; `<landingPath>` comes from `config.ts`.'
        : '`<locale>` 是谈判出的语言；`<landingPath>` 来自 `config.ts`。';
    const head = en ? '| Request | Result |' : '| 请求 | 结果 |';
    const sep = '| --- | --- |';
    const rows = variant === 'server'
        ? [
            '| `/` | `/<locale><landingPath>` |',
            '| `/about` | `/<locale>/about` |',
            '| `/zh/en/about` | `/en/about` |',
            '| `/EN/about` | `/en/about` |',
            '| `/zh` | `/zh<landingPath>` |',
            en ? '| `/zh/about` | no redirect (`null`) |' : '| `/zh/about` | 不跳（`null`） |',
        ]
        : variant === 'next-static'
            ? en
                ? [
                    '| `/` | blocking script → `/<locale><landingPath>` |',
                    '| `/zh` | shell → `/zh<landingPath>` |',
                    '| `/about` | 404 page → `/<locale>/about` |',
                    '| `/zh/en/about` | 404 page → `/en/about` |',
                    '| `/EN/about` | 404 page → `/en/about` |',
                    '| `/zh/about` | renders, no redirect |',
                ]
                : [
                    '| `/` | 阻塞脚本 → `/<locale><landingPath>` |',
                    '| `/zh` | 空壳 → `/zh<landingPath>` |',
                    '| `/about` | 404 页 → `/<locale>/about` |',
                    '| `/zh/en/about` | 404 页 → `/en/about` |',
                    '| `/EN/about` | 404 页 → `/en/about` |',
                    '| `/zh/about` | 正常渲染，不跳 |',
                ]
            : en
                ? [
                    '| `/` | head script → `/<locale><landingPath>` |',
                    '| `/zh` | shell → `/zh<landingPath>` |',
                    '| `/about` | `404.html` → `/<locale>/about` |',
                    '| `/zh/en/about` | `404.html` → `/en/about` |',
                    '| `/EN/about` | `404.html` → `/en/about` |',
                    '| `/zh/about` | renders, no redirect |',
                ]
                : [
                    '| `/` | head 脚本 → `/<locale><landingPath>` |',
                    '| `/zh` | 空壳 → `/zh<landingPath>` |',
                    '| `/about` | `404.html` → `/<locale>/about` |',
                    '| `/zh/en/about` | `404.html` → `/en/about` |',
                    '| `/EN/about` | `404.html` → `/en/about` |',
                    '| `/zh/about` | 正常渲染，不跳 |',
                ];
    return [title, '', intro, '', head, sep, ...rows, ''];
}
function bullets(items) {
    return [...items.map((item) => '- ' + item), ''];
}
function assembleGuide(parts, lang) {
    return [
        parts.title,
        '',
        parts.have,
        '',
        parts.filesHeader,
        '',
        ...parts.files,
        ...parts.snippets,
        lang === 'en' ? '## Do' : '## 该做',
        '',
        ...bullets(parts.doBullets),
        lang === 'en' ? "## Don't" : '## 不该做',
        '',
        ...bullets(parts.dontBullets),
        parts.fields,
        '',
        lang === 'en' ? 'Run `yuc-i18n check` after editing dictionaries.' : '改完字典跑一遍 `yuc-i18n check`。',
        '',
    ];
}
function nextGuideParts(render, lang) {
    const en = lang === 'en';
    const files = en
        ? [
            '| File | Why |',
            '| --- | --- |',
            '| `app/[language]/layout.tsx` | locale guard, per-locale `<html>`, provider, JSON-LD (`[language]` matches `localeParam`) |',
            '| `app/[language]/<route>/page.tsx` | one per route; reads the locale with `getI18n` |',
            '| `app/sitemap.ts` / `app/robots.ts` / `app/manifest.ts` | localized SEO routes |',
            '| `app/not-found.tsx` + `app/not-found-locale.tsx` | the 404 recovers the locale from the URL |',
        ]
        : [
            '| 文件 | 干嘛用 |',
            '| --- | --- |',
            '| `app/[language]/layout.tsx` | 语言守卫、当语言 `<html>`、provider、JSON-LD（`[language]` 对上 `localeParam`） |',
            '| `app/[language]/<route>/page.tsx` | 每个路由一个，用 `getI18n` 读语言 |',
            '| `app/sitemap.ts` / `app/robots.ts` / `app/manifest.ts` | 多语言 SEO 路由 |',
            '| `app/not-found.tsx` + `app/not-found-locale.tsx` | 404 从 URL 里找回语言 |',
        ];
    files.push(...(render === 'static'
        ? en
            ? [
                '| `app/(root)/layout.tsx` + `page.tsx` | `/` negotiates with a blocking script (cookie, browser, default), before first paint |',
                '| `app/[language]/page.tsx` | `/{locale}` shell bounces to the landing page with a blocking script |',
                "| root `next.config.ts` | `output: 'export'`, `images.unoptimized` |",
            ]
            : [
                '| `app/(root)/layout.tsx` + `page.tsx` | `/` 用阻塞脚本谈判（cookie、浏览器、默认语言），首帧前完成 |',
                '| `app/[language]/page.tsx` | `/{locale}` 空壳用阻塞脚本跳到落地页 |',
                "| 根目录 `next.config.ts` | `output: 'export'`、`images.unoptimized` |",
            ]
        : en
            ? ['| `proxy.ts` (next to `app/`) | negotiates `/`, repairs prefixes, sets `Vary` |']
            : ['| `proxy.ts`（跟 `app/` 放一起） | 谈判 `/`、修前缀、设 `Vary` |']), '', en ? 'When the source lives under `src/`, `app/` means `src/app/`.' : '源码在 `src/` 下时，`app/` 就是 `src/app/`。', '');
    const paramComment = en
        ? '// The [language] segment must match localeParam in @/i18n/config.'
        : '// [language] 段必须对上 @/i18n/config 里的 localeParam。';
    const layoutBody = [
        "import type { Metadata } from 'next'",
        "import { notFound } from 'next/navigation'",
        "import '../globals.css'",
        "import { I18nProvider, baseUrl, getI18nLocaleOrNull, i18n, i18nStaticParams, localeParam, siteName } from '@/i18n'",
        "import { getLocaleDirection } from '@yuzhuc/i18n'",
        "import { generateWebsiteJsonLd, getMetadataBase, serializeJsonLd } from '@yuzhuc/i18n/seo'",
        '',
        'export const metadata: Metadata = {',
        '  metadataBase: getMetadataBase(baseUrl),',
        '  title: { template: `${siteName} | %s`, default: siteName },',
        '},',
        '',
        'const websiteJsonLd = generateWebsiteJsonLd(i18n, { name: siteName, baseUrl })',
        '',
        'export const generateStaticParams = i18nStaticParams(i18n, { param: localeParam })',
        '',
        ...(render === 'static'
            ? [
                en ? '// Static export only: an unlisted locale has no server to answer for it.' : '// 仅静态导出：没预生成的语言没有服务器兜底。',
                'export const dynamicParams = false',
                '',
            ]
            : []),
        paramComment,
        'export default async function LanguageLayout({ children, params }: {',
        '  children: React.ReactNode',
        '  params: Promise<{ language: string }>',
        '}) {',
        '  const locale = await getI18nLocaleOrNull(params, i18n, { param: localeParam })',
        '  if (locale === null) notFound()',
        '  const dir = getLocaleDirection(locale)',
        '  return (',
        '    <html lang={locale} dir={dir}>',
        '      <body>',
        '        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(websiteJsonLd) }} />',
        '        <I18nProvider locale={locale} messages={i18n.getMessages(locale)} defaultMessages={i18n.defaultMessages} dir={dir}>',
        '          {children}',
        '        </I18nProvider>',
        '      </body>',
        '    </html>',
        '  )',
        '}',
    ];
    const pageBody = [
        "import { getI18n, i18n, localeParam } from '@/i18n'",
        '',
        paramComment,
        'export default async function ExamplePage({ params }: {',
        '  params: Promise<{ language: string }>',
        '}) {',
        '  const { t } = await getI18n(params, i18n, { param: localeParam })',
        '',
        '  return (',
        '    <main>',
        "      <h1>{t('example.title')}</h1>",
        "      <p>{t('example.intro')}</p>",
        '    </main>',
        '  )',
        '}',
    ];
    const serverBody = [
        "import { createLocaleMiddleware, i18n, landingPath } from '@/i18n'",
        '',
        en ? '// No matcher on purpose: the helper already skips assets, APIs and dotted paths.' : '// 故意不写 matcher：helper 已经跳过静态资源、API 和带点的路径。',
        'export const proxy = createLocaleMiddleware(i18n, { landingPath })',
    ];
    const redirectBody = [
        "import { defaultLocale, i18n, landingPath } from '@/i18n'",
        "import { rootRedirectScript } from '@yuzhuc/i18n/render'",
        '',
        en ? '// Blocking: fires while the HTML parses, before first paint.' : '// 阻塞脚本：HTML 解析时就执行，首帧前完成。',
        en ? '// Needs `unsafe-inline` for scripts; without it the link below is the way through.' : '// 需要脚本的 `unsafe-inline`；没有它就靠下面的链接过去。',
        'const redirect = rootRedirectScript(i18n, { landingPath })',
        '',
        'export default function RootPage() {',
        '  const fallback = `/${defaultLocale}${landingPath}`',
        '  return (',
        '    <>',
        '      <script dangerouslySetInnerHTML={{ __html: redirect }} />',
        '      <p>',
        en ? '        <a href={fallback}>Continue</a>' : '        <a href={fallback}>继续</a>',
        '      </p>',
        '    </>',
        '  )',
        '}',
    ];
    const snippets = [
        ...snippet(en ? 'The layout' : '布局', 'tsx', layoutBody),
        ...snippet(en ? 'A page' : '页面', 'tsx', pageBody),
        ...(render === 'static'
            ? snippet(en ? 'The `/` negotiation' : '根路径谈判', 'tsx', redirectBody)
            : snippet(en ? 'The proxy' : 'proxy', 'ts', serverBody)),
    ];
    const doBullets = [
        ...(en
            ? [
                'Use one segment name everywhere: the `[language]` directory, `localeParam`, and every `getI18n` call agree.',
                'Guard the layout: an undeclared locale calls `notFound()`, never renders default content under a foreign URL.',
                'Prerender every locale with `generateStaticParams` from `i18nStaticParams`.',
                'Add `site.notFound.*` keys to the dictionaries; the 404 page renders them.',
                'Read the origin and the site name from the i18n module (`baseUrl`, `siteName`); never hardcode them in routes.',
            ]
            : [
                '全站只用一个段名：`[language]` 目录、`localeParam`、每个 `getI18n` 调用三处对齐。',
                '布局里守卫：没声明的语言调 `notFound()`，绝不在外语 URL 下渲染默认语言的内容。',
                '用 `i18nStaticParams` 的 `generateStaticParams` 把每种语言都预生成。',
                '字典里加上 `site.notFound.*`，404 页要渲染它们。',
                '域名和站名从 i18n 模块读（`baseUrl`、`siteName`），别硬编码在路由里。',
            ]),
        ...(render === 'static'
            ? en
                ? [
                    'Set `dynamicParams = false` in the `[language]` layout: an unlisted locale has no server to answer for it.',
                    "Mark `sitemap.ts`, `robots.ts` and `manifest.ts` with `export const dynamic = 'force-static'`.",
                    'Give crawlers the default-language card on `/` and visitors the redirect; without JS the link is the way through (App Router cannot emit a meta refresh).',
                    'Redirect with a blocking script: it fires while the HTML parses, before first paint, so visitors never see the shell.',
                    'Keep `trailingSlash` unset in `next.config.ts` and 301 `/xxx/` to `/xxx` at the host: the export emits `xxx.html` served at slashless URLs.',
                    'Serve missing paths with `out/404.html` (status 404); the 404 page repairs the prefix from there. Never SPA-fallback every path to 200.',
                ]
                : [
                    '`[language]` 布局里设 `dynamicParams = false`：没预生成的语言没有服务器兜底。',
                    "`sitemap.ts`、`robots.ts`、`manifest.ts` 都加 `export const dynamic = 'force-static'`。",
                    '`/` 给爬虫默认语言卡片、给访客跳转；没 JS 时靠链接过去（App Router 发不出 meta refresh）。',
                    '用阻塞脚本跳转：HTML 解析时就跳，首帧前完成，访客看不到空壳。',
                    '`next.config.ts` 里别设 `trailingSlash`，托管层把 `/xxx/` 301 到 `/xxx`：导出的 `xxx.html` 天生就是无斜杠 URL。',
                    '找不到的路径返回 `out/404.html`（状态码 404），404 页再从那里修前缀；别把全站配成 SPA 回退 200。',
                ]
            : en
                ? ['Let the proxy own `/` and every redirect; pages only read the locale.', 'Leave trailing slashes to the proxy: it redirects `/xxx/` to `/xxx`.']
                : ['`/` 和跳转全归 proxy；页面只读语言。', '`/xxx/` 结尾的 URL 归 proxy 管：它会跳到 `/xxx`']),
    ];
    const dontBullets = [
        ...(en
            ? [
                'Do not render the default locale under an undeclared path: `/fr` showing English poisons caches and SEO.',
                'Do not scatter locale logic: the layout guards, pages just call `getI18n`.',
                'Do not ship a bare `not-found.tsx`: without its locale pair it speaks no language.',
            ]
            : [
                '别在没声明的路径下渲染默认语言：`/fr` 显示英文会污染缓存和 SEO。',
                '别把语言逻辑撒得到处都是：布局守卫，页面只调 `getI18n`。',
                '别只放一个光秃秃的 `not-found.tsx`：没有语言搭档它什么语言都不说。',
            ]),
        ...(render === 'static'
            ? en
                ? [
                    'Do not add `proxy.ts`: a static export has no server, so it never runs.',
                    'Do not read request-time data (`headers()`, `cookies()`) in prerendered routes.',
                    'Do not negotiate in `useEffect`: hydration paints the shell first, and visitors see the flash.',
                    'Do not set `trailingSlash: true`: the export emits `xxx/index.html` and pages stick at `/xxx/`.',
                ]
                : [
                    '别加 `proxy.ts`：静态导出没有服务器，它永远不会跑。',
                    '别在预生成的路由里读请求时数据（`headers()`、`cookies()`）。',
                    '别在 `useEffect` 里谈判：水合会先把空壳画出来，访客看到一闪。',
                    '别设 `trailingSlash: true`：导出会变成 `xxx/index.html`，页面就粘在 `/xxx/` 上了。',
                ]
            : en
                ? [
                    'Do not add a `matcher` with a nested regex: on Next 16 it silently stops matching, and the helper already skips assets, APIs and dotted paths.',
                    'Do not build a client-side `/` negotiation page; the proxy already decided.',
                    'Do not set `trailingSlash: true` in `next.config.ts` or `always` in helpers: the proxy strips to `/xxx`, and a slashed peer fights it (worst case, a redirect loop).',
                ]
                : [
                    '别加带嵌套正则的 `matcher`：Next 16 下它会静默失效，而 helper 本来就跳过静态资源、API 和带点的路径。',
                    '别再做客户端的 `/` 谈判页；proxy 已经决定了。',
                    '别在 `next.config.ts` 设 `trailingSlash: true`，也别给 helper 传 `always`：proxy 往 `/xxx` 跳，两边打架最坏会跳成死循环。',
                ]),
    ];
    return {
        title: en ? `# Wiring i18n - Next.js (${render})` : `# i18n \u914d\u7f6e - Next.js (${render})`,
        have: en
            ? 'You already have `config.ts`, `index.ts` and `dictionaries/` from `init`. Wire the App Router around them; every route imports from `@/i18n`.'
            : '`init` 已经生成了 `config.ts`、`index.ts` 和 `dictionaries/`。围绕它们接 App Router；所有路由都从 `@/i18n` import。',
        filesHeader: en ? '## Create' : '## 要建的文件',
        files,
        snippets: [...snippets, ...redirectTable(render === 'static' ? 'next-static' : 'server', lang)],
        doBullets,
        dontBullets,
        fields: en
            ? 'Config fields this wiring uses: `localeParam`, `landingPath`, `baseUrl`, `siteName`' + (render === 'static' ? ', `ogLocaleMap`' : '') + ' (meanings: `config.ts fields` in README).'
            : '这套接线用到的 `config.ts` 字段：`localeParam`、`landingPath`、`baseUrl`、`siteName`' + (render === 'static' ? '、`ogLocaleMap`' : '') + '（含义见 README 的 `config.ts 字段`）。',
    };
}
function nuxtGuideParts(render, lang) {
    const en = lang === 'en';
    const files = en
        ? [
            '| File | Why |',
            '| --- | --- |',
            '| `app/app.vue` (merge!) | locale watch (URL wins), title template, per-locale `<html>` |',
            '| `app/error.vue` | locale-aware error page with a full-load way back |',
            '| `server/routes/sitemap.xml.ts` / `robots.txt.ts` / `site.webmanifest.ts` | localized SEO routes |',
            '| `app/pages/[language]/<name>.vue` | one per route; validates the param, translates, sets head |',
            '| root `nuxt.config.ts` | `runtimeConfig.public.siteUrl` (empty means relative URLs) |',
        ]
        : [
            '| 文件 | 干嘛用 |',
            '| --- | --- |',
            '| `app/app.vue`（合并！） | 语言 watcher（URL 赢）、标题模板、当语言 `<html>` |',
            '| `app/error.vue` | 知道语言的错误页，整页加载回去 |',
            '| `server/routes/sitemap.xml.ts` / `robots.txt.ts` / `site.webmanifest.ts` | 多语言 SEO 路由 |',
            '| `app/pages/[language]/<name>.vue` | 每个路由一个：校验参数、翻译、设 head |',
            '| 根目录 `nuxt.config.ts` | `runtimeConfig.public.siteUrl`（空就是相对地址） |',
        ];
    files.push(...(render === 'static'
        ? en
            ? [
                '| `app/pages/index.vue` | `/` negotiates with a blocking head script, with a no-JS meta refresh |',
                '| `app/pages/[language]/index.vue` | `/{locale}` shell bounces to the landing page |',
                '| root `nuxt.config.ts` | `nitro.prerender.routes` lists every URL the export must contain |',
            ]
            : [
                '| `app/pages/index.vue` | `/` 用阻塞 head 脚本谈判，带无 JS 的 meta refresh |',
                '| `app/pages/[language]/index.vue` | `/{locale}` 空壳跳到落地页 |',
                '| 根目录 `nuxt.config.ts` | `nitro.prerender.routes` 列出导出必须包含的每个 URL |',
            ]
        : en
            ? ['| `server/middleware/i18n.ts` | negotiates `/`, repairs prefixes (three lines) |']
            : ['| `server/middleware/i18n.ts` | 谈判 `/`、修前缀（三行） |']), '', en ? 'Without the `app/` layout, drop the `app/` prefix (`app.vue`, `pages/`, ...).' : '没有 `app/` 目录布局时，去掉 `app/` 前缀（`app.vue`、`pages/`……）。', '');
    const dictComment = en ? '// Add `example.*` keys to the dictionaries.' : '// 字典里加上 `example.*`。';
    const pageBody = [
        '<script setup lang="ts">',
        "import { i18n, useLocalePageMeta, useTranslations } from '~/i18n'",
        '',
        'definePageMeta({ validate: (route) => i18n.hasLocale(String(route.params.language)) })',
        '',
        'const t = useTranslations(i18n)',
        '',
        dictComment,
        'useLocalePageMeta(',
        "  '/example',",
        "  () => t('example.title'),",
        "  () => t('example.description'),",
        ')',
        '</script>',
        '',
        '<template>',
        '  <div>',
        "    <h1>{{ t('example.title') }}</h1>",
        "    <p>{{ t('example.intro') }}</p>",
        '  </div>',
        '</template>',
    ];
    const watchBody = [
        '<script setup lang="ts">',
        "import { i18n, siteName, useI18n, type Locale } from '~/i18n'",
        '',
        'const { locale, dir, setLocale } = useI18n<Locale>()',
        'const route = useRoute()',
        '',
        en ? '// The URL wins for `/[language]/...`; the plugin only seeds locale-less pages.' : '// `/[language]/...` 以 URL 为准；插件只给没带语言的页面定初始值。',
        'watch(() => route.params.language, (value) => {',
        "  if (typeof value === 'string' && i18n.hasLocale(value)) setLocale(value)",
        '}, { immediate: true })',
        '',
        'useHead({ titleTemplate: (title) => (title ? `${siteName} | ${title}` : siteName) })',
        'useHead(() => ({ htmlAttrs: { lang: locale.value, dir: dir.value } }))',
        '</script>',
    ];
    const middlewareBody = [
        "import { createLocaleServerMiddleware, i18n, landingPath } from '~/i18n'",
        '',
        'export default createLocaleServerMiddleware(i18n, { landingPath })',
    ];
    const prerenderBody = [
        "import { createSsgPlan } from '@yuzhuc/i18n/render'",
        "import { i18n } from './app/i18n' // './i18n' without the app/ layout",
        '',
        en ? '// List every page route here, without locale prefixes.' : '// 这里列全每个页面路由，不带语言前缀。',
        "const plan = createSsgPlan(i18n, { paths: ['/', '/home'] })",
        '',
        'export default defineNuxtConfig({',
        "  runtimeConfig: { public: { siteUrl: '' } },",
        '  nitro: { prerender: { routes: [',
        "    '/',",
        '    ...i18n.locales.map((locale) => `/${locale}`),',
        '    ...plan.routes,',
        "    '/sitemap.xml',",
        "    '/robots.txt',",
        "    '/site.webmanifest',",
        '  ] } },',
        '})',
    ];
    const negotiateBody = [
        '<script setup lang="ts">',
        "import { rootRedirectScript } from '@yuzhuc/i18n/render'",
        "import { defaultLocale, i18n, landingPath, siteName } from '~/i18n'",
        '',
        en ? '// Blocking head script: fires before first paint, so visitors never see this shell.' : '// 阻塞 head 脚本：首帧前就执行，访客看不到这个空壳。',
        en ? '// Needs `unsafe-inline` for scripts; without it the link (or noscript refresh) is the way through.' : '// 需要脚本的 `unsafe-inline`；没有它就靠链接（或 noscript 刷新）过去。',
        'const fallback = `/${defaultLocale}${landingPath}`',
        'useHead({',
        '  script: [{ innerHTML: rootRedirectScript(i18n, { landingPath }) }],',
        '  noscript: [{ innerHTML: `<meta http-equiv="refresh" content="0;url=${fallback}">` }],',
        '})',
        '</script>',
        '',
        '<template>',
        '  <p><a :href="fallback">{{ siteName }}</a></p>',
        '</template>',
    ];
    const snippets = [
        ...snippet(en ? 'A page' : '页面', 'vue', pageBody),
        ...snippet(en ? 'The locale watch (merge into app.vue)' : '语言 watcher（合并进 app.vue）', 'vue', watchBody),
        ...(render === 'static'
            ? [
                ...snippet(en ? 'The `/` negotiation' : '根路径谈判', 'vue', negotiateBody),
                ...snippet(en ? 'Prerender routes' : '预生成路由', 'ts', prerenderBody),
            ]
            : snippet(en ? 'The middleware' : '中间件', 'ts', middlewareBody)),
    ];
    const doBullets = [
        ...(en
            ? [
                'Validate every `[language]` page: `definePageMeta({ validate: (route) => i18n.hasLocale(String(route.params.language)) })`.',
                'Let the URL win for `/[language]/...`; the plugin only seeds pages that carry no locale.',
                'Once `config.ts` grows `localeParam` and `landingPath`, pass both to `createNuxtI18nPlugin`, so the guard and the redirects agree.',
                'List every page route in the sitemap, without locale prefixes.',
                'Read the origin from `useRuntimeConfig(event).public.siteUrl` through `getBaseUrl`; set `NUXT_PUBLIC_SITE_URL` in production.',
                'Give the error page a full load back: the error state must be cleared, not routed around.',
            ]
            : [
                '每个 `[language]` 页面都校验：`definePageMeta({ validate: (route) => i18n.hasLocale(String(route.params.language)) })`。',
                '`/[language]/...` 以 URL 为准；插件只给没带语言的页面定初始值。',
                'config.ts 长出 `localeParam` 和 `landingPath` 后，都传给 `createNuxtI18nPlugin`，让守卫和跳转对齐。',
                'sitemap 里列全每个页面路由，不带语言前缀。',
                '域名从 `useRuntimeConfig(event).public.siteUrl` 经 `getBaseUrl` 读；生产设 `NUXT_PUBLIC_SITE_URL`。',
                '错误页整页加载回去：错误状态必须清掉，不能绕过去。',
            ]),
        ...(render === 'static'
            ? en
                ? [
                    'Prerender every URL: locale roots, all `createSsgPlan` routes, plus `/sitemap.xml`, `/robots.txt` and `/site.webmanifest`.',
                    'Keep the `noscript` meta refresh on negotiation shells so no-JS browsers still land.',
                    'Negotiate with a blocking head script (`useHead` + `rootRedirectScript`): it fires before first paint, so visitors never see the shell.',
                    'Serve directory pages at slashless URLs and 301 `/xxx/` to `/xxx` (nginx: try `$uri/index.html` before `$uri`, plus a strip rule from `^/(.+)/$` to `/$1`).',
                    'Serve missing paths with `404.html` (status 404): the error page renders there and repairs the prefix. Never SPA-fallback every path to 200.',
                ]
                : [
                    '预生成每个 URL：语言根、`createSsgPlan` 的全部路由，再加 `/sitemap.xml`、`/robots.txt`、`/site.webmanifest`。',
                    '谈判空壳保留 `noscript` 的 meta refresh，没 JS 的浏览器也能到。',
                    '用阻塞 head 脚本谈判（`useHead` + `rootRedirectScript`）：首帧前就跳，访客看不到空壳。',
                    '目录式页面按无斜杠 URL 提供，并把 `/xxx/` 301 到 `/xxx`（nginx：`try_files` 里 `$uri/index.html` 放 `$uri` 前面，再加一条 `^/(.+)/$` 去尾规则）。',
                    '找不到的路径返回 `404.html`（状态码 404），错误页在那里渲染并修前缀；别把全站配成 SPA 回退 200。',
                ]
            : en
                ? ['Let the middleware own `/`; no `pages/index.vue` needed.', 'Leave trailing slashes to the middleware: it redirects `/xxx/` to `/xxx`.']
                : ['`/` 归中间件；不需要 `pages/index.vue`。', '`/xxx/` 结尾的 URL 归中间件管：它会跳到 `/xxx`']),
    ];
    const dontBullets = [
        ...(en
            ? [
                'Do not overwrite `app.vue` blindly: merge the locale watch and the head calls into yours.',
                'Do not skip `error.vue`: the default error page speaks no language.',
                'Do not hardcode the origin in routes; an empty `siteUrl` means relative URLs.',
            ]
            : [
                '别直接覆盖 `app.vue`：把语言 watcher 和 head 调用合并进去。',
                '别跳过 `error.vue`：默认错误页什么语言都不说。',
                '别在路由里硬编码域名；`siteUrl` 留空就是相对地址。',
            ]),
        ...(render === 'static'
            ? en
                ? [
                    'Do not add `server/middleware/i18n.ts`: prerendering never runs it.',
                    'Do not forget new pages in `prerender.routes`: missing URLs 404 after `nuxt generate`.',
                    'Do not negotiate in `onMounted`: hydration paints the shell first, and visitors see the flash.',
                    'Do not let `$uri/` or directory indexes win: pages would stick at `/xxx/`.',
                ]
                : [
                    '别加 `server/middleware/i18n.ts`：预生成根本不跑它。',
                    '别漏了 `prerender.routes` 里的新页面：缺的 URL 在 `nuxt generate` 后 404。',
                    '别在 `onMounted` 里谈判：水合会先把空壳画出来，访客看到一闪。',
                    '别让 `$uri/` 或目录索引抢了先：页面会粘在 `/xxx/` 上。',
                ]
            : en
                ? ['Do not add a `pages/index.vue` negotiation page; the middleware already redirects `/`.', 'Do not pass `trailingSlash: always` anywhere: sitemap, links and redirects must agree on slashless.']
                : ['别加 `pages/index.vue` 谈判页；中间件已经把 `/` 跳走了。', '任何地方都别传 `trailingSlash: always`：sitemap、链接和跳转必须统一成无斜杠']),
    ];
    return {
        title: en ? `# Wiring i18n - Nuxt (${render})` : `# i18n 配置 - Nuxt (${render})`,
        have: en
            ? 'You already have `config.ts`, `index.ts`, `dictionaries/`, `head.ts` and `plugins/i18n.ts` from `init`. Wire Nuxt around them; every page imports from `~/i18n`.'
            : '`init` 已经生成了 `config.ts`、`index.ts`、`dictionaries/`、`head.ts` 和 `plugins/i18n.ts`。围绕它们接 Nuxt；所有页面都从 `~/i18n` import。',
        filesHeader: en ? '## Create' : '## 要建的文件',
        files,
        snippets: [...snippets, ...redirectTable(render === 'static' ? 'nuxt-static' : 'server', lang)],
        doBullets,
        dontBullets,
        fields: en
            ? 'Config fields this wiring uses: `landingPath`, `siteName`' + (render === 'static' ? ', `ogLocaleMap`' : '') + ' (meanings: `config.ts fields` in README).'
            : '这套接线用到的 `config.ts` 字段：`landingPath`、`siteName`' + (render === 'static' ? '、`ogLocaleMap`' : '') + '（含义见 README 的 `config.ts 字段`）。',
    };
}
function spaGuideParts(framework, lang) {
    const en = lang === 'en';
    const react = framework === 'react';
    const name = react ? 'React' : 'Vue';
    const steps = react
        ? en
            ? [
                '1. Mount one `I18nProvider` with the current locale and its messages; own the locale in `useState` (the provider itself never switches).',
                '2. Render a switcher from `i18n.locales` + `displayNames`; resolve the choice with `i18n.resolveLocale`.',
                '3. Persist the choice (`localStorage`) and re-apply it on start; sync `document.documentElement.lang`/`dir` on change.',
            ]
            : [
                '1. 挂一个 `I18nProvider`，传当前语言和字典；语言放 `useState` 里自己管（provider 自己不切换）。',
                '2. 用 `i18n.locales` + `displayNames` 渲染切换器，选项经 `i18n.resolveLocale` 过一遍。',
                '3. 选项存 `localStorage`，启动重读；语言一变就同步 `document.documentElement.lang`/`dir`。',
            ]
        : en
            ? [
                '1. Install the plugin once: `app.use(createI18nPlugin(i18n, { detect: true }))` detects (browser + stored cookie) and persists the choice.',
                '2. Render a switcher from `i18n.locales` + `displayNames` with `useLocale`, switching through the `setLocale` from `useI18n()`.',
                '3. Sync `document.documentElement.lang`/`dir` from `useI18n()`; with vue-router pass `{ router, param }` so URLs carry the locale.',
            ]
            : [
                '1. 装一次插件：`app.use(createI18nPlugin(i18n, { detect: true }))` 自动探测（浏览器 + 存过的 cookie）并持久化选项。',
                '2. 用 `i18n.locales` + `displayNames` 配 `useLocale` 渲染切换器，经 `useI18n()` 的 `setLocale` 切换。',
                '3. 从 `useI18n()` 同步 `document.documentElement.lang`/`dir`；用 vue-router 就传 `{ router, param }` 让 URL 带语言。',
            ];
    const whereComment = en ? '// or wherever init put it' : '// 或 init 生成的实际位置';
    const rootBody = [
        "import { useEffect, useState } from 'react'",
        "import { I18nProvider, displayNames, i18n, useTranslations, type Locale } from './i18n' " + whereComment,
        "import { getLocaleDirection } from '@yuzhuc/i18n'",
        '',
        'function LanguageSwitcher({ locale, onChange }: { locale: Locale; onChange: (locale: Locale) => void }) {',
        '  return (',
        '    <select value={locale} onChange={(event) => onChange(i18n.resolveLocale(event.target.value))}>',
        '      {i18n.locales.map((code) => (',
        '        <option key={code} value={code}>{displayNames[code].native}</option>',
        '      ))}',
        '    </select>',
        '  )',
        '}',
        '',
        'function Page() {',
        '  const t = useTranslations(i18n)',
        "  return <h1>{t('example.title')}</h1>",
        '}',
        '',
        'export function App() {',
        "  const [locale, setLocale] = useState<Locale>(() => i18n.resolveLocale(localStorage.getItem('locale')))",
        '  useEffect(() => {',
        '    document.documentElement.lang = locale',
        '    document.documentElement.dir = getLocaleDirection(locale)',
        "    localStorage.setItem('locale', locale)",
        '  }, [locale])',
        '  return (',
        '    <I18nProvider locale={locale} messages={i18n.getMessages(locale)} defaultMessages={i18n.defaultMessages}>',
        '      <LanguageSwitcher locale={locale} onChange={setLocale} />',
        '      <Page />',
        '    </I18nProvider>',
        '  )',
        '}',
    ];
    const installBody = [
        "import { createApp } from 'vue'",
        "import { createI18nPlugin, i18n } from './i18n' " + whereComment,
        "import App from './App.vue'",
        '',
        "createApp(App).use(createI18nPlugin(i18n, { detect: true })).mount('#app')",
    ];
    const switcherBody = [
        '<script setup lang="ts">',
        "import { watchEffect } from 'vue'",
        "import { displayNames, i18n, useI18n, useLocale, useTranslations } from './i18n'",
        '',
        'const locale = useLocale()',
        'const { dir, setLocale } = useI18n()',
        'const t = useTranslations(i18n)',
        '',
        'watchEffect(() => {',
        '  document.documentElement.lang = locale.value',
        '  document.documentElement.dir = dir.value',
        '})',
        '</script>',
        '',
        '<template>',
        '  <select :value="locale" @change="setLocale(($event.target as HTMLSelectElement).value)">',
        '    <option v-for="code in i18n.locales" :key="code" :value="code">{{ displayNames[code].native }}</option>',
        '  </select>',
        "  <h1>{{ t('example.title') }}</h1>",
        '</template>',
    ];
    const snippets = react
        ? snippet(en ? 'Root + page' : '根 + 页面', 'tsx', rootBody)
        : [...snippet(en ? 'Install' : '安装', 'ts', installBody), ...snippet(en ? 'Switcher + page' : '切换器 + 页面', 'vue', switcherBody)];
    const doBullets = [
        ...(en
            ? [
                react ? 'Mount exactly one provider at the root.' : 'Install the plugin once, at the root.',
                'Resolve every external value with `i18n.resolveLocale`: storage, query params, router segments.',
                'Split dictionaries per locale and load on demand (`createLocaleLoader` + `useLazyLocale`) once they grow.',
            ]
            : [
                react ? '根上只挂一个 provider。' : '根上只装一次插件。',
                '外面来的值一律经 `i18n.resolveLocale` 过一遍：存储、query 参数、路由段。',
                '字典变大后按语言拆分，用 `createLocaleLoader` + `useLazyLocale` 按需加载。',
            ]),
        ...(react
            ? en
                ? ['Client-only React without routing can use `createLocaleStore` + `useLocaleStore` instead of `useState` (the store writes the cookie).']
                : ['无路由的纯客户端 React 可以用 `createLocaleStore` + `useLocaleStore` 代替 `useState`（store 会写 cookie）。']
            : en
                ? ['With vue-router, pass `{ router, param }` to the plugin and give routes a matching segment instead of guarding by hand.']
                : ['用 vue-router 就给插件传 `{ router, param }`、路由里放同名段，别手写守卫。']),
    ];
    const dontBullets = en
        ? [
            react ? 'Do not mount nested providers.' : 'Do not install the plugin twice.',
            'Do not bundle all locales upfront in a big app; lazy-load them.',
            'Do not leave `document.documentElement.lang` stale after a switch.',
            'Do not trust raw locale strings; always resolve them with `i18n.resolveLocale`.',
        ]
        : [
            react ? '别嵌套挂 provider。' : '别装两次插件。',
            '大项目别把所有语言全打进首屏包；懒加载。',
            '切换后别忘了同步 `document.documentElement.lang`。',
            '别信裸的语言字符串；一律经 `i18n.resolveLocale` 过一遍。',
        ];
    return {
        title: en ? `# Wiring i18n - ${name}` : `# i18n 配置 - ${name}`,
        have: en
            ? react
                ? 'You already have `config.ts`, `index.ts` and `dictionaries/` from `init`. Mount one `I18nProvider` at the root; components import from the i18n module.'
                : 'You already have `config.ts`, `index.ts` and `dictionaries/` from `init`. Install the plugin once at the root; components import from the i18n module.'
            : react
                ? '`init` 已经生成了 `config.ts`、`index.ts` 和 `dictionaries/`。在根上挂一个 `I18nProvider`；组件都从 i18n 模块 import。'
                : '`init` 已经生成了 `config.ts`、`index.ts` 和 `dictionaries/`。在根上装一次插件；组件都从 i18n 模块 import。',
        filesHeader: en ? '## Wire' : '## 接线步骤',
        files: [...steps, ''],
        snippets,
        doBullets,
        dontBullets,
        fields: en
            ? 'This wiring needs no extra `config.ts` fields; add `localeParam` when your router prefixes locales.'
            : '这套接线不需要加 `config.ts` 字段；路由带语言前缀时再加 `localeParam`。',
    };
}
function configGuideMd(framework, render, lang) {
    const parts = framework === 'next'
        ? nextGuideParts(render ?? 'server', lang)
        : framework === 'nuxt'
            ? nuxtGuideParts(render ?? 'server', lang)
            : spaGuideParts(framework, lang);
    return assembleGuide(parts, lang).join('\n');
}
function isSrcLayout() {
    if (existsSync(join('src', 'app')) || existsSync(join('src', 'pages')))
        return true;
    return ['main.ts', 'main.tsx', 'main.js', 'main.vue', 'App.vue', 'App.tsx'].some((entry) => existsSync(join('src', entry)));
}
function isNuxtAppLayout() {
    if (existsSync('app') === false)
        return false;
    return ['nuxt.config.ts', 'nuxt.config.mts', 'nuxt.config.mjs', 'nuxt.config.js'].some((entry) => existsSync(entry));
}
function autoDir() {
    if (existsSync(join('app', 'i18n')))
        return join('app', 'i18n');
    return existsSync(join('src', 'i18n')) ? join('src', 'i18n') : 'i18n';
}
function backupStamp(now = new Date()) {
    const part = (n) => String(n).padStart(2, '0');
    return `${now.getFullYear()}${part(now.getMonth() + 1)}${part(now.getDate())}-${part(now.getHours())}${part(now.getMinutes())}${part(now.getSeconds())}`;
}
function copyTree(src, dest) {
    mkdirSync(dest, { recursive: true });
    for (const entry of readdirSync(src, { withFileTypes: true })) {
        if (entry.name === '.backup')
            continue;
        const from = join(src, entry.name);
        const to = join(dest, entry.name);
        if (entry.isDirectory())
            copyTree(from, to);
        else if (entry.isFile())
            copyFileSync(from, to);
    }
}
function backupExisting(dir) {
    const base = join(dir, '.backup', backupStamp());
    let dest = base;
    for (let n = 2; existsSync(dest); n++)
        dest = `${base}-${n}`;
    copyTree(dir, dest);
    return relative(process.cwd(), dest);
}
const FRAMEWORKS = ['next', 'nuxt', 'react', 'vue'];
function pickOption(options, answer) {
    const pick = answer.trim().toLowerCase();
    const byNumber = new RegExp(`^[1-${options.length}]$`).test(pick) ? options[Number(pick) - 1] : undefined;
    return byNumber ?? (options.includes(pick) ? pick : undefined);
}
async function readPipedLines() {
    input.setEncoding('utf8');
    let text = '';
    for await (const chunk of input)
        text += chunk;
    return text.split(/\r?\n/);
}
async function askLive(rl, title, options) {
    console.log(title + ':');
    options.forEach((name, i) => console.log(`  ${i + 1}) ${name}`));
    for (;;) {
        const answer = await new Promise((resolve) => {
            const onClose = () => resolve(null);
            rl.once('close', onClose);
            rl.question(`${title.toLowerCase()} [1-${options.length} or name]: `, (line) => {
                rl.removeListener('close', onClose);
                resolve(line);
            });
        });
        if (answer === null)
            return null;
        const found = pickOption(options, answer);
        if (found !== undefined)
            return found;
        console.log(`pick 1-${options.length} or a name`);
    }
}
async function init(args) {
    const force = args.includes('--force');
    const backup = args.includes('--no-backup') === false;
    let dirArg;
    let framework;
    let render;
    let want;
    for (const arg of args) {
        if (want === 'framework') {
            want = undefined;
            if (FRAMEWORKS.includes(arg) === false) {
                console.error('yuc-i18n: --framework takes next, nuxt, react or vue');
                return 1;
            }
            framework = arg;
        }
        else if (want === 'render') {
            want = undefined;
            if (arg !== 'server' && arg !== 'static') {
                console.error('yuc-i18n: --render takes server or static');
                return 1;
            }
            render = arg;
        }
        else if (arg === '--framework') {
            want = 'framework';
        }
        else if (arg === '--render') {
            want = 'render';
        }
        else if (arg === '--force' || arg === '--no-backup') {
            continue;
        }
        else if (arg.startsWith('-')) {
            console.error('yuc-i18n: unknown option ' + arg);
            return 1;
        }
        else if (dirArg !== undefined) {
            console.error('yuc-i18n: init takes at most one directory');
            return 1;
        }
        else {
            dirArg = arg;
        }
    }
    if (want !== undefined) {
        console.error('yuc-i18n: --' + want + ' needs a value');
        return 1;
    }
    if (framework === undefined || ((framework === 'next' || framework === 'nuxt') && render === undefined)) {
        if (input.isTTY === true) {
            const rl = createInterface({ input, output });
            try {
                if (framework === undefined) {
                    const picked = await askLive(rl, 'Choose a framework', [...FRAMEWORKS]);
                    if (picked === null) {
                        console.error('yuc-i18n: init needs --framework <next|nuxt|react|vue>');
                        return 1;
                    }
                    framework = picked;
                }
                if ((framework === 'next' || framework === 'nuxt') && render === undefined) {
                    const picked = await askLive(rl, 'Server or static export', ['server', 'static']);
                    if (picked === null) {
                        console.error('yuc-i18n: ' + framework + ' needs --render <server|static>');
                        return 1;
                    }
                    render = picked;
                }
            }
            finally {
                rl.close();
            }
        }
        else {
            const piped = await readPipedLines();
            let at = 0;
            const nextLine = () => (at < piped.length ? piped[at++] : undefined);
            if (framework === undefined) {
                const line = nextLine();
                const found = line === undefined ? undefined : pickOption([...FRAMEWORKS], line);
                if (found === undefined) {
                    console.error('yuc-i18n: init needs --framework <next|nuxt|react|vue>');
                    return 1;
                }
                framework = found;
            }
            if ((framework === 'next' || framework === 'nuxt') && render === undefined) {
                const line = nextLine();
                const found = line === undefined ? undefined : pickOption(['server', 'static'], line);
                if (found === undefined) {
                    console.error('yuc-i18n: ' + framework + ' needs --render <server|static>');
                    return 1;
                }
                render = found;
            }
        }
    }
    if (render !== undefined && framework !== 'next' && framework !== 'nuxt') {
        console.error('yuc-i18n: --render is only for next and nuxt');
        return 1;
    }
    const dir = resolve(dirArg ?? (isNuxtAppLayout() ? join('app', 'i18n') : isSrcLayout() ? join('src', 'i18n') : 'i18n'));
    console.log('scaffolding for ' + framework + (render === undefined ? '' : ' (' + render + ')'));
    const plans = [
        { file: join(dir, '.gitignore'), content: GITIGNORE, keep: true },
        { file: join(dir, 'config.ts'), content: CONFIG_TS },
        { file: join(dir, 'index.ts'), content: indexTs(framework) },
        { file: join(dir, 'README.md'), content: readmeMd(framework, 'en', render) },
        { file: join(dir, 'README_zh.md'), content: readmeMd(framework, 'zh', render) },
        { file: join(dir, 'CONFIG.md'), content: configGuideMd(framework, render, 'en') },
        { file: join(dir, 'CONFIG_zh.md'), content: configGuideMd(framework, render, 'zh') },
        { file: join(dir, 'dictionaries', 'en.json'), content: EMPTY_DICT },
        { file: join(dir, 'dictionaries', 'zh.json'), content: EMPTY_DICT },
    ];
    if (framework === 'nuxt') {
        plans.push({ file: join(dir, 'head.ts'), content: HEAD_TS });
        plans.push({
            file: resolve(isNuxtAppLayout() ? join('app', 'plugins', 'i18n.ts') : join('plugins', 'i18n.ts')),
            content: NUXT_PLUGIN,
            keep: true,
        });
    }
    const willWrite = plans.some((plan) => {
        if (existsSync(plan.file) === false)
            return true;
        if (plan.file.endsWith('.json') || plan.keep === true)
            return false;
        return force;
    });
    if (backup && willWrite && existsSync(dir))
        console.log('backup ' + backupExisting(dir));
    for (const plan of plans) {
        const shown = relative(process.cwd(), plan.file);
        if (existsSync(plan.file)) {
            if (plan.file.endsWith('.json') || plan.keep === true) {
                console.log('skip ' + shown + ' (exists; your content is kept)');
                continue;
            }
            if (force === false) {
                console.log('skip ' + shown + ' (exists; pass --force to overwrite)');
                continue;
            }
        }
        mkdirSync(dirname(plan.file), { recursive: true });
        writeFileSync(plan.file, plan.content);
        console.log('wrote ' + shown);
    }
    return 0;
}
function loadDictionaries(dir, defaultLocale) {
    const root = resolve(dir ?? autoDir());
    const nested = join(root, 'dictionaries');
    const dictDir = existsSync(nested) ? nested : root;
    const shown = relative(process.cwd(), dictDir);
    let files;
    try {
        files = readdirSync(dictDir).filter((name) => name.endsWith('.json')).sort();
    }
    catch {
        console.error('yuc-i18n: cannot read ' + shown);
        return null;
    }
    if (files.length === 0) {
        console.error('yuc-i18n: no dictionaries in ' + shown);
        return null;
    }
    const locales = files.map((file) => file.slice(0, -'.json'.length));
    const fallback = defaultLocale ?? (locales.includes('en') ? 'en' : locales[0]);
    if (locales.includes(fallback) === false) {
        console.error('yuc-i18n: no ' + fallback + '.json in ' + shown);
        return null;
    }
    const dictionaries = new Map();
    for (const locale of locales) {
        let parsed;
        try {
            parsed = JSON.parse(readFileSync(join(dictDir, locale + '.json'), 'utf8'));
        }
        catch {
            console.error('yuc-i18n: ' + locale + '.json is not valid JSON');
            return null;
        }
        if (isMessageTree(parsed) === false) {
            console.error('yuc-i18n: ' + locale + '.json is not a dictionary of strings');
            return null;
        }
        dictionaries.set(locale, parsed);
    }
    return { dictDir, locales, fallback, dictionaries };
}
function percent(value) {
    return String(Number(value.toFixed(1)));
}
function check(args) {
    let dir;
    let defaultLocale;
    let wantValue = false;
    for (const arg of args) {
        if (wantValue) {
            wantValue = false;
            if (arg.startsWith('-')) {
                console.error('yuc-i18n: --default needs a locale');
                return 1;
            }
            defaultLocale = arg;
        }
        else if (arg === '--default') {
            wantValue = true;
        }
        else if (arg.startsWith('-')) {
            console.error('yuc-i18n: unknown option ' + arg);
            return 1;
        }
        else if (dir !== undefined) {
            console.error('yuc-i18n: check takes at most one directory');
            return 1;
        }
        else {
            dir = arg;
        }
    }
    if (wantValue) {
        console.error('yuc-i18n: --default needs a locale');
        return 1;
    }
    const loaded = loadDictionaries(dir, defaultLocale);
    if (loaded === null)
        return 1;
    const { locales, fallback, dictionaries } = loaded;
    const reference = dictionaries.get(fallback);
    const total = flattenKeys(reference).length;
    let problems = 0;
    let missingTotal = 0;
    for (const locale of locales) {
        if (locale === fallback)
            continue;
        const target = dictionaries.get(locale);
        const missing = missingKeysIn(reference, target);
        const surplus = missingKeysIn(target, reference);
        const drift = placeholderMismatches(reference, target);
        if (missing.length === 0 && surplus.length === 0 && drift.length === 0)
            continue;
        problems++;
        missingTotal += missing.length;
        const coverage = total === 0 ? '' : `, ${percent(((total - missing.length) / total) * 100)}% translated`;
        console.log(fallback + ' -> ' + locale + ': ' + missing.length + ' missing, ' + surplus.length + ' surplus, ' + drift.length + ' placeholder drift' + coverage);
        for (const key of missing)
            console.log('  missing: ' + key);
        for (const key of surplus)
            console.log('  surplus: ' + key);
        for (const { key, missing: gone, surplus: extra } of drift) {
            console.log('  drift: ' + key + ' (missing ' + (gone.join(', ') || '-') + '; surplus ' + (extra.join(', ') || '-') + ')');
        }
    }
    const compared = locales.length - 1;
    const overall = compared === 0 || total === 0
        ? ''
        : ` (${percent(((total * compared - missingTotal) / (total * compared)) * 100)}% translated)`;
    if (problems > 0) {
        console.log('check failed: ' + problems + ' locale(s) differ from ' + fallback + overall);
        return 1;
    }
    console.log('check ok: ' + locales.length + ' locale(s), all keys match ' + fallback + overall);
    return 0;
}
function fillMissing(reference, target) {
    const filled = [];
    const visit = (ref, tgt, path) => {
        for (const key of Object.keys(ref)) {
            const full = path ? `${path}.${key}` : key;
            if (!hasOwn(tgt, key)) {
                ;
                tgt[key] = JSON.parse(JSON.stringify(ref[key]));
                filled.push(full);
                continue;
            }
            const expected = ref[key];
            const actual = tgt[key];
            if (typeof expected === 'object' && typeof actual === 'object') {
                visit(expected, actual, full);
            }
        }
    };
    visit(reference, target, '');
    return filled;
}
function detectIndent(text) {
    const match = /\n([ \t]+)\S/.exec(text);
    return match === null ? '  ' : match[1];
}
function sync(args) {
    let dir;
    let defaultLocale;
    let wantValue = false;
    let write = false;
    for (const arg of args) {
        if (wantValue) {
            wantValue = false;
            if (arg.startsWith('-')) {
                console.error('yuc-i18n: --default needs a locale');
                return 1;
            }
            defaultLocale = arg;
        }
        else if (arg === '--default') {
            wantValue = true;
        }
        else if (arg === '--write') {
            write = true;
        }
        else if (arg.startsWith('-')) {
            console.error('yuc-i18n: unknown option ' + arg);
            return 1;
        }
        else if (dir !== undefined) {
            console.error('yuc-i18n: sync takes at most one directory');
            return 1;
        }
        else {
            dir = arg;
        }
    }
    if (wantValue) {
        console.error('yuc-i18n: --default needs a locale');
        return 1;
    }
    const loaded = loadDictionaries(dir, defaultLocale);
    if (loaded === null)
        return 1;
    const { dictDir, locales, fallback, dictionaries } = loaded;
    const reference = dictionaries.get(fallback);
    let filledTotal = 0;
    for (const locale of locales) {
        if (locale === fallback)
            continue;
        const target = dictionaries.get(locale);
        const filled = fillMissing(reference, target);
        if (filled.length === 0)
            continue;
        filledTotal += filled.length;
        if (write) {
            const file = join(dictDir, locale + '.json');
            writeFileSync(file, JSON.stringify(target, null, detectIndent(readFileSync(file, 'utf8'))) + '\n');
        }
        console.log(locale +
            (write ? ': filled ' : ': would fill ') +
            filled.length +
            ' keys from ' +
            fallback +
            ' (' +
            filled.join(', ') +
            ')');
    }
    if (filledTotal === 0) {
        console.log('sync ok: ' + locales.length + ' locale(s), nothing to fill');
        return 0;
    }
    console.log(write ? 'sync ok: filled ' + filledTotal + ' keys' : 'pass --write to apply');
    return 0;
}
function pseudo(args) {
    let dir;
    let defaultLocale;
    let locale = 'qps-ploc';
    let wantDefault = false;
    let wantLocale = false;
    let write = false;
    let force = false;
    for (const arg of args) {
        if (wantDefault) {
            wantDefault = false;
            if (arg.startsWith('-')) {
                console.error('yuc-i18n: --default needs a locale');
                return 1;
            }
            defaultLocale = arg;
        }
        else if (wantLocale) {
            wantLocale = false;
            if (arg.startsWith('-')) {
                console.error('yuc-i18n: --locale needs a code');
                return 1;
            }
            locale = arg;
        }
        else if (arg === '--default') {
            wantDefault = true;
        }
        else if (arg === '--locale') {
            wantLocale = true;
        }
        else if (arg === '--write') {
            write = true;
        }
        else if (arg === '--force') {
            force = true;
        }
        else if (arg.startsWith('-')) {
            console.error('yuc-i18n: unknown option ' + arg);
            return 1;
        }
        else if (dir !== undefined) {
            console.error('yuc-i18n: pseudo takes at most one directory');
            return 1;
        }
        else {
            dir = arg;
        }
    }
    if (wantDefault) {
        console.error('yuc-i18n: --default needs a locale');
        return 1;
    }
    if (wantLocale) {
        console.error('yuc-i18n: --locale needs a code');
        return 1;
    }
    if (/^[A-Za-z0-9_-]+$/.test(locale) === false) {
        console.error('yuc-i18n: --locale takes a plain code like qps-ploc');
        return 1;
    }
    const loaded = loadDictionaries(dir, defaultLocale);
    if (loaded === null)
        return 1;
    const { dictDir, fallback, dictionaries } = loaded;
    const reference = dictionaries.get(fallback);
    const keys = flattenKeys(reference).length;
    const file = join(dictDir, locale + '.json');
    const shown = relative(process.cwd(), file);
    if (write && existsSync(file) && force === false) {
        console.log('skip ' + shown + ' (exists; pass --force to overwrite)');
        return 0;
    }
    if (write === false) {
        console.log('would write ' + shown + ' (' + keys + ' keys from ' + fallback + ')');
        console.log('pass --write to apply');
        return 0;
    }
    writeFileSync(file, JSON.stringify(pseudoLocalize(reference), null, 2) + '\n');
    console.log('wrote ' + shown + ' (' + keys + ' keys from ' + fallback + ')');
    return 0;
}
const KEY_EXTENSIONS = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.vue']);
const KEY_SKIP_DIRS = new Set(['node_modules', 'dist', '.git', '.next', '.nuxt', 'coverage', 'build', '.backup']);
function sourceFiles(root) {
    const out = [];
    const visit = (dir) => {
        let entries;
        try {
            entries = readdirSync(dir, { withFileTypes: true });
        }
        catch {
            return;
        }
        for (const entry of entries) {
            const full = join(dir, entry.name);
            if (entry.isDirectory()) {
                if (KEY_SKIP_DIRS.has(entry.name) === false)
                    visit(full);
            }
            else if (entry.isFile()) {
                if (KEY_EXTENSIONS.has(extname(entry.name)) &&
                    /\.test\.|\.spec\.|\.d\.ts$/.test(entry.name) === false) {
                    out.push(full);
                }
            }
        }
    };
    visit(root);
    return out.sort();
}
function fileRefs(text) {
    const namespaces = [];
    const declare = (name) => {
        if (namespaces.includes(name) === false)
            namespaces.push(name);
    };
    for (const match of text.matchAll(/useTrans(?:lations)?\s*\(\s*[^,()]+,\s*['"]([^'"]+)['"]/g)) {
        declare(match[1]);
    }
    for (const match of text.matchAll(/namespace\s*=\s*\{?\s*['"]([^'"}]+)['"]/g)) {
        declare(match[1]);
    }
    const refs = [];
    for (const match of text.matchAll(/(?:^|[^\w.])t\s*\(\s*['"`]([^'"`$]+)['"`]/g)) {
        refs.push({ key: match[1], absolute: false });
    }
    for (const match of text.matchAll(/\.t\s*\(\s*['"`]([^'"`$]+)['"`]/g)) {
        refs.push({ key: match[1], absolute: true });
    }
    if (/<\s*\w*Trans[\s>]/.test(text)) {
        for (const match of text.matchAll(/\bid\s*=\s*['"]([^'"]*\.[^'"]*)['"]/g)) {
            refs.push({ key: match[1], absolute: false });
        }
    }
    return { namespaces, refs };
}
function keys(args) {
    let dir;
    let defaultLocale;
    let source = 'src';
    let wantDefault = false;
    let wantSource = false;
    for (const arg of args) {
        if (wantDefault) {
            wantDefault = false;
            if (arg.startsWith('-')) {
                console.error('yuc-i18n: --default needs a locale');
                return 1;
            }
            defaultLocale = arg;
        }
        else if (wantSource) {
            wantSource = false;
            if (arg.startsWith('-')) {
                console.error('yuc-i18n: --source needs a directory');
                return 1;
            }
            source = arg;
        }
        else if (arg === '--default') {
            wantDefault = true;
        }
        else if (arg === '--source') {
            wantSource = true;
        }
        else if (arg.startsWith('-')) {
            console.error('yuc-i18n: unknown option ' + arg);
            return 1;
        }
        else if (dir !== undefined) {
            console.error('yuc-i18n: keys takes at most one directory');
            return 1;
        }
        else {
            dir = arg;
        }
    }
    if (wantDefault) {
        console.error('yuc-i18n: --default needs a locale');
        return 1;
    }
    if (wantSource) {
        console.error('yuc-i18n: --source needs a directory');
        return 1;
    }
    const loaded = loadDictionaries(dir, defaultLocale);
    if (loaded === null)
        return 1;
    const { fallback, dictionaries } = loaded;
    const reference = dictionaries.get(fallback);
    const known = new Set(flattenKeys(reference));
    const sourceRoot = resolve(source);
    if (existsSync(sourceRoot) === false) {
        console.error('yuc-i18n: no source directory at ' + source + '; pass --source <dir>');
        return 1;
    }
    const missing = new Map();
    const used = new Set();
    let total = 0;
    for (const file of sourceFiles(sourceRoot)) {
        let text;
        try {
            text = readFileSync(file, 'utf8');
        }
        catch {
            continue;
        }
        const { namespaces, refs } = fileRefs(text);
        const where = relative(process.cwd(), file);
        for (const ref of refs) {
            total++;
            if (known.has(ref.key)) {
                used.add(ref.key);
                continue;
            }
            const hit = ref.absolute === false
                ? namespaces.find((ns) => known.has(ns + '.' + ref.key))
                : undefined;
            if (hit !== undefined) {
                used.add(hit + '.' + ref.key);
                continue;
            }
            const shown = namespaces.length === 1 && ref.absolute === false ? namespaces[0] + '.' + ref.key : ref.key;
            if (missing.has(shown) === false)
                missing.set(shown, where);
        }
    }
    const unused = [...known].filter((key) => used.has(key) === false).sort();
    for (const [key, where] of missing)
        console.log('  missing: ' + key + ' (' + where + ')');
    for (const key of unused)
        console.log('  unused: ' + key);
    if (missing.size > 0) {
        console.log('keys failed: ' + missing.size + ' referenced key(s) missing from ' + fallback + ', ' + unused.length + ' unused');
        return 1;
    }
    console.log('keys ok: ' + total + ' reference(s), ' + used.size + ' of ' + known.size + ' ' + fallback + ' key(s) used, ' + unused.length + ' unused');
    return 0;
}
function version() {
    try {
        const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
        console.log(typeof pkg.version === 'string' ? pkg.version : 'unknown');
    }
    catch {
        console.log('unknown');
    }
    return 0;
}
export async function main(argv) {
    const command = argv[2];
    if (command === 'init')
        return init(argv.slice(3));
    if (command === 'check')
        return check(argv.slice(3));
    if (command === 'sync')
        return sync(argv.slice(3));
    if (command === 'pseudo')
        return pseudo(argv.slice(3));
    if (command === 'keys')
        return keys(argv.slice(3));
    if (command === '--version')
        return version();
    if (command === '-V')
        return version();
    console.log(usage());
    if (command === undefined)
        return 0;
    if (command === '--help')
        return 0;
    if (command === '-h')
        return 0;
    return 1;
}
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
    main(process.argv).then((code) => {
        process.exitCode = code;
    });
}
