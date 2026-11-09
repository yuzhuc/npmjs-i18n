# @yuzhuc/i18n

一个核心、多个入口的 i18n 包：**编译期类型安全，运行期零依赖**。

- `key` 和 `values` 都从字典推导，写错名字、漏传占位符都编译不过
- 消息支持插值、内联复数、ICU（plural / select / selectordinal / number / date / time / 样式参数）
- 路由协商、重定向、cookie 偏好、SEO（hreflang / sitemap / robots / JSON-LD）都在包里
- 渲染模式齐全：SSG / ISR / PPR / SSR / CSR，React、Next、Vue 3、Nuxt 3 都有对应封装

## 入口

| 入口 | 职责 |
| --- | --- |
| `@yuzhuc/i18n` | `defineI18n`、`t()`、locale 工具、消息校验 |
| `@yuzhuc/i18n/render` | 各渲染模式：`createSsgPlan` / `createIsrPlan` / `createPprPlan` / `createRenderPlan` / `createLocaleStore` |
| `@yuzhuc/i18n/ssr` | 请求级隔离 `createI18nRuntime`（Node，依赖 `node:async_hooks`） |
| `@yuzhuc/i18n/next` | `getI18n` / `getI18nLocale` / `i18nStaticParams` / `localeMetadata` |
| `@yuzhuc/i18n/react` | `I18nProvider`、`useTranslations`、`useFormatter`、`useTrans` |
| `@yuzhuc/i18n/vue` | Vue 3 插件、`useI18n` / `useTranslations` / `useFormatter` / `<Trans>` |
| `@yuzhuc/i18n/nuxt` | Nuxt 插件工厂、请求头 / cookie 协商 |
| `@yuzhuc/i18n/routing` | 语言协商、重定向计划、语言切换路径、cookie |
| `@yuzhuc/i18n/format` | 日期 / 时间 / 数字 / 列表 / 时长 / 语言名 |
| `@yuzhuc/i18n/seo` | hreflang、sitemap、robots、Open Graph、JSON-LD |
| `@yuzhuc/i18n/head` | 直接喂给 `useHead()` 的 title / meta / link / script（Vue、Nuxt） |
| `@yuzhuc/i18n/trans` | React 的 `<Trans>` 富文本组件 |

`react` 和 `vue` 都是**可选 peer**：只做服务端或只做路由，不必安装。

## 快速开始

### 1. 定义字典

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

`defineI18n` 会做三件事：校验 `defaultLocale` 在 `locales` 里、每个语言都有字典、**所有语言的 key 集合与默认语言完全一致**（编译期报错）。运行期还会**深冻结**字典——包内所有缓存都以"词典不变"为前提。

### 2. 布局与 Provider

```tsx
// app/[locale]/layout.tsx
import { getI18n, i18nStaticParams } from '@yuzhuc/i18n/next'
import { I18nProvider } from '@yuzhuc/i18n/react'
import { getLocaleDirection } from '@yuzhuc/i18n'
import { i18n } from '@/i18n'

export const generateStaticParams = i18nStaticParams(i18n)

export default async function LocaleLayout({ children, params }) {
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

服务端和客户端必须用**同一个来源**构造 Provider，否则预渲染 HTML 和客户端不一致。

### 3. 使用

```tsx
// 服务端组件
const { t } = await getI18n(params, i18n)
t('home.title')

// 客户端组件
const t = useTranslations(i18n)          // 全路径 key
const t = useTranslations(i18n, 'home')  // 命名空间相对 key
```

## 类型安全

```ts
// key 来自默认语言的字典
t('home.titel')                 // error — 没有这个 key
t('home')                       // error — 命名空间不是消息

// values 来自消息里的占位符
en: { greeting: 'Hi {name}' }
t('greeting', { name: 'Ada' })  // ok
t('greeting')                   // error — 有占位符，values 必填
t('greeting', {})               // error — name 必填
t('greeting', { nome: 'Ada' })  // error — 没有这个占位符
t('greeting', { name: true })   // error — 只能是 string | number | Date
```

`{count}` 永远是可选键：复数数量既能走 `values.count`，也能走 `options.count`。没有占位符的消息退到宽松的 `Record<string, string | number | Date>`。

分支里的占位符同样算数：`'{count, plural, one {{name} 回复了} other {#}}'` 也要求 `values.name`。

`getMessages()` / `useDictionary(i18n)` 返回 `Widen<字典>`：key 结构保留，叶子是 `string` 而不是默认语言的字面量。

## 消息语法

```ts
// 插值
'Hi {name}'

