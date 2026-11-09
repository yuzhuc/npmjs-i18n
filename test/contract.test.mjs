import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { defineI18n } from '../dist/esm/core.js'
import { I18nProvider, useTranslations } from '../dist/esm/react.js'
import messages from './fixtures/messages.mjs'

const i18n = defineI18n({ locales: ['en', 'zh'], defaultLocale: 'en', messages })

// --- hydration parity ----------------------------------------------------
// The prerendered HTML and the client must be built from the same messages.
// Building the client from any other source leaves the server rendering raw
// keys while the client has translations, which is the mismatch below.

function Greeting() {
  const t = useTranslations(i18n)
  return createElement('p', null, t('common.title'))
}

function renderWith(locale) {
  return renderToStaticMarkup(
    createElement(I18nProvider, { locale, messages: i18n.getMessages(locale) }, createElement(Greeting))
  )
}

test('server render of a [locale] layout emits translated text, not keys', () => {
  assert.equal(renderWith('zh'), '<p>你好</p>')
  assert.equal(renderWith('en'), '<p>Hello</p>')
  assert.ok(!renderWith('zh').includes('common.title'))
})

// --- server/client fallback parity --------------------------------------
// The server and the provider must resolve a key the same way, or the
// prerendered HTML and the hydrated client disagree on the text.

test('client falls back to the default locale exactly like the server', () => {
  const gappy = defineI18n({
    locales: ['en', 'zh'],
    defaultLocale: 'en',
    messages: { en: { only: { en: 'English only' } }, zh: {} },
  })

  function Client() {
    const t = useTranslations(gappy)
    return createElement('p', null, t('only.en'))
  }

  const rendered = renderToStaticMarkup(
    createElement(
      I18nProvider,
      { locale: 'zh', messages: gappy.getMessages('zh'), defaultMessages: gappy.defaultMessages },
      createElement(Client)
    )
  )

  const serverText = gappy.createTranslator('zh')('only.en')
  assert.equal(serverText, 'English only')
  assert.equal(rendered, '<p>English only</p>', 'client must not render the raw key')
})

test('the provider accepts `dictionary` as an alias of `messages`', () => {
  const html = renderToStaticMarkup(
    createElement(
      I18nProvider,
      { locale: 'zh', dictionary: i18n.getMessages('zh') },
      createElement(Greeting)
    )
  )
  assert.equal(html, '<p>你好</p>')
})

test('getI18n exposes `dict` alongside `dictionary`', async () => {
  const { getI18n } = await import('../dist/esm/next.js')
  const result = await getI18n({ locale: 'zh' }, i18n)
  assert.equal(result.dict, result.dictionary)
  assert.equal(result.dict.common.title, '你好')
})

test('getBaseUrl falls back to NEXT_PUBLIC_SITE_DOMAIN', async () => {
  const { getBaseUrl } = await import('../dist/esm/seo.js')
  const previous = process.env.NEXT_PUBLIC_SITE_DOMAIN
  process.env.NEXT_PUBLIC_SITE_DOMAIN = 'example.com'
  try {
    assert.equal(getBaseUrl(), 'https://example.com')
    assert.equal(getBaseUrl('other.com'), 'https://other.com', 'the argument wins')
  } finally {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_SITE_DOMAIN
    else process.env.NEXT_PUBLIC_SITE_DOMAIN = previous
  }
})
