/**
 * Copy-paste references for `yuc-i18n init`: per framework and render mode.
 * Split out of cli.ts: this file only builds template strings, never touches
 * the disk. Everything a fresh `create-next-app` / `nuxi init` project lacks
 * for i18n lives here; each entry maps to its real destination, and entries
 * that import project-owned values name the `config.ts` fields they need.
 */

type Framework = 'next' | 'nuxt' | 'react' | 'vue'

type Render = 'server' | 'static'
type TemplateFile = { name: string; dest: string; needs?: string[]; content: string }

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

/** Next locale negotiation. Server rendering only: a static export never runs it. */
const NEXT_PROXY = [
  'import { createLocaleMiddleware, i18n, landingPath } from "@/i18n";',
  '',
  '/**',
  ' * Locale negotiation and prefix normalisation.',
  ' *',
  ' * The Accept-Language parse, the repeated-prefix collapse, the redirect, the',
  ' * `Vary` header and the asset/API/dotted-path ignore list all come from the',
  ' * package. No `matcher` here on purpose: a Next 16 config with a nested',
  ' * regex (`.*\\..*`) silently stopped matching everything but `/`, and the',
  ' * helper already skips those paths itself.',
  ' */',
  'export const proxy = createLocaleMiddleware(i18n, { landingPath });',
  '',
].join('\n')

/** Static metadata routes only differ by the force-static line. */
function nextForceStatic(render: Render): string[] {
  return render === 'static'
    ? ['// Static export requires every route to declare itself static.', 'export const dynamic = "force-static";', '']
    : []
}

/** The [language] shell: locale guard, per-locale <html>, provider, JSON-LD. */
function nextLayoutTs(render: Render): string {
  const lines = [
    'import type { Metadata } from "next";',
    'import { notFound } from "next/navigation";',
    'import "../globals.css";',
    'import {',
    '\tI18nProvider,',
    '\tbaseUrl,',
    '\tgetI18nLocaleOrNull,',
    '\ti18n,',
    '\ti18nStaticParams,',
    '\tlocaleParam,',
    '\tsiteName,',
    '} from "@/i18n";',
    'import { getLocaleDirection } from "@yuzhuc/i18n";',
    'import { generateWebsiteJsonLd, getMetadataBase, serializeJsonLd } from "@yuzhuc/i18n/seo";',
    '',
    'export const metadata: Metadata = {',
    '\tmetadataBase: getMetadataBase(baseUrl),',
    '\ttitle: {',
    '\t\ttemplate: `${siteName} | %s`,',
    '\t\tdefault: siteName,',
    '\t},',
    '};',
    '',
    'const websiteJsonLd = generateWebsiteJsonLd(i18n, { name: siteName, baseUrl });',
    '',
    'export const generateStaticParams = i18nStaticParams(i18n, { param: localeParam });',
    '',
  ]
  if (render === 'static') {
    lines.push(
      '// Static export renders only the pre-generated languages; an unlisted one has no',
      '// server to answer for it.',
      'export const dynamicParams = false;',
      '',
    )
  }
  lines.push(
    '// The [language] segment must match localeParam in @/i18n/config.',
    'export default async function LanguageLayout({',
    '\tchildren,',
    '\tparams,',
    '}: Readonly<{',
    '\tchildren: React.ReactNode;',
    '\tparams: Promise<{ language: string }>;',
    '}>) {',
    '\t// An undeclared locale must 404 rather than fall back to the default',
    '\t// content under a foreign URL.',
    '\tconst locale = await getI18nLocaleOrNull(params, i18n, { param: localeParam });',
    '\tif (locale === null) notFound();',
    '\tconst dir = getLocaleDirection(locale);',
    '',
    '\treturn (',
    '\t\t<html lang={locale} dir={dir}>',
    '\t\t\t<body>',
    '\t\t\t\t<script',
    '\t\t\t\t\ttype="application/ld+json"',
    '\t\t\t\t\tdangerouslySetInnerHTML={{ __html: serializeJsonLd(websiteJsonLd) }}',
    '\t\t\t\t/>',
    '\t\t\t\t<I18nProvider',
    '\t\t\t\t\tlocale={locale}',
    '\t\t\t\t\tmessages={i18n.getMessages(locale)}',
    '\t\t\t\t\tdefaultMessages={i18n.defaultMessages}',
    '\t\t\t\t\tdir={dir}',
    '\t\t\t\t>',
    '\t\t\t\t\t{children}',
    '\t\t\t\t</I18nProvider>',
    '\t\t\t</body>',
    '\t\t</html>',
    '\t);',
    '}',
    '',
  )
  return lines.join('\n')
}