// 内联复数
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

- 复数规则来自 `Intl.PluralRules`，CLDR 覆盖的语言都对
- 撇号按 ICU 的 `DOUBLE_OPTIONAL` 规则处理：`it's`、`l'article` 是普通文本，`'{'` / `'#'` 才转义
- 消息写得再坏也只降级成字面文本，不会在渲染时抛错

格式化参数：

```ts
t('posted', { d: date }, { timeZone: 'UTC', locale: 'en-US' })
```

**时区必须传**：服务端按宿主机时区、浏览器按访客时区格式化，同一个时间戳跨零点会渲染成两个日期。

## 开发期校验

```ts
if (process.env.NODE_ENV === 'development') i18n.checkMessages()
// [i18n] Missing keys in "zh": site.title
// [i18n] "home.greeting" in "zh" does not match "en": missing {name}
```

也可以单独取：

```ts
i18n.missingKeys('zh')        // 少了哪些 key
i18n.surplusKeys('zh')        // 多了哪些 key
i18n.placeholderReport('zh')  // 占位符不一致的条目
i18n.hasKey('zh', 'home.title')
```

## 路由与语言协商

```ts
// proxy.ts（Next.js）
import { createLocaleMiddleware } from '@yuzhuc/i18n/next'

export const proxy = createLocaleMiddleware(i18n, { landingPath: '/dashboard' })
```

一次处理四种情况：重复前缀收敛（`/en/zh/home` → `/zh/home`）、前缀大小写纠正（`/EN` → `/en`）、已有前缀放行、没有前缀按 `Accept-Language` 补。`/_next`、`/api` 和带扩展名的路径包内已跳过（`ignore` 可覆盖），**不需要 `config.matcher`**——Next 16 里带 `.*\..*` 的嵌套 matcher 会悄无声息地只剩 `/` 能命中。

要自己决定重定向时仍可直接用 `planLocaleRedirect`（`@yuzhuc/i18n/routing`），上面的函数只是把它的结果包成 `Response`。

**内置匹配器没有 CLDR 表**：`Accept-Language: zh-TW` 在声明 `['zh-Hans','zh-Hant']` 时会落到第一个 `zh-*`。声明带区域或脚本时，务必传 `match`。

存住访客的选择：

```ts
import { LOCALE_COOKIE, readLocaleCookie, writeLocaleCookie } from '@yuzhuc/i18n/routing'

readLocaleCookie(request.headers.get('cookie'))  // 'zh' | null
writeLocaleCookie('zh')                          // 客户端调用，写回 cookie
```

语言切换链接：

```ts
switchLocalePath(i18n, '/en/settings', 'zh')   // '/zh/settings'
switchLocalePath(i18n, '/', 'zh')              // '/zh'
```

### 简体与繁体

**声明的 locale code 必须和 URL 段完全一致**，否则前缀不被识别，会变成 `/en/zh-TW/...`。

推荐 `zh`（简体）+ `zh-Hant`（繁体）：URL 短（`/zh`、`/zh-Hant`），`hreflang` 输出 `zh` + `zh-Hant`，浏览器标签交给 CLDR 匹配器：

| 浏览器 | 内置匹配器 | 传 `match` |
| --- | --- | --- |
| zh-CN | zh | zh |
| zh-TW | zh ❌ | zh-Hant |
| zh-HK | zh ❌ | zh-Hant |

Open Graph 需要 `zh_CN`/`zh_TW`，脚本标签推不出来，要自己映射：

```ts
export const ogLocaleMap = { zh: 'zh_CN', 'zh-Hant': 'zh_TW' }
```

## 渲染模式

所有模式在 `/render` 里，共用一份实现：

