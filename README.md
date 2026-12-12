# @yuzhuc/i18n

[English](./README.en.md)

一个核心、多个入口的 i18n 包：**编译期类型安全，运行期零依赖**。

- `key` 和 `values` 都从字典推导，写错名字、漏传占位符都编译不过
- 消息支持插值、内联复数、ICU（plural / select / selectordinal / number / date / time / 样式参数）
- 路由协商、重定向、cookie 偏好、SEO（hreflang / sitemap / robots / JSON-LD）都在包里
- 渲染模式齐全：SSG / ISR / PPR / SSR / CSR，React、Next、Vue 3、Nuxt 3 都有对应封装

JSON 字典只校验 `key` 不校验占位符；换成 `.ts` 字典 + `as const` 可在编译期校验占位符。

```sh
npm i @yuzhuc/i18n
```

## 入口

| 入口 | 职责 |
| --- | --- |
| `@yuzhuc/i18n` | `defineI18n`、`t()`、locale 工具、消息校验 |
| `@yuzhuc/i18n/render` | 各渲染模式：`createSsgPlan` / `createIsrPlan` / `createPprPlan` / `createRenderPlan` / `createLocaleStore` / `bounceHtml` / `rootRedirectScript` |
| `@yuzhuc/i18n/ssr` | 请求级隔离 `createI18nRuntime`（Node，依赖 `node:async_hooks`） |
| `@yuzhuc/i18n/next` | `getI18n` / `getI18nLocale` / `i18nStaticParams` / `localeMetadata` |
| `@yuzhuc/i18n/react` | `I18nProvider`、`useTranslations`、`useFormatter`、`useTrans` |
| `@yuzhuc/i18n/vue` | Vue 3 插件、`useI18n` / `useTranslations` / `useFormatter` / `<Trans>` |
| `@yuzhuc/i18n/nuxt` | Nuxt 插件工厂、请求头 / cookie 协商 |
| `@yuzhuc/i18n/routing` | 语言协商、重定向计划、语言切换路径、cookie、`resolveClientLocale` |
| `@yuzhuc/i18n/format` | 日期 / 时间 / 数字 / 列表 / 时长 / 语言名 |
| `@yuzhuc/i18n/seo` | hreflang、sitemap、robots、Open Graph、JSON-LD |
| `@yuzhuc/i18n/head` | 直接喂给 `useHead()` 的 title / meta / link / script（Vue、Nuxt） |
| `@yuzhuc/i18n/react-trans` | React 的 `<Trans>` 富文本组件 |

`react` 和 `vue` 都是**可选 peer**：只做服务端或只做路由，不必安装。

## CLI

```sh
npx yuc-i18n init [dir] --framework <next|nuxt|react|vue> [--render <server|static>] [--force]
```

在目标目录（默认 `./i18n`）生成九个框架无关的文件：

```
i18n/
  .gitignore         # 忽略 .backup/ 备份目录
  config.ts          # locales / defaultLocale / displayNames
  index.ts           # defineI18n 接线，export i18n
  README.md          # 布局、导入分组、加语言步骤
  README_zh.md       # 中文版
  CONFIG.md          # 接线指南：建哪些文件、该做/不该做、代码片段
  CONFIG_zh.md       # 中文版
  dictionaries/
    en.json          # 空字典，自己填
    zh.json          # 空字典，自己填
```

已存在的文件默认跳过；`--force` 只覆盖脚手架文件（字典和 .gitignore 永远不覆盖，你的内容不会丢）。覆盖写之前会先把现状拷到 `.backup/<时间戳>/`，`--no-backup` 可跳过这步。生成之后按下面接你用的框架。`init` 用 `--framework <next|nuxt|react|vue>` 指定框架（没给就在终端问，脚本里必须给），Next/Nuxt 再用 `--render <server|static>` 指定服务端还是静态导出（同样可交互问）。框架决定 `index.ts` 里 re-export 哪些 helper，页面只从一个模块 import。不传目录时 `init` 跟着项目布局走：Nuxt 4 的 `app/` 布局进 `app/i18n`，源码在 `src/` 下（Next `src/app`、Vite、Vue）进 `src/i18n`，否则放根 `i18n/`；其它命令默认读已存在的那个。：Nuxt 多写一个 `plugins/i18n.ts`（`app/` 布局写进 `app/plugins/i18n.ts`），负责安装 `i18n` 并在开发期查字典；该文件永不覆盖，`--force` 也跳过。Nuxt 还多一个 `head.ts`（自包含的 `useLocalePageMeta`，已从 `index.ts` re-export）。生成的 `README.md`/`README_zh.md` 按框架出内容：各写各的入口。`CONFIG.md`/`CONFIG_zh.md` 是按框架分的接线指南：建哪些文件、该做/不该做什么，带代码片段。