function nextSitemapTs(render: Render): string {
  return [
    'import type { MetadataRoute } from "next";',
    'import { baseUrl, i18n } from "@/i18n";',
    'import { generateSitemap } from "@yuzhuc/i18n/seo";',
    '',
    ...nextForceStatic(render),
    'export default function sitemap(): MetadataRoute.Sitemap {',
    '\treturn generateSitemap(',
    '\t\ti18n,',
    '\t\t// List every page route here, without locale prefixes.',
    '\t\t[{ path: "/" }, { path: "/home" }],',
    '\t\t{ baseUrl },',
    '\t);',
    '}',
    '',
  ].join('\n')
}

function nextRobotsTs(render: Render): string {
  return [
    'import type { MetadataRoute } from "next";',
    'import { baseUrl } from "@/i18n";',
    'import { generateRobots } from "@yuzhuc/i18n/seo";',
    '',
    ...nextForceStatic(render),
    'export default function robots(): MetadataRoute.Robots {',
    '\treturn generateRobots({ baseUrl });',
    '}',
    '',
  ].join('\n')
}

function nextManifestTs(render: Render): string {
  return [
    'import type { MetadataRoute } from "next";',
    'import { siteName } from "@/i18n";',
    '',
    ...nextForceStatic(render),
    'export default function manifest(): MetadataRoute.Manifest {',
    '\treturn {',
    '\t\tname: siteName,',
    '\t\tshort_name: siteName,',
    '\t\tstart_url: "/",',
    '\t\tdisplay: "standalone",',
    '\t\tbackground_color: "#ffffff",',
    '\t\ttheme_color: "#0070f3",',
    '\t\t// Add matching files under public/.',
    '\t\ticons: [',
    '\t\t\t{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" },',
    '\t\t\t{ src: "/apple-icon.png", sizes: "180x180", type: "image/png" },',
    '\t\t\t{ src: "/android-chrome-192x192.png", sizes: "192x192", type: "image/png" },',
    '\t\t\t{ src: "/android-chrome-512x512.png", sizes: "512x512", type: "image/png" },',
    '\t\t],',
    '\t};',
    '}',
    '',
  ].join('\n')
}

const NEXT_NOT_FOUND = [
  'import NotFoundLocale from "./not-found-locale";',
  '',
  'export default function NotFound() {',
  '\treturn (',
  '\t\t<main className="grid min-h-full place-items-center px-6 py-24">',
  '\t\t\t<NotFoundLocale />',
  '\t\t</main>',
  '\t);',
  '}',
  '',
].join('\n')

/** Locale-aware 404: also the static export's only prefix guard (no proxy there). */
const NEXT_NOT_FOUND_LOCALE = [
  '"use client";',
  '',
  'import { useEffect, useState } from "react";',
  'import Link from "next/link";',
  'import { defaultLocale, i18n, landingPath, type Locale } from "@/i18n";',
  'import { planLocaleRedirect, resolveClientLocale } from "@yuzhuc/i18n/routing";',
  '',
  '/**',
  ' * A `not-found` under `[language]` gets no params, so the locale is recovered',
  ' * from the URL first (the user was reading `/zh/...`), then from the browser.',
  ' * Add `site.notFound.*` keys to the dictionaries.',
  ' */',
  'function pickLocale(): Locale {',
  '\tif (typeof window === "undefined") return defaultLocale;',
  '',
  '\treturn resolveClientLocale(i18n, window.location.pathname);',
  '}',
  '',
  'export default function NotFoundLocale() {',
  '\t// Start from the default locale so the server render and the first client',
  '\t// render agree, then switch once mounted.',
  '\tconst [locale, setLocale] = useState<Locale>(defaultLocale);',
  '',
  '\tuseEffect(() => {',
  '\t\t// With a proxy this catches what it skips (anything with a dot); in a',
  '\t\t// static export there is no proxy, so this also repairs a repeated or',
  '\t\t// missing prefix: the same function the proxy uses.',
  '\t\tconst languages = navigator.languages ?? [navigator.language];',
  '\t\tconst target = planLocaleRedirect(i18n, window.location.pathname, languages.join(","), {',
  '\t\t\tlandingPath,',
  '\t\t});',
  '\t\tif (target !== null) {',
  '\t\t\twindow.location.replace(target + window.location.search);',
  '\t\t\treturn;',
  '\t\t}',
  '',
  '\t\tsetLocale(pickLocale());',
  '\t}, []);',
  '',
  '\tconst t = i18n.createTranslator(locale);',
  '\tconst target = `/${locale}${landingPath}`;',
  '',
  '\treturn (',
  '\t\t<div className="text-center">',
  '\t\t\t<p className="text-base font-semibold text-blue-600">404</p>',
  '\t\t\t<h1 className="mt-4 text-3xl font-bold tracking-tight text-gray-900">',
  '\t\t\t\t{t("site.notFound.title")}',
  '\t\t\t</h1>',
  '\t\t\t<p className="mt-4 text-base text-gray-500">',
  '\t\t\t\t{t("site.notFound.description")}',
  '\t\t\t</p>',
  '\t\t\t<Link',
  '\t\t\t\thref={target}',
  '\t\t\t\tclassName="mt-8 inline-flex items-center rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500"',
  '\t\t\t>',
  '\t\t\t\t{t("site.notFound.back")}',
  '\t\t\t</Link>',
  '\t\t</div>',
  '\t);',
  '}',
  '',
].join('\n')

