import test from 'node:test'
import assert from 'node:assert/strict'
import { defineI18n } from '../dist/esm/core.js'
import { localeHead } from '../dist/esm/head.js'

const messages = { site: { title: 'Home' } }
const i18n = defineI18n({
  locales: ['en', 'zh', 'ar'],
  defaultLocale: 'en',
  messages: { en: messages, zh: { site: { title: '首页' } }, ar: { site: { title: 'الرئيسية' } } },
})

const head = localeHead(i18n, {
  locale: 'zh',
  path: '/home',
  baseUrl: 'https://example.com',
  siteName: 'Demo',
  title: '首页',
  description: '欢迎',
  image: { url: '/og.png', width: 1200, height: 630, alt: 'Demo' },
  ogLocaleMap: { en: 'en_US', zh: 'zh_CN' },
  website: { alternateName: '演示站' },
})

test('html attributes follow the locale', () => {
  assert.deepEqual(head.htmlAttrs, { lang: 'zh', dir: 'ltr' })
  const arabic = localeHead(i18n, { locale: 'ar', path: '/home' })
  assert.deepEqual(arabic.htmlAttrs, { lang: 'ar', dir: 'rtl' })
})

test('canonical points at the current locale, hreflang at every one', () => {
  assert.deepEqual(head.link[0], { rel: 'canonical', href: 'https://example.com/zh/home' })
  const languages = Object.fromEntries(
    head.link.filter((link) => link.hreflang !== undefined).map((link) => [link.hreflang, link.href])
  )
  assert.deepEqual(languages, {
    en: 'https://example.com/en/home',
    zh: 'https://example.com/zh/home',
    ar: 'https://example.com/ar/home',
    'x-default': 'https://example.com/en/home',
  })
})

test('Open Graph and Twitter tags carry locale and image', () => {
  const find = (name) => head.meta.find((entry) => (entry.property ?? entry.name) === name)?.content
  assert.equal(head.title, '首页')
  assert.equal(find('description'), '欢迎')
  assert.equal(find('og:locale'), 'zh_CN')
  assert.equal(find('og:locale:alternate'), 'en_US')
  assert.equal(find('og:image'), 'https://example.com/og.png')
  assert.equal(find('og:image:width'), '1200')
  assert.equal(find('twitter:image'), 'https://example.com/og.png')
})

test('website and extra JSON-LD become script tags', () => {
  assert.equal(head.script.length, 1)
  assert.ok(head.script[0].innerHTML.includes('"@type":"WebSite"'))

  const withExtra = localeHead(i18n, {
    locale: 'en',
    path: '/home',
    jsonLd: [{ '@type': 'Organization', name: 'Demo' }],
  })
  assert.equal(withExtra.script.length, 1)
  assert.ok(withExtra.script[0].innerHTML.includes('Organization'))
})

test('noIndex adds a robots meta and nothing else changes', () => {
  const blocked = localeHead(i18n, { locale: 'en', path: '/secret', noIndex: true })
  const robots = blocked.meta.find((entry) => entry.name === 'robots')
  assert.equal(robots?.content, 'noindex, nofollow')
  assert.equal(
    localeHead(i18n, { locale: 'en', path: '/secret' }).meta.some((entry) => entry.name === 'robots'),
    false
  )
})

test('an empty baseUrl keeps URLs relative', () => {
  const relative = localeHead(i18n, { locale: 'en', path: '/home' })
  assert.equal(relative.link[0].href, '/en/home')
})
test('localeHead puts the canonical on the locale host', () => {
  const domainHead = localeHead(i18n, {
    locale: 'zh',
    path: '/home',
    baseUrl: 'https://example.com',
    domains: [
      { domain: 'en.example.com', defaultLocale: 'en' },
      { domain: 'zh.example.com', defaultLocale: 'zh' },
    ],
  })
  assert.deepEqual(domainHead.link[0], { rel: 'canonical', href: 'https://zh.example.com/home' })
})
test('website without a siteName emits no WebSite node', () => {
  const nameless = localeHead(i18n, { locale: 'en', path: '/home', website: {} })
  assert.equal(nameless.script.length, 0)
})

test('twitter card falls back to summary without an image', () => {
  const plain = localeHead(i18n, { locale: 'en', path: '/home', baseUrl: 'https://example.com' })
  const card = plain.meta.find((entry) => entry.name === 'twitter:card')
  assert.equal(card.content, 'summary')
  const withImage = head.meta.find((entry) => entry.name === 'twitter:card')
  assert.equal(withImage.content, 'summary_large_image')
})