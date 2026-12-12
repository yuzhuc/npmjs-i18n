# Changelog

## 0.6.6
- 文档：README（中英）补 JSON 限定——JSON 字典只校验 `key`，占位符编译校验要 `.ts` 字典 + `as const`（TS 把 JSON 字符串拓宽成 `string`）
- 类型测试：`tsconfig.types.json` 开 `resolveJsonModule`，新增 `types/json.ts` 锁定“JSON 查 key 不查占位符”（附 `dict.en/zh.json` 夹具）

## 0.6.5
- CLI：`init` 多生成 `i18n/.gitignore`（忽略 `.backup/`，不用再动项目根目录的忽略规则；标为用户内容，`--force` 也不覆盖）
- CLI：README 文件树同步（八→九个文件）；补一条 `.gitignore` 生成与永不覆盖的测试

## 0.6.4
- CLI：README 新增 `Edit copy`（改文案规则：en 基准先行、占位符必传 values、`{count}` 例外、ok/缺值示例）与 `Use in pages`（按框架给翻译调用：服务端/客户端、命名空间、`Trans`、ICU；Next 另附 `localeMetadata` 一行）
- CLI：README 的加语言扩成 ko 完整示例（三处改动 + 报错原文 + `ogLocaleMap` 可选 + 自动生效清单），以脚手架真实形状为准（`config.ts` 管列表、`index.ts` 管字典）
- CLI：Next/Nuxt 接线指南新增跳转示例表（`/`、裸路径、重复前缀、大小写、语言根六行；静态版注明跳转载体）；静态指南各加一条托管 404 要求（缺失路径返回 `404.html`，禁止 SPA 全量回退 200）
- CLI：两处文案修正——`localeParam` 字段说明不再提中间件（React/Vue 没有），Nuxt 指引"守卫和中间件对齐"改为"守卫和跳转对齐"（静态版没有中间件）

## 0.6.3
- `vue/nuxt/render/routing`：读访客语言前先认 `window`——Node 21+ 自带全局 `navigator`（拿的是服务器系统语言），之前会漏进服务端谈判（中文系统上 `/` 跳 `/zh`），现在没 `window` 就按无访客处理、回默认语言
- `vue`：路由守卫只在客户端注册——服务端本来也看不到请求头（谈判该走中间件），还顺手修了静态预渲染 `/` 被守卫 302 吃掉空壳的问题
- CLI：Nuxt 指引加一条——`config.ts` 长出 `localeParam`/`landingPath` 后传给 `createNuxtI18nPlugin`，守卫和中间件对齐
- 测试：凡读 `navigator` 的一律钉死 `window`，补服务端跳过守卫、无 window 忽略 `navigator` 两条

## 0.6.2
- render：新增 `rootRedirectScript(i18n, { landingPath })`，给静态导出 `/` 空壳用的阻塞跳转脚本（cookie → 浏览器语言 → 默认语言，首帧前 `location.replace`，支持 `strategy`/`basePath`，插值全转义 `<` 防跳出；与 `planLocaleRedirect` 对拍一致）
- CLI：静态指南改推阻塞脚本（Next 服务端组件直出 `<script>`，Nuxt `useHead` 进 `<head>`），`root-redirect`/`locale-bounce` 客户端组件退出指南；四套静态 Do/Don't 加首帧跳转条目；README 名单同步

## 0.6.1
- CLI：四套 Next/Nuxt 接线指南各加一条无斜杠 Do/Don't：静态导出保持 `/xxx`（Next 别设 `trailingSlash`，Nuxt 托管层文件优先 + 去尾 301），服务端 proxy/中间件本来就往 `/xxx` 跳，别传 `always` 跟它打架

## 0.6.0
- CLI：`init` 按框架生成接线指南 `CONFIG.md`（英文）+ `CONFIG_zh.md`（中文）：要建哪些文件、该做/不该做、带代码片段（Next/Nuxt 按 server/static 出两套，React/Vue 出 SPA 版）

## 0.5.0
- CLI：`init` 不再生成 `templates/`（配置参考与代码参考整体拿掉，回到 config/index/README/字典 + Nuxt head/plugin 的极简输出）；README 的 `## templates` 小节同步删除

## 0.4.1
- CLI。`init` 的 `templates/` 从纯配置扩展为全量 i18n 参考：Next（`proxy.ts`、`[language]` 布局/页示例、`(root)` 跳转链、sitemap/robots/manifest、404 双件）与 Nuxt（server 中间件、routes ×3、`app.vue`/`error.vue`、页示例、静态跳转页），静态导出不含 proxy/中间件（运行时不存在）
- CLI。模板按渲染模式出变体（`dynamicParams`/`force-static` 只进 static）；README `## templates` 新增 `(needs x)`/`（需 x）` 后缀点名所需 `config.ts` 字段
- CLI。模板全部搬进 `src/cli-templates.ts` 新模块（构建与发布文件不变）