/** The `/` route's own root layout. Static only: the server proxy owns `/`. */
const NEXT_ROOT_LAYOUT = [
  'import { defaultLocale } from "@/i18n";',
  '',
  '/**',
  " * The `/` route's own root layout. Route groups are URL-transparent, and",
  ' * the app has no top-level layout on purpose, so `[language]` keeps',
  ' * rendering its own per-locale `<html lang>`.',
  ' */',
  'export default function RootRouteLayout({ children }: { children: React.ReactNode }) {',
  '\treturn (',
  '\t\t<html lang={defaultLocale}>',
  '\t\t\t<body>{children}</body>',
  '\t\t</html>',
  '\t);',
  '}',
  '',
].join('\n')

/** The `/` negotiation page. Static only: the server proxy owns `/`. */
const NEXT_ROOT_PAGE = [
  'import type { Metadata } from "next";',
  'import { baseUrl, defaultLocale, i18n, ogLocaleMap, siteName } from "@/i18n";',
  'import { getMetadataBase, getOgLocale, getOgLocaleAlternates } from "@yuzhuc/i18n/seo";',
  'import { RootRedirect } from "./root-redirect";',
  '',
  'const description = `${siteName} redirects to your language automatically.`;',
  'const linkText = `Enter ${siteName}`;',
  'const ogImage = "/og.png";',
  '',
  '/**',
  ' * The `/` negotiation page, prerendered like everything else in the export.',
  ' * Crawlers get the default-language card (social bots run no JS and send no',
  ' * headers); visitors are redirected by `RootRedirect` (cookie, then browser,',
  ' * then default). Without JS there is no auto-redirect: App Router cannot',
  ' * emit a meta refresh, so the link below is the way through.',
  ' */',
  'export function generateMetadata(): Metadata {',
  '\tconst image = baseUrl === "" ? ogImage : `${baseUrl}${ogImage}`;',
  '\treturn {',
  '\t\tmetadataBase: getMetadataBase(baseUrl),',
  '\t\ttitle: siteName,',
  '\t\tdescription,',
  '\t\trobots: { index: false },',
  '\t\topenGraph: {',
  '\t\t\ttype: "website",',
  '\t\t\tsiteName,',
  '\t\t\ttitle: siteName,',
  '\t\t\tdescription,',
  '\t\t\turl: baseUrl === "" ? "/" : `${baseUrl}/`,',
  '\t\t\timages: [{ url: image, width: 1200, height: 630, alt: siteName }],',
  '\t\t\tlocale: getOgLocale(i18n, defaultLocale, ogLocaleMap),',
  '\t\t\talternateLocale: getOgLocaleAlternates(i18n, defaultLocale, ogLocaleMap),',
  '\t\t},',
  '\t\ttwitter: {',
  '\t\t\tcard: "summary_large_image",',
  '\t\t\ttitle: siteName,',
  '\t\t\tdescription,',
  '\t\t\timages: [image],',
  '\t\t},',
  '\t};',
  '}',
  '',
  'export default function RootPage() {',
  '\treturn <RootRedirect linkText={linkText} />;',
  '}',
  '',
].join('\n')