```sh
npx yuc-i18n check [dir] [--default <locale>]
```

校验字典：逐个语言报缺键、多余键和占位符漂移，有问题就 exit 1，直接放 CI 里。默认跟 `en.json` 比（没有 `en` 就跟第一个文件比），`--default` 可指定。既认 `init` 生成的目录（含 `dictionaries/`），也认直接装着一堆 `.json` 的目录。每行末尾附带该语言的翻译完成度。

```sh
npx yuc-i18n sync [dir] [--default <locale>] [--write]
```

用默认语言的文本回填缺失的键。默认只预览，加 `--write` 才写盘。只增不改：形状不一致的键留给 `check` 和人工处理。

```sh
npx yuc-i18n pseudo [dir] [--default <locale>] [--locale <code>] [--write]
```

生成带重音的伪语言文件（默认 `qps-ploc.json`），用来做截图验收。默认只预览，加 `--write` 才写盘（`--force` 覆盖已有文件）。

```sh
npx yuc-i18n keys [dir] [--source <dir>] [--default <locale>]
```

扫描 `--source`（默认 `src/`）里的 `t('key')` 调用，报告默认字典里缺的 key（exit 1），以及没人引用的字典 key（只警告，exit 0）。假设一个文件只用一个 namespace：`useTranslations(i18n, 'home')` 下的 `t('title')` 会解析成 `home.title`。动态 key、`useTrans` 返回的自定义函数名、不含点的 `<Trans id>` 一律跳过，不猜。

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
import { notFound } from 'next/navigation'
import { getI18n, getI18nLocaleOrNull, i18nStaticParams } from '@yuzhuc/i18n/next'
import { I18nProvider } from '@yuzhuc/i18n/react'
import { getLocaleDirection } from '@yuzhuc/i18n'
import { i18n } from '@/i18n'

export const generateStaticParams = i18nStaticParams(i18n)