## 0.4.0
- CLI：`init` 改手动选框架（`--framework <next|nuxt|react|vue>`；没给就在终端问，脚本里必须给；自动探测删除）
- CLI：next/nuxt 再选渲染方式（`--render <server|static>`；同样可交互问）
- CLI：`init` 按“框架 × 渲染”生成 `templates/` 配置参考（next 静态多 next.config/nginx；nuxt 静态多 prerender/nginx；react/vue 只有 tsconfig/env；全部只供复制合并，从不自动放置）
- CLI：README 新增 `## templates` 小节（文件→真实去向）；未知框架的通用 README 删除（`init` 永远知道框架）

## 0.3.3
- CLI：去掉 `proxy.ts` 生成（Next 中间件照包 README 手写 4 行）
- CLI：README 按框架出两套内容（next/nuxt 互不串味；未知框架给全菜单），新增 `README_zh.md` 中文版
- CLI：README 新增 `config.ts` 全字段表（自带 4 + 可加 5）、`format`/`ssr` 分组、core 全名单、nuxt 专属 `head.ts extra` 字段表

## 0.3.2
- CLI：Nuxt 多生成 `head.ts`（自包含最小版 `useLocalePageMeta`，app 配置走 `extra` 参数），`index.ts` 为 Nuxt 加一行 re-export
- CLI：Next 多生成 `proxy.ts`（`src/` 布局进 `src/proxy.ts`）；与 Nuxt 插件一样永不覆盖

## 0.3.1
- CLI：`init` 多生成 `README.md`（布局表 + 各 re-export 分组名单 + 加语言 3 步 + 命令速查）
- CLI：Nuxt 多生成 `plugins/i18n.ts`（`app/` 布局进 `app/plugins`，含开发期 `checkMessages`）；该文件永不覆盖（`--force` 也跳过，删掉重跑即可再生成）

## 0.3.0
- 路由/SEO：`basePath` 子路径部署全链路（`normalizeBasePath/stripBasePath/withBasePath` + 路由/中间件/SEO/prerender 透传；base 之外的路径放行，`ignore` 测 base 内路径）
- Next：`localeFromRequest(i18n, request)` 从标准 Request 读本次请求的语言（cookie → `Accept-Language` → 默认语言，middleware/Route Handler/edge 可用）
- 文档：Cache Components 下按语言打缓存键（`cacheTag(`i18n-${locale}`)`）的写法说明

## 0.2.0