const NEXT_ROOT_REDIRECT = [
  '"use client";',
  '',
  'import { useEffect, useState } from "react";',
  'import { defaultLocale, i18n, landingPath } from "@/i18n";',
  'import { LOCALE_COOKIE, planLocaleRedirect, readLocaleCookie } from "@yuzhuc/i18n/routing";',
  '',
  '/**',
  ' * The static export has no proxy, so `/` negotiates in the browser: cookie,',
  ' * then `navigator.languages`, then the default locale. The query string',
  ' * rides along (utm / return params). Renders the default target first so',
  ' * the prerender and the first client render agree.',
  ' */',
  'export function RootRedirect({ linkText }: { linkText: string }) {',
  '\tconst fallback = `/${defaultLocale}${landingPath}`;',
  '\tconst [target, setTarget] = useState(fallback);',
  '',
  '\tuseEffect(() => {',
  '\t\tconst languages = navigator.languages ?? [navigator.language];',
  '\t\tconst negotiated = planLocaleRedirect(i18n, "/", languages.join(","), {',
  '\t\t\tpreference: readLocaleCookie(document.cookie, LOCALE_COOKIE),',
  '\t\t\tlandingPath,',
  '\t\t});',
  '\t\tconst next = negotiated ?? fallback;',
  '\t\tsetTarget(next);',
  '\t\twindow.location.replace(next + window.location.search);',
  '\t}, [fallback]);',
  '',
  '\treturn (',
  '\t\t<p>',
  '\t\t\t<a href={target}>{linkText}</a>',
  '\t\t</p>',
  '\t);',
  '}',
  '',
].join('\n')

/** The `/{locale}` shell: every page lives under a sub-path. Static only. */
const NEXT_LANG_ROOT_PAGE = [
  'import type { Metadata } from "next";',
  'import { landingPath } from "@/i18n";',
  'import { LocaleBounce } from "./locale-bounce";',
  '',
  '/**',
  ' * The `/{locale}` shell: every page lives under a sub-path, so the locale',
  ' * root only exists to reach the landing page. Unknown locales never get',
  ' * here: the layout calls `notFound()` first, and the export only builds',
  ' * `generateStaticParams`.',
  ' */',
  'export async function generateMetadata({',
  '\tparams,',
  '}: {',
  '\tparams: Promise<{ language: string }>;',
  '}): Promise<Metadata> {',
  '\tconst { language } = await params;',
  '\treturn {',
  '\t\trobots: { index: false },',
  '\t\talternates: { canonical: `/${language}${landingPath}` },',
  '\t};',
  '}',
  '',
  'export default async function LanguageRoot({',
  '\tparams,',
  '}: {',
  '\tparams: Promise<{ language: string }>;',
  '}) {',
  '\tconst { language } = await params;',
  '\treturn <LocaleBounce target={`/${language}${landingPath}`} />;',
  '}',
  '',
].join('\n')

const NEXT_LOCALE_BOUNCE = [
  '"use client";',
  '',
  'import { useEffect } from "react";',
  '',
  '/**',
  ' * Instant redirect with a visible fallback: without JS there is no',
  ' * auto-redirect (App Router cannot emit a meta refresh), so the link is',
  ' * the way through.',
  ' */',
  'export function LocaleBounce({ target }: { target: string }) {',
  '\tuseEffect(() => {',
  '\t\twindow.location.replace(target + window.location.search);',
  '\t}, [target]);',
  '',
  '\treturn (',
  '\t\t<p>',
  '\t\t\t<a href={target}>{target}</a>',
  '\t\t</p>',
  '\t);',
  '}',
  '',
].join('\n')

/** One minimal localized page: the pattern every `[language]` route repeats. */
const NEXT_PAGE_EXAMPLE = [
  'import { getI18n, i18n, localeParam } from "@/i18n";',
  '',
  '// The [language] segment must match localeParam in @/i18n/config.',
  '// Add `example.*` keys to the dictionaries.',
  'export default async function ExamplePage({',
  '\tparams,',
  '}: {',
  '\tparams: Promise<{ language: string }>;',
  '}) {',
  '\tconst { t } = await getI18n(params, i18n, { param: localeParam });',
  '',
  '\treturn (',
  '\t\t<main>',
  '\t\t\t<h1>{t("example.title")}</h1>',
  '\t\t\t<p>{t("example.intro")}</p>',
  '\t\t</main>',
  '\t);',
  '}',
  '',
].join('\n')