export default async function LocaleLayout({ children, params }) {
  // 未知语言直接 404：绝不在外语 URL 下渲染默认语言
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

布局里的 `getI18nLocaleOrNull` 是 ISR 的闸：未知语言直接 404，否则默认语言的内容会被缓存到外语 URL 下（详见渲染模式）。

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

> JSON 字典只保证 `key` 的类型：下面 `values` 的报错示例要 `.ts` 字典 + `as const` 才成立。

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

公开类型用到 `NoInfer`，消费方需要 TypeScript >= 5.4。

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

> `<Trans>` 的 `text` 只做 `{name}` 简单插值；ICU 复数/选择必须走 `t` + `id`。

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

缺 key 上报：`defineI18n({ ..., onMissing: ({ locale, key }) => ... })`，每个 key 在每个 `t()` 上只报一次，`key` 为完整点路径；React 走 `<I18nProvider onMissing={...}>`。

缺 key 兜底：`t('key', values, { defaultValue: '...' })` 在 key 哪儿都没有时渲染默认值（带 `values` 插值）；`onMissing` 照常触发。

伪本地化：`pseudoLocalize(en)` 返回重音字母 + 约 33% 补长的字典副本，占位符、ICU 分支与引文结构不变，可直接渲染验证，截图一眼看出未翻译与截断。

```ts
import { pseudoLocalize } from '@yuzhuc/i18n'
// 每条消息形如 [!! 重音正文 + ~~~ 补长 !!]，占位符与 ICU 分支原样保留
const pseudo = pseudoLocalize(en)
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

`not-found` 页面拿不到路由参数，所以从 URL 里恢复语言（`resolveClientLocale(i18n, location.pathname)` 先读前缀，没有再按 `navigator.languages` 协商）。

默认语言不想带前缀时传 `strategy: 'as-needed'`：未加前缀的按默认语言放行，`/en/…` 摘前缀跳裸路径（`/en` → `/`，有 `landingPath` 则去落地页）。应用自己必须能处理这些裸路径（locale 段可选）；`switchLocalePath` 同传 `strategy` 才会给默认语言生成裸路径；做 SSG 时 plan 同传（`createSsgPlan(i18n, { strategy: 'as-needed' })`），否则预渲染清单里还是带前缀的 URL。

一语一域名时传 `domains`：`en.example.com` 在裸路径下提供英文；访客协商出的语言落在别的域名上时，middleware 先跨域跳转，再由目标域自己的 middleware 收尾补前缀。`localhost`、预览域名等未知 host 直接走路径路由，开发期永远不跳转。SEO（`generateAlternates` / `generateSitemap` / `buildPageMetadata`）同传 `domains`：有域名的语言出绝对地址，没域名的回落 `baseUrl` 前缀：

```ts
const domains = [
  { domain: 'en.example.com', defaultLocale: 'en' },
  { domain: 'zh.example.com', defaultLocale: 'zh' },
]
createLocaleMiddleware(i18n, { domains })
switchDomainUrl(i18n, 'en.example.com', '/home', 'zh', { domains })
// 'https://zh.example.com/zh/home'（语言切换链接，跨域时给绝对地址）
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
  createSsgPlan, createIsrPlan, createPprPlan,
  createRenderPlan, createLocaleStore,
  localeParams, localeRoutes, staticLocale, rootRedirectScript,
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
| `isr` | 是 | `true` | 用 `staticLocale` 判断后 `notFound()` |
| `ppr` | 是（外壳） | `false` | `null` |
| `ssr` | 否 | `false` | 回落到默认语言 |
| `csr` | 否 | `false` | 回落到默认语言 |

**ISR 的坑**：`resolveLocale` 会回落默认语言，被缓存后就是"法语 URL 下挂着英文内容"。所以：

```ts
const locale = staticLocale(i18n, params.locale)
if (locale === null) notFound()
```

Cache Components（`use cache`）下，字典读取要按语言打缓存键，
否则一个语言的缓存会被另一个语言复用：

```ts
import { cacheTag } from 'next/cache'

async function getDictionary(locale: Locale) {
  'use cache'
  cacheTag(`i18n-${locale}`)
  return i18n.getMessages(locale)
}
```

CSR：

```ts
const store = createLocaleStore(i18n)   // 读 cookie，没有就用默认语言
store.setLocale('zh')                    // 写回 cookie 并通知订阅者
store.subscribe(fn)                      // 配 useSyncExternalStore / shallowRef
```

无 cookie 时想按浏览器语言启动就传 `detect: true`（仅客户端生效）：`createLocaleStore(i18n, { detect: true })`。

SSR 的请求级隔离单独在 `/ssr`（`createI18nRuntime`），因为它依赖 `node:async_hooks`，不能进浏览器包。

静态导出（`output: 'export'`）没有 middleware，裸根路径 `/` 不会自动跳转。
加一个静态根页面，把它指到默认语言（meta refresh，无 JS 也能跳）：

语言根路径（`/zh` → `/zh/dashboard`）也要同构的页面，让构建脚本调 `bounceHtml('/zh/dashboard')` 直接拿字符串（noindex + 跳转 + canonical）。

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

## 按语言懒加载

首屏只打默认语言的包，其余语言动态导入：

```ts
import { createLocaleLoader, createLocaleSwitch, defineLazyI18n } from '@yuzhuc/i18n'

export const i18n = defineLazyI18n({
  locales: ['en', 'zh'] as const,
  defaultLocale: 'en',
  messages: { en }, // 只随包发布英文；zh 缺省即懒加载
})

export const loadLocale = createLocaleLoader(i18n, (locale) =>
  import(`./dictionaries/${locale}.json`)
)
export const localeSwitch = createLocaleSwitch({ initialLocale: 'en', loadLocale })

await localeSwitch.switchLocale('zh') // 加载完才翻语言；快速连点只有最后一次生效
```

- 先加载再切换：读到未加载的语言会直接抛错（`getMessages` / `createTranslator` / `hasKey` / `missingKeys` 都一样），信息里会告诉你先调 `registerMessages`；不要在渲染路径里动态 import
- 打包器视角：`import('./dictionaries/zh.json')` 会被拆成独立 chunk；`resolveJsonModule` 之类的配置和静态用法一样
- 严格性分三层：编译期只保证初始字典与默认语言同键（`DictionaryParity`）；`registerMessages` 在开发期报缺键、多余键和占位符漂移；CI 里 `yuc-i18n check` 卡全量一致
- 重新注册会覆盖并失效该语言缓存的 translator，HMR 直接调它就行
- 组件里用 `useLazyLocale(localeSwitch)`（React / Vue 同名）：`locale` 在加载完成前保持旧值，`isLoading` 驱动 spinner；并发加载同一语言只 import 一次，失败可重试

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

子路径部署（`next.config` 里配了 `basePath: '/docs'`）时，把同一个 base 传进来，
重定向、语言链接、SEO 全都留在 base 下面，base 之外的路径一律放行：

```ts
export const proxy = createLocaleMiddleware(i18n, { basePath: '/docs' })
// generateAlternates / generateSitemap / localeMetadata / localeRoutes 同理传 basePath
```

Middleware / Route Handler 里读本次请求的语言：

```ts
import { localeFromRequest } from '@yuzhuc/i18n/next'
const locale = localeFromRequest(i18n, request)  // cookie -> Accept-Language -> 默认语言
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

守卫重定向会保留 query 和 hash；`setLocale` 默认写回 cookie（`persist: false` 关掉），`detect: true` 时按 cookie → 浏览器语言的顺序决定初始语言。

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

服务端按 **cookie → `Accept-Language` → 默认语言** 取，四种 header 位置都认（`event.headers`、`event.node.req.headers`、`event.web.request.headers`、`event.req.headers`）。包不 import `nuxt`，所以插件工厂自己接收 `nuxtApp`。

服务端重定向不用自己写：

```ts
// server/middleware/i18n.ts
import { createLocaleServerMiddleware } from '@yuzhuc/i18n/nuxt'
import { i18n, landingPath } from '~/i18n'

export default createLocaleServerMiddleware(i18n, { landingPath })
```

子路径部署（`nuxt.config` 里 `app.baseURL: '/docs/'`）时传 `basePath: '/docs'`，
行为与 Next 一致；`localeRoutes`（prerender 列表）与 SEO 同理。

自带：已带语言的路径放行、`/en/zh/home` 收敛、前缀大小写纠正、补前缀、`Vary: Accept-Language`，并跳过 `/_nuxt`、`/__nuxt`、`/api` 和带扩展名的路径（可用 `ignore` 覆盖）。默认 `307`，需要 CDN 缓存就传 `status: 308`。h3 v1 下走 `event.node.res` 写入重定向；h3 v2（以及没有 Node 响应的 web-only 运行时）改为返回标准 `Response`，两种事件形状都认。

同一份 plan 既做 SSG 预渲染，也给 ISR 预热：

```ts
// nuxt.config.ts
import { createSsgPlan } from '@yuzhuc/i18n/render'
import { i18n } from '~/i18n'

export default defineNuxtConfig({
  nitro: { prerender: { routes: createSsgPlan(i18n, { paths: ['/', '/about'] }).routes } },
})
```

跟 Next 不同，Nuxt 不内联 env：渲染时从 `runtimeConfig.public` 读 origin，一份代码同时服务 SSR（运行时 env）和静态导出（构建时 env）：

```ts
// app/i18n/config.ts
import { getBaseUrl } from '@yuzhuc/i18n/seo'

export const useBaseUrl = (): string => getBaseUrl(useRuntimeConfig().public.siteUrl)
```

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
  generateAlternates, generateSitemap, generateRobots, serializeRobots,
  buildPageMetadata, generateWebsiteJsonLd, serializeJsonLd,
  getBaseUrl, getMetadataBase, getOgLocale,
} from '@yuzhuc/i18n/seo'

generateAlternates(i18n, '/home', { baseUrl, locale: 'zh' })
// { canonical: '…/zh/home', languages: { en: …, zh: …, 'x-default': … } }

generateSitemap(i18n, [{ path: '/', changeFrequency: 'monthly' }], { baseUrl })
generateRobots({ baseUrl })
serializeRobots(generateRobots({ baseUrl })) // robots.txt 文本（Nuxt 直接 serve）
```

需要把 hreflang 写成 `zh-Hans` 而不是声明的 `zh` 时，传 `hreflangMap`：

```ts
generateAlternates(i18n, '/home', { baseUrl, hreflangMap: { zh: 'zh-Hans' } })
```
面包屑导航给搜索结果加 trail，大站按条数拆 sitemap（一条路由乘语言数，多语言下涨得很快）：

```ts
import { generateBreadcrumbJsonLd, serializeSitemap, serializeSitemapIndex, splitSitemapRoutes } from '@yuzhuc/i18n/seo'

jsonLd: [generateBreadcrumbJsonLd([{ name: 'Docs', item: '/en/docs' }, { name: 'Routing' }], { baseUrl })]

const chunks = splitSitemapRoutes(i18n, routes) // 每个文件默认 45000 条以内
chunks.map((chunk) => serializeSitemap(generateSitemap(i18n, chunk, { baseUrl })))
serializeSitemapIndex(chunks.map((_, id) => ({ url: `${baseUrl}/sitemap/${id}.xml` })))
```

条目图片走 `images`（`SitemapRoute.images`），相对路径按 baseUrl 补齐。

用路由把 index 和分片 serve 出来（Nuxt 对应 `server/routes/sitemap.xml.ts` 和 `server/routes/sitemap/[id].ts`）：

```ts
// app/sitemap.xml/route.ts：输出 index
export async function GET(): Promise<Response> {
  const chunks = splitSitemapRoutes(i18n, routes)
  const xml = serializeSitemapIndex(chunks.map((_, id) => ({ url: `${baseUrl}/sitemap/${id}.xml` })))
  return new Response(xml, { headers: { 'Content-Type': 'application/xml' } })
}

// app/sitemap/[id]/route.ts：输出每个分片
export async function GET(_request: Request, { params }: { params: { id: string } }): Promise<Response> {
  const chunks = splitSitemapRoutes(i18n, routes)
  const xml = serializeSitemap(generateSitemap(i18n, chunks[Number(params.id)] ?? [], { baseUrl }))
  return new Response(xml, { headers: { 'Content-Type': 'application/xml' } })
}
```

`getBaseUrl()` 不传参时读 `NEXT_PUBLIC_SITE_DOMAIN`，但 **Next.js 只在应用源码里内联 `NEXT_PUBLIC_*`**，静态渲染时请在 app 侧读一次再传进来。

as-needed 站点 SEO 也要同传 `strategy`（`generateAlternates` / `generateSitemap` / `buildPageMetadata` 都有），否则默认语言的 canonical 还是带前缀的 URL。

## 构建与发布

```
npm run build            # tsc 双产物 + postbuild（标记/指令/可执行位）
npm test                 # 409 个测试：行为 + 类型 + ESM/CJS 一致性
npm run typecheck        # 类型测试（types/）
npm run bench            # 渲染热路径基准（基线见 scripts/bench.baseline.txt）
```

- ESM + CJS 双产物，`exports` 按 `import` / `require` 各指一套；`dist/cjs/react.js` 的 `'use client'` 由 `scripts/postbuild.mjs` 钉回第一行
- 压缩只做去注释，由三份 tsconfig 的 `removeComments` 控制；排版保持可读，不跑 minify
- `.github/workflows/build.yml`：手动或 PR 触发，跑完测试后 `npm pack` 并把 `.tgz` 挂到 Release（PR 触发时跳过发版）
- `.github/workflows/deploy-branch.yml`：push `main` 时把构建产物发布到 `build` 分支，可直接 `npm i github:yuzhuc/npmjs-i18n#build`

## 已知边界

- **没有按 namespace 拆包**：`defineLazyI18n` 只拆到语言一级，单语言字典过大仍需单独立项
- **CLI 只做脚手架、校验和回填，不做更多**：`init` 生成配置和空字典，`check` 在 CI 里查缺键和占位符漂移，`sync` 回填缺键，`pseudo` 生成截图用的伪语言；提取 key、查未用 key 要跑起应用用 `checkMessages()`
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
| `deepCompareKeys` / `getNestedValue` / `interpolate` | `missingKeysIn` / `resolveNode` / `formatMessage` |
| `getTextDirection` / `isRTL` / `rtlLocales` | `getLocaleDirection` / `isRTL` / `rtlLocales` |
| `getTranslation(params)` | `getI18n(params, i18n, { param })` |
| `generateLocaleStaticParams` | `i18nStaticParams(i18n, { param })` |
| `generateAlternates` / `getOgLocale` | 同名，在 `/seo` |