- CLI：`init` 覆盖写之前默认备份现状到 `.backup/<时间戳>/`（仅当真要写盘时，全跳过不建；`--no-backup` 可关）；字典文件永远不覆盖（`--force` 也只覆盖模板）
- CLI：`init` 读 `package.json` 探测框架（Next/Nuxt 优先于 React/Vue），把该框架的常用函数 re-export 进 `index.ts`；无 manifest 时回退通用版
- 路由：`resolveClientLocale(i18n, pathname, languages?)` 从客户端 URL 恢复语言（先读前缀，再按浏览器语言协商，给拿不到参数的 `not-found` 页用）
- 静态：`bounceHtml(target, { lang?, delay? })` 生成跳转页 HTML（noindex + meta refresh + canonical，构建脚本写 locale root 用）
- CLI：`init` 不传目录时自动跟项目布局（Nuxt 4 `app/` 布局进 `app/i18n`，`src/` 源码进 `src/i18n`，否则根 `i18n/`）；`check/sync/pseudo/keys` 默认读已存在的那个
- SEO：`serializeRobots` 把 `generateRobots` 的对象序列化成 robots.txt 文本（Nuxt 从 `server/routes/robots.txt.ts` 直接 serve）
- 兜底：`t()` 新增 `defaultValue` 选项，key 在所有字典都缺失时渲染默认值（带插值），`onMissing` 照常触发
- CLI：`--version` / `-V` 打印版本号；`sync --write` 保留原文件的缩进风格（不再强制 2 空格）
- CLI：`yuc-i18n keys` 扫描 `--source` 里的 `t()` 引用，报告字典缺的 key（exit 1）与无人引用的 key（只警告）；单文件单 namespace 启发式还原相对 key，动态 key 与自定义函数名跳过不猜
- 改名：`@yuzhuc/i18n/trans` 改为 `@yuzhuc/i18n/react-trans`（该入口依赖 React，旧名易被 Vue 项目误引；仍无 `'use client'`，Server Component 照旧零 JS）
- 安全：`parseAcceptLanguage` 只取前 64 个偏好（超长 header 不再每请求全量排序）
- CLI：`yuc-i18n sync` 用默认语言回填缺失键（默认预览，`--write` 写盘，只增不改）；`yuc-i18n pseudo` 生成 `qps-ploc` 伪语言文件做截图验收；`check` 每行末尾附翻译完成度
- 校验：`defineI18n` 与 `defineLazyI18n` 启动时校验字典形状（非字符串树直接抛错，与 `registerMessages` 文案一致）；新增 seeded fuzz 测试（renderMessage 1 万条 + parseRich + pseudoLocalize 永不抛错）
- 缺 key 上报：`defineI18n` 与懒加载实例新增 `onMissing({ locale, key })`（每个 key 在每个 `t()` 上只报一次，`key` 为完整点路径）；React `I18nProvider` 透传 `onMissing`
- 伪本地化：新增 `pseudoLocalize`（重音字母 + 约 33% 补长；占位符、ICU 分支与引文结构不变，可直接渲染验证），附 12 个测试
- 构建：移除 `build:protected` 压缩流程与 `esbuild` 依赖；压缩只保留三份 tsconfig 的 `removeComments`（去注释、排版仍可读）
- 安全：`Trans` 组件映射与占位符解析只读自有属性（`<constructor>` / `{toString}` 退化为原文）；新增 SECURITY.md
- 类型：空字典 `KeysOf` 回退为 `string`，`init` 脚手架的 `t()` 在首批 key 落地前保持可用（宽松类型）
- 懒加载：`defineLazyI18n`（`locales` 声明全部语言，缺省字典即懒加载）+ `registerMessages` / `isLoaded`；未加载读取 fail-fast，开发期报缺键与占位符漂移
- CLI：`yuc-i18n init` 脚手架 + `yuc-i18n check` 字典校验（缺键/多余键/占位符漂移，CI 非零退出）
- Nuxt：h3 v2 事件支持（`event.req`、绝对 URL、无 Node 响应时返回标准 `Response`）
- 路由：`as-needed` 策略补完（默认语言无前缀：未加前缀的放行 + 默认前缀摘除 + 语言切换链接）
- Vue：路由守卫保留 query/hash；`setLocale` 默认写 cookie（`persist` 可关）；`detect` 从 cookie/浏览器语言启动
- CSR：`createLocaleStore` 加 `detect` 选项
- React：`useTrans` / `useTranslator` 在命名空间下 key 类型与运行时对齐
- ICU：`=1.5` 小数与负数精确分支；模板缓存加界
- 包元信息：LICENSE（MIT）、repository/keywords/engines 等；`engines: node >= 18`
- 依赖：React 19.3、Vue 3.5、TypeScript 7、`@types/node` 26
- 体积预算测试（500KB）、bench 基线、PR 自动跑测试
- 异步切换：`createLocaleLoader`（并发复用、失败可重试）+ `createLocaleSwitch`（latest-wins，加载完才翻语言）+ React/Vue 同名 `useLazyLocale`
- 域名路由：middleware 传 `domains` 即一语一域名（跨域先跳、未知 host 回落路径路由）；SEO 同传 `domains`（有域名的出绝对地址）；`localeFromHost` / `hostForLocale` / `planDomainRedirect` / `switchDomainUrl`
- Nuxt 插件：locale 优先级为显式 > URL 前缀 > 请求（cookie/Accept-Language）/浏览器；默认接管 app router 守卫，客户端导航保持语言同步（`router: false` 可关）
- middleware：协商出的语言默认写回 cookie（`setCookie` 可关，只在协商跳转时写，修复跳转不碰）；`Vary: Accept-Language, Cookie` + `Cache-Control: no-store`
- `getMetadataBase` 容错：裸域名补 `https://`，非法值回 `undefined` 不再抛错
- Trans：React 版支持字符串标签（`{ b: 'strong' }`，与 Vue 版对齐）；文档注明 render 函数内勿用 hooks
- ICU：非法日期值降级为原文不再抛错；`{d, date, relative}` 走相对时间（与 `formatDate` 一致）
- 缓存：translator 模板缓存加 2000 上限（动态 key 不再常驻内存）
- SSG：预渲染计划支持 `strategy: 'as-needed'`（默认语言出裸路径）
- 瘦身：`checkMessages` 两份实现合并为一；Provider 省略 messages 时不再每渲染发新 context 值
- SEO：`generateAlternates` / `generateSitemap` / `buildPageMetadata` 支持 `strategy: as-needed`（默认语言出裸 canonical/hreflang/sitemap URL）
- SEO：相对图片路径缺斜杠时补齐，`data:` 直接通过；三段式 locale 的 OG 标签取最后一段（`zh-Hant-TW` -> `zh_TW`）
- SEO：无图时 twitter 卡降为 `summary`；无 siteName 时不输出空名 WebSite 节点
- cookie：`LocaleCookieOptions` 加 `domain`（子域名共享偏好）；SEO 选项统一继承 `DomainSeoOptions`
- CI：deploy-branch 跑全 typecheck，发布目录补 LICENSE/CHANGELOG；pseudo 复用 `PLURAL_FORM`（删重复正则与错误注释）
- SEO：面包屑 JSON-LD（`generateBreadcrumbJsonLd`）；sitemap 按条数分片（`splitSitemapRoutes`）+ `urlset`/`sitemapindex` 序列化；条目 `images` 透传（相对路径补齐）

## 0.1.0

- 首个可用版本：`defineI18n`、ICU 子集、Next.js / React / Vue / Nuxt 绑定、路由协商、SEO、格式化。