const NEXT_PROXY_FILE: TemplateFile = { name: 'proxy.ts', dest: 'place next to `app/` as `proxy.ts`', needs: ['landingPath'], content: NEXT_PROXY }
const NEXT_NOT_FOUND_FILE: TemplateFile = { name: 'not-found.tsx', dest: '`app/not-found.tsx`', content: NEXT_NOT_FOUND }
const NEXT_NOT_FOUND_LOCALE_FILE: TemplateFile = { name: 'not-found-locale.tsx', dest: '`app/not-found-locale.tsx`', needs: ['landingPath'], content: NEXT_NOT_FOUND_LOCALE }
const NEXT_ROOT_LAYOUT_FILE: TemplateFile = { name: '(root)-layout.tsx', dest: '`app/(root)/layout.tsx`', content: NEXT_ROOT_LAYOUT }
const NEXT_ROOT_PAGE_FILE: TemplateFile = { name: '(root)-page.tsx', dest: '`app/(root)/page.tsx`', needs: ['baseUrl', 'ogLocaleMap', 'siteName'], content: NEXT_ROOT_PAGE }
const NEXT_ROOT_REDIRECT_FILE: TemplateFile = { name: 'root-redirect.tsx', dest: '`app/(root)/root-redirect.tsx`', needs: ['landingPath'], content: NEXT_ROOT_REDIRECT }
const NEXT_LANG_ROOT_PAGE_FILE: TemplateFile = { name: '[language]-root-page.tsx', dest: '`app/[language]/page.tsx`', needs: ['landingPath'], content: NEXT_LANG_ROOT_PAGE }
const NEXT_LOCALE_BOUNCE_FILE: TemplateFile = { name: 'locale-bounce.tsx', dest: '`app/[language]/locale-bounce.tsx`', content: NEXT_LOCALE_BOUNCE }
const NEXT_PAGE_EXAMPLE_FILE: TemplateFile = { name: 'page-example.tsx', dest: '`app/[language]/<route>/page.tsx`, renamed per route', needs: ['localeParam'], content: NEXT_PAGE_EXAMPLE }

/** Nuxt locale negotiation. Server rendering only: prerendering never runs it. */
const NUXT_MIDDLEWARE = [
  "import { createLocaleServerMiddleware, i18n, landingPath } from '~/i18n'",
  '',
  'export default createLocaleServerMiddleware(i18n, { landingPath })',
  '',
].join('\n')

const NUXT_SITEMAP = [
  "import { generateSitemap, getBaseUrl, serializeSitemap } from '@yuzhuc/i18n/seo'",
  "import { i18n } from '~/i18n'",
  '',
  'export default defineEventHandler((event) => {',
  '  const baseUrl = getBaseUrl(useRuntimeConfig(event).public.siteUrl)',
  '  const entries = generateSitemap(',
  '    i18n,',
  '    // List every page route here, without locale prefixes.',
  "    [{ path: '/' }, { path: '/home' }],",
  '    { baseUrl },',
  '  )',
  "  setHeader(event, 'content-type', 'application/xml; charset=utf-8')",
  '  return serializeSitemap(entries)',
  '})',
  '',
].join('\n')

const NUXT_ROBOTS = [
  "import { generateRobots, getBaseUrl, serializeRobots } from '@yuzhuc/i18n/seo'",
  '',
  'export default defineEventHandler((event) => {',
  '  const baseUrl = getBaseUrl(useRuntimeConfig(event).public.siteUrl)',
  "  setHeader(event, 'content-type', 'text/plain; charset=utf-8')",
  '  return serializeRobots(generateRobots({ baseUrl }))',
  '})',
  '',
].join('\n')

const NUXT_WEBMANIFEST = [
  "import { siteName } from '~/i18n'",
  '',
  'export default defineEventHandler((event) => {',
  "  setHeader(event, 'content-type', 'application/manifest+json')",
  '  return {',
  '    name: siteName,',
  '    short_name: siteName,',
  '    description: siteName,',
  "    start_url: '/',",
  "    display: 'standalone',",
  "    background_color: '#ffffff',",
  "    theme_color: '#0070f3',",
  '    // Add matching files under public/.',
  '    icons: [',
  "      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },",
  "      { src: '/apple-icon.png', sizes: '180x180', type: 'image/png' },",
  "      { src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },",
  "      { src: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png' },",
  '    ],',
  '  }',
  '})',
  '',
].join('\n')