```ts
import {
  createSsgPlan, createIsrPlan, isrLocale, createPprPlan,
  createRenderPlan, createLocaleStore,
  localeParams, localeRoutes, staticLocale,
} from '@yuzhuc/i18n/render'

const plan = createSsgPlan(i18n, { paths: ['/', '/about'], landingPath: '/dashboard' })
plan.params          // [{ locale: 'en' }, { locale: 'zh' }]  → generateStaticParams
plan.routes          // ['/en/dashboard', '/en/about', …]      → 预渲染列表
plan.dynamicParams   // false                                  → Next 的 dynamicParams
plan.resolveLocale('fr')  // null —— 没构建过的前缀
```

| 模式 | 预渲染 | `dynamicParams` | 未知语言 |
| --- | --- | --- | --- |
| `ssg` | 是 | `false` | `null`（应 404） |
| `isr` | 是 | `true` | 用 `isrLocale` 判断后 `notFound()` |
| `ppr` | 是（外壳） | `false` | `null` |
| `ssr` | 否 | `false` | 回落到默认语言 |
| `csr` | 否 | `false` | 回落到默认语言 |

**ISR 的坑**：`resolveLocale` 会回落默认语言，被缓存后就是"法语 URL 下挂着英文内容"。所以：

```ts
const locale = isrLocale(i18n, params.locale)
if (locale === null) notFound()
```

CSR：

```ts
const store = createLocaleStore(i18n)   // 读 cookie，没有就用默认语言
store.setLocale('zh')                    // 写回 cookie 并通知订阅者
store.subscribe(fn)                      // 配 useSyncExternalStore / shallowRef
```

SSR 的请求级隔离单独在 `/ssr`（`createI18nRuntime`），因为它依赖 `node:async_hooks`，不能进浏览器包。

## 框架适配

### React / Next.js

```tsx
const t = useTranslations(i18n, 'home')
const fmt = useFormatter({ timeZone: 'UTC' })
<Trans t={t} id="intro" components={{ b: <strong />, link: <a href="/x" /> }} />
```

`generateMetadata` 一次写完：

```ts
export async function generateMetadata({ params }) {
  return localeMetadata(i18n, params, {
    path: '/dashboard',
    baseUrl,
    siteName: 'My Site',
    strict: true,            // ISR：未声明的 locale 直接返回空元数据
    build: ({ t }) => ({ title: t('site.title'), description: t('site.description') }),
  })
}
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


接 vue-router 时把 `router` 传进去：无前缀的路径按 cookie → 浏览器语言补前缀，`/[locale]/…` 导航时同步当前语言。

```ts
createApp(App)
  .use(createI18nPlugin(i18n, { router, param: 'locale', landingPath: '/dashboard' }))
  .mount('#app')
```

React 的纯 CSR 场景用 `createLocaleStore` + `useLocaleStore`，不依赖任何路由：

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

服务端按 **cookie → `Accept-Language` → 默认语言** 取，三种 header 位置都认（`event.headers`、`event.node.req.headers`、`event.web.request.headers`）。包不 import `nuxt`，所以插件工厂自己接收 `nuxtApp`。

服务端重定向不用自己写：

```ts
// server/middleware/i18n.ts
import { createLocaleServerMiddleware } from '@yuzhuc/i18n/nuxt'
import { i18n, landingPath } from '~/i18n'

export default createLocaleServerMiddleware(i18n, { landingPath })
```

自带：已带语言的路径放行、`/en/zh/home` 收敛、前缀大小写纠正、补前缀、`Vary: Accept-Language`，并跳过 `/_nuxt`、`/__nuxt`、`/api` 和带扩展名的路径（可用 `ignore` 覆盖）。默认 `307`，需要 CDN 缓存就传 `status: 308`。依赖 `event.node.res`，Nitro 在每个运行时都会提供（包括 Cloudflare 这种 web-only 运行时）。

页面 head 也一次生成：

```ts
import { localeHead } from '@yuzhuc/i18n/head'
useHead(localeHead(i18n, {
  locale: locale.value, path: '/home', baseUrl, siteName: 'My Site',
  title: t('site.title.home'), description: t('site.description.home'),
  image: { url: '/og.png', width: 1200, height: 630, alt: 'My Site' },
  website: {},      // 附带 WebSite JSON-LD
}))
```

返回 `{ htmlAttrs, title, meta, link, script }`，就是 `useHead()` 的对象形式；不 import 任何 head 库，纯数据。`noIndex: true` 出 `robots` meta，`jsonLd: [...]` 追加结构化数据。

## 格式化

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

非法日期（`new Date('nope')`）返回空字符串而不是抛 `RangeError`。

## SEO

```ts
import {
  generateAlternates, generateSitemap, generateRobots,
  buildPageMetadata, generateWebsiteJsonLd, serializeJsonLd,
  getBaseUrl, getMetadataBase, getOgLocale,
} from '@yuzhuc/i18n/seo'