/** Locale watch, per-locale <html>, title template. Merge, never overwrite. */
const NUXT_APP_VUE = [
  '<script setup lang="ts">',
  "import { i18n, siteName, useI18n, type Locale } from '~/i18n'",
  '',
  'const { locale, dir, setLocale } = useI18n<Locale>()',
  'const route = useRoute()',
  '',
  "// The URL wins for `/[language]/...`; the plugin's cookie / Accept-Language",
  '// choice only seeds pages that carry no locale.',
  'watch(',
  '  () => route.params.language,',
  '  (value) => {',
  "    if (typeof value === 'string' && i18n.hasLocale(value)) setLocale(value)",
  '  },',
  '  { immediate: true },',
  ')',
  '',
  'useHead({',
  '  titleTemplate: (title) => (title ? `${siteName} | ${title}` : siteName),',
  "  meta: [{ name: 'theme-color', content: '#0070f3' }],",
  '  link: [',
  "    { rel: 'manifest', href: '/site.webmanifest' },",
  "    { rel: 'icon', href: '/icon.svg', type: 'image/svg+xml' },",
  "    { rel: 'apple-touch-icon', href: '/apple-icon.png', sizes: '180x180' },",
  '  ],',
  '})',
  'useHead(() => ({ htmlAttrs: { lang: locale.value, dir: dir.value } }))',
  '</script>',
  '',
  '<template>',
  '  <NuxtRouteAnnouncer />',
  '  <NuxtPage />',
  '</template>',
  '',
  '<style>',
  ':root {',
  '  color-scheme: light dark;',
  '}',
  'body {',
  '  margin: 0;',
  '  font-family: system-ui, sans-serif;',
  '}',
  '.bounce {',
  '  display: grid;',
  '  place-items: center;',
  '  height: 100vh;',
  '}',
  '.ring {',
  '  width: 2rem;',
  '  height: 2rem;',
  '  border: 3px solid currentColor;',
  '  border-top-color: transparent;',
  '  border-radius: 50%;',
  '  animation: spin 0.8s linear infinite;',
  '}',
  '@keyframes spin {',
  '  to {',
  '    transform: rotate(360deg);',
  '  }',
  '}',
  '@media (prefers-reduced-motion: reduce) {',
  '  .ring {',
  '    animation-duration: 2.4s;',
  '  }',
  '}',
  '</style>',
  '',
].join('\n')

/** Locale-aware error page: also the static export's only prefix guard. */
const NUXT_ERROR_VUE = [
  '<script setup lang="ts">',
  "import { defaultLocale, i18n, landingPath, type Locale } from '~/i18n'",
  "import { planLocaleRedirect, resolveClientLocale } from '@yuzhuc/i18n/routing'",
  '',
  'defineProps<{ error: NuxtError }>()',
  '',
  '// Start from the default locale so the server render and the first client',
  '// render agree; the real locale is picked once mounted.',
  'const locale = ref<Locale>(defaultLocale)',
  '',
  'onMounted(() => {',
  '  // The server middleware handles every matched path; this catches what its',
  '  // reserved list skips (anything with a dot, for instance), with the same',
  '  // function the middleware uses. In a static export there is no middleware,',
  '  // so this also repairs a repeated or missing prefix.',
  '  const languages = navigator.languages.length > 0 ? navigator.languages : [navigator.language]',
  "  const accept = languages.join(',')",
  '  const target = planLocaleRedirect(i18n, location.pathname, accept, { landingPath })',
  '  if (target !== null) {',
  '    location.replace(target + location.search)',
  '    return',
  '  }',
  '  locale.value = resolveClientLocale(i18n, location.pathname, languages)',
  '})',
  '',
  '// Add `site.notFound.*` keys to the dictionaries.',
  'const tr = computed(() => i18n.createTranslator(locale.value))',
  '',
  'useHead(() => ({',
  "  title: tr.value('site.notFound.title'),",
  "  meta: [{ name: 'robots', content: 'noindex' }],",
  '  htmlAttrs: { lang: locale.value },',
  '}))',
  '</script>',
  '',
  '<template>',
  '  <main class="page">',
  '    <p class="code">404</p>',
  "    <h1>{{ tr('site.notFound.title') }}</h1>",
  "    <p>{{ tr('site.notFound.description') }}</p>",
  '    <!-- A full load: the error state has to be cleared, not routed around. -->',
  '    <a class="back" :href="`/${locale}${landingPath}`">{{ tr(\'site.notFound.back\') }}</a>',
  '  </main>',
  '</template>',
  '',
  '<style>',
  ':root {',
  '  color-scheme: light dark;',
  '}',
  'body {',
  '  margin: 0;',
  '  font-family: system-ui, sans-serif;',
  '}',
  '.page {',
  '  max-width: 40rem;',
  '  margin: 4rem auto;',
  '  padding: 0 1rem;',
  '  line-height: 1.6;',
  '  text-align: center;',
  '}',
  '.code {',
  '  font-weight: 600;',
  '}',
  '</style>',
  '',
].join('\n')

/** The `/` negotiation page. Static only: the server middleware owns `/`. */
const NUXT_PAGES_INDEX = [
  '<script setup lang="ts">',
  "import { getOgLocale, getOgLocaleAlternates } from '@yuzhuc/i18n/seo'",
  "import { LOCALE_COOKIE, planLocaleRedirect, readLocaleCookie } from '@yuzhuc/i18n/routing'",
  'import {',
  '  defaultLocale,',
  '  i18n,',
  '  landingPath,',
  '  ogLocaleMap,',
  '  siteName,',
  "} from '~/i18n'",
  '',
  '// Prerendered with the app, so the card and the no-JS fallback are in the HTML',
  '// before any script runs; the client then picks the locale to land on.',
  'const fallback = `/${defaultLocale}${landingPath}`',
  'const description = `${siteName} redirects to your language automatically.`',
  '',
  'useHead({',
  '  title: siteName,',
  '  meta: [',
  "    { name: 'description', content: description },",
  "    { name: 'robots', content: 'noindex' },",
  "    { property: 'og:type', content: 'website' },",
  "    { property: 'og:site_name', content: siteName },",
  "    { property: 'og:title', content: siteName },",
  "    { property: 'og:description', content: description },",
  "    { property: 'og:url', content: '/' },",
  "    { property: 'og:image', content: '/og.png' },",
  "    { property: 'og:image:width', content: '1200' },",
  "    { property: 'og:image:height', content: '630' },",
  "    { property: 'og:image:alt', content: siteName },",
  "    { property: 'og:locale', content: getOgLocale(i18n, defaultLocale, ogLocaleMap) },",
  '    ...getOgLocaleAlternates(i18n, defaultLocale, ogLocaleMap).map((value) => ({',
  "      property: 'og:locale:alternate',",
  '      content: value,',
  '    })),',
  "    { name: 'twitter:card', content: 'summary_large_image' },",
  "    { name: 'twitter:title', content: siteName },",
  "    { name: 'twitter:description', content: description },",
  "    { name: 'twitter:image', content: '/og.png' },",
  '  ],',
  '  noscript: [{ children: `<meta http-equiv="refresh" content="0;url=${fallback}">` }],',
  '})',
  '',
  'onMounted(() => {',
  "  const target = planLocaleRedirect(i18n, '/', navigator.languages.join(','), {",
  '    preference: readLocaleCookie(document.cookie, LOCALE_COOKIE),',
  '    landingPath,',
  '  })',
  '  if (target !== null) location.replace(target)',
  '})',
  '</script>',
  '',
  '<template>',
  '  <main class="bounce">',
  '    <span class="ring" aria-hidden="true" />',
  '    <p class="fallback"><a :href="fallback">{{ siteName }}</a></p>',
  '  </main>',
  '</template>',
  '',
].join('\n')

/** The `/{locale}` shell: every page lives under a sub-path. Static only. */
const NUXT_LANG_INDEX = [
  '<script setup lang="ts">',
  "import { switchLocalePath } from '@yuzhuc/i18n/routing'",
  "import { i18n, landingPath, siteName, type Locale } from '~/i18n'",
  '',
  'definePageMeta({ validate: (route) => i18n.hasLocale(String(route.params.language)) })',
  '',
  'const route = useRoute()',
  'const locale = computed(() => {',
  '  const raw = route.params.language',
  '  return (Array.isArray(raw) ? raw[0] : raw) as Locale',
  '})',
  'const target = computed(() => switchLocalePath(i18n, route.path, locale.value, { landingPath }))',
  '',
  'useHead(() => ({',
  '  title: siteName,',
  "  meta: [{ name: 'robots', content: 'noindex' }],",
  "  link: [{ rel: 'canonical', href: target.value }],",
  '  // The prerendered shell is a redirect; without JS the browser still lands.',
  '  noscript: [',
  '    {',
  '      children: `<meta http-equiv="refresh" content="0;url=${target.value}">`,',
  '    },',
  '  ],',
  '}))',
  '',
  '// `/en` is a prerendered shell; it exists only to reach the landing page.',
  'onMounted(() => {',
  '  location.replace(target.value)',
  '})',
  '</script>',
  '',
  '<template>',
  '  <main class="bounce">',
  '    <span class="ring" aria-hidden="true" />',
  '    <p class="fallback"><a :href="target">{{ siteName }}</a></p>',
  '  </main>',
  '</template>',
  '',
].join('\n')

/** One minimal localized page: the pattern every `[language]` route repeats. */
const NUXT_PAGE_EXAMPLE = [
  '<script setup lang="ts">',
  "import { i18n, useLocalePageMeta, useTranslations } from '~/i18n'",
  '',
  'definePageMeta({ validate: (route) => i18n.hasLocale(String(route.params.language)) })',
  '',
  'const t = useTranslations(i18n)',
  '',
  '// Add `example.*` keys to the dictionaries.',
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
  '',
].join('\n')