generateAlternates(i18n, '/home', { baseUrl, locale: 'zh' })
// { canonical: '…/zh/home', languages: { en: …, zh: …, 'x-default': … } }

generateSitemap(i18n, [{ path: '/', changeFrequency: 'monthly' }], { baseUrl })
generateRobots({ baseUrl })
```

需要把 hreflang 写成 `zh-Hans` 而不是声明的 `zh` 时，传 `hreflangMap`：

```ts
generateAlternates(i18n, '/home', { baseUrl, hreflangMap: { zh: 'zh-Hans' } })
```

`getBaseUrl()` 不传参时读 `NEXT_PUBLIC_SITE_DOMAIN`，但 **Next.js 只在应用源码里内联 `NEXT_PUBLIC_*`**，静态渲染时请在 app 侧读一次再传进来。

## 构建与发布

```
npm run build            # 双产物 + 压缩（esbuild），dist 即发布形态
npm run build:readable   # 带注释的 tsc 产物，调试用
npm test                 # 215 个测试：行为 + 类型 + ESM/CJS 一致性
npm run typecheck        # 类型测试（types/）
npm run bench            # 渲染热路径基准
```

- ESM + CJS 双产物，`exports` 按 `import` / `require` 各指一套；`dist/cjs/react.js` 的 `'use client'` 由 `scripts/stamp.mjs` 钉回第一行
- 压缩只去掉注释、空白和局部变量名——**不是加密**：发出去的 JS 必须能被同行的运行时读懂。`.d.ts` 的注释也会剥掉，类型签名保留
- `.github/workflows/build.yml`：手动触发，跑完测试后 `npm pack` 并把 `.tgz` 挂到 Release
- `.github/workflows/deploy-branch.yml`：push `main` 时把压缩产物发布到 `build` 分支，可直接 `npm i github:yuzhuc/npmjs-i18n#build`

## 已知边界

- **没有按 namespace 拆包 / 懒加载**：字典整份进 bundle，规模大了需要单独立项
- **没有 CLI**：提取 key、查未用 key 要跑起应用用 `checkMessages()`
- `/render` 只算参数和 URL，不执行渲染
- Vue 的 `<Trans>` 用 `components` prop 而不是 slots（为了和 React 版本同形）
- 包内缓存假设字典不可变——`defineI18n` 通过深冻结把这个假设变成硬约束

## 迁移对照

| 手写实现 | 本包 |
| --- | --- |
| `locales` / `defaultLocale` / `localeNames` | `defineI18n({ locales, defaultLocale, displayNames })` |
| `createTranslator` / `getDictionary` | `i18n.createTranslator(locale)` / `i18n.getMessages(locale)` |
| `Record<Locale, Dictionary>` 类型校验 | `defineI18n` 内置 key 集合校验 |
| dev 缺键 `console.warn` | `i18n.checkMessages()` |
| `handlePlural` | `selectPluralForm(text, count, locale)` 或 `t(key, { count })` |
| `deepCompareKeys` / `getNestedValue` / `interpolate` | 同名别名 |
| `getTextDirection` / `isRTL` / `rtlLocales` | 同名 |
| `getTranslation(params)` | `getI18n(params, i18n, { param })` |
| `generateLocaleStaticParams` | `i18nStaticParams(i18n, { param })` |
| `generateAlternates` / `getOgLocale` | 同名，在 `/seo` |