const NUXT_MIDDLEWARE_FILE: TemplateFile = { name: 'server-middleware-i18n.ts', dest: '`server/middleware/i18n.ts`', needs: ['landingPath'], content: NUXT_MIDDLEWARE }
const NUXT_SITEMAP_FILE: TemplateFile = { name: 'sitemap.xml.ts', dest: '`server/routes/sitemap.xml.ts`', content: NUXT_SITEMAP }
const NUXT_ROBOTS_FILE: TemplateFile = { name: 'robots.txt.ts', dest: '`server/routes/robots.txt.ts`', content: NUXT_ROBOTS }
const NUXT_WEBMANIFEST_FILE: TemplateFile = { name: 'site.webmanifest.ts', dest: '`server/routes/site.webmanifest.ts`', needs: ['siteName'], content: NUXT_WEBMANIFEST }
const NUXT_APP_VUE_FILE: TemplateFile = { name: 'app.vue', dest: 'merge into `app/app.vue`', needs: ['siteName'], content: NUXT_APP_VUE }
const NUXT_ERROR_VUE_FILE: TemplateFile = { name: 'error.vue', dest: '`app/error.vue`', needs: ['landingPath'], content: NUXT_ERROR_VUE }
const NUXT_PAGES_INDEX_FILE: TemplateFile = { name: 'pages-index.vue', dest: '`app/pages/index.vue`', needs: ['landingPath', 'ogLocaleMap', 'siteName'], content: NUXT_PAGES_INDEX }
const NUXT_LANG_INDEX_FILE: TemplateFile = { name: '[language]-index.vue', dest: '`app/pages/[language]/index.vue`', needs: ['landingPath', 'siteName'], content: NUXT_LANG_INDEX }
const NUXT_PAGE_EXAMPLE_FILE: TemplateFile = { name: '[language]-page-example.vue', dest: '`app/pages/[language]/<name>.vue`, renamed per route', content: NUXT_PAGE_EXAMPLE }

/** Copy-paste references per framework and render mode. Manually merged, never placed. */
function templatesFor(framework: Framework, render: Render | undefined): TemplateFile[] {
  if (framework === 'next') {
    const layout: TemplateFile = { name: '[language]-layout.tsx', dest: '`app/[language]/layout.tsx` (`[language]` matches `localeParam`)', needs: ['baseUrl', 'localeParam', 'siteName'], content: nextLayoutTs(render ?? 'server') }
    const sitemap: TemplateFile = { name: 'sitemap.ts', dest: '`app/sitemap.ts`', needs: ['baseUrl'], content: nextSitemapTs(render ?? 'server') }
    const robots: TemplateFile = { name: 'robots.ts', dest: '`app/robots.ts`', needs: ['baseUrl'], content: nextRobotsTs(render ?? 'server') }
    const manifest: TemplateFile = { name: 'manifest.ts', dest: '`app/manifest.ts`', needs: ['siteName'], content: nextManifestTs(render ?? 'server') }
    if (render === 'static') {
      return [TSCONFIG, ENV_NEXT_FILE, NEXT_CONFIG_STATIC_FILE, layout, NEXT_PAGE_EXAMPLE_FILE, NEXT_ROOT_LAYOUT_FILE, NEXT_ROOT_PAGE_FILE, NEXT_ROOT_REDIRECT_FILE, NEXT_LANG_ROOT_PAGE_FILE, NEXT_LOCALE_BOUNCE_FILE, sitemap, robots, manifest, NEXT_NOT_FOUND_FILE, NEXT_NOT_FOUND_LOCALE_FILE, NGINX_NEXT_FILE]
    }
    return [TSCONFIG, ENV_NEXT_FILE, NEXT_PROXY_FILE, layout, NEXT_PAGE_EXAMPLE_FILE, sitemap, robots, manifest, NEXT_NOT_FOUND_FILE, NEXT_NOT_FOUND_LOCALE_FILE]
  }
  if (framework === 'nuxt') {
    const config: TemplateFile = { name: 'nuxt.config.ts', dest: 'merge into root `nuxt.config.ts`', content: nuxtConfigTs(render ?? 'server') }
    if (render === 'static') {
      return [config, ENV_NUXT_FILE, NUXT_APP_VUE_FILE, NUXT_ERROR_VUE_FILE, NUXT_PAGES_INDEX_FILE, NUXT_LANG_INDEX_FILE, NUXT_PAGE_EXAMPLE_FILE, NUXT_SITEMAP_FILE, NUXT_ROBOTS_FILE, NUXT_WEBMANIFEST_FILE, NGINX_NUXT_FILE]
    }
    return [config, ENV_NUXT_FILE, NUXT_MIDDLEWARE_FILE, NUXT_APP_VUE_FILE, NUXT_ERROR_VUE_FILE, NUXT_PAGE_EXAMPLE_FILE, NUXT_SITEMAP_FILE, NUXT_ROBOTS_FILE, NUXT_WEBMANIFEST_FILE]
  }
  return [TSCONFIG, ENV_VITE_FILE]
}

export { templatesFor }
export type { Framework, Render, TemplateFile }
