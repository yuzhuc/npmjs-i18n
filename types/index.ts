import {
  createLocaleLoader,
  createLocaleSwitch,
  defineI18n,
  defineLazyI18n,
} from '../dist/esm/core.js'
import { getI18n } from '../dist/esm/next.js'
import { createIsrPlan, createSsgPlan } from '../dist/esm/render.js'
import {
  useDictionary,
  useLazyLocale,
  useTrans,
  useTranslations,
  useTranslator,
} from '../dist/esm/react.js'
import {
  hostForLocale,
  switchDomainUrl,
  type LocaleDomain,
} from '../dist/esm/routing.js'

const i18n = defineI18n({
  locales: ['en', 'zh'] as const,
  defaultLocale: 'en',
  messages: {
    en: {
      common: {
        title: 'Hello',
        greeting: 'Hi {name}',
        items: '{count, plural, one {# item} other {# items}}',
        when: 'at {d, date, short}',
        nested: '{count, plural, one {{name} replied} other {#}}',
      },
      home: { heading: 'Welcome' },
    },
    zh: {
      common: {
        title: '你好',
        greeting: '你好 {name}',
        items: '{count, plural, other {# 个项目}}',
        when: '在 {d, date, short}',
        nested: '{count, plural, other {{name} 回复了}}',
      },
      home: { heading: '欢迎' },
    },
  },
})

// --- typed keys ---------------------------------------------------------

const t = i18n.createTranslator('en')
t('common.title')
t('common.greeting', { name: 'Ada' })
// @ts-expect-error - a typo in the key must not type-check
t('common.titel')
// @ts-expect-error - a namespace path is not a message key
t('common')

const scoped = i18n.createTranslator('en', 'home')
scoped('heading')
// @ts-expect-error - keys inside a namespace are relative to it
scoped('home.heading')

// --- typed placeholder values -------------------------------------------

// @ts-expect-error - the message has a placeholder, so values is required
t('common.greeting')
// @ts-expect-error - `name` is required once values is passed
t('common.greeting', {})
// @ts-expect-error - the message has no `nome` placeholder
t('common.greeting', { nome: 'Ada' })
// @ts-expect-error - placeholder values are strings or numbers
t('common.greeting', { name: true })
// `count` is fed through options.count, so it stays optional in values.
t('common.items', {}, { count: 2 })
t('common.items', { count: 2 })
// @ts-expect-error - `items` only has the `count` placeholder
t('common.items', { item: 'x' })

// A Date reaches ICU `{d, date}` without a cast.
t('common.when', { d: new Date() }, { timeZone: 'UTC' })
// `getMessages` keeps the dictionary type, like `useDictionary(i18n)`.
i18n.getMessages('zh').common.title
// @ts-expect-error - unknown key on the returned dictionary
i18n.getMessages('zh').common.nope

// A placeholder inside the first plural branch is still found.
t('common.nested', { name: 'Ada' })
// @ts-expect-error - `name` is required even though it sits inside a branch
t('common.nested', {})

// --- typed React hook ---------------------------------------------------

useTranslations(i18n)('common.title')
// @ts-expect-error - unknown key
useTranslations(i18n)('common.titlee')

useTranslations(i18n, 'home')('heading')
// @ts-expect-error - 'heading' lives in 'home', not at the root
useTranslations(i18n, 'home')('common.title')

// --- locale literal types ----------------------------------------------

// @ts-expect-error - only declared locales are accepted
i18n.createTranslator('fr')

const locales = i18n.locales
const firstLocale: 'en' | 'zh' = locales[0]
void firstLocale

// --- dictionary parity --------------------------------------------------
// Every locale must carry the same key set as the default one, so a missing
// translation fails the build instead of rendering a raw key at runtime.

// @ts-expect-error - zh is missing `b`
defineI18n({
  locales: ['en', 'zh'] as const,
  defaultLocale: 'en',
  messages: { en: { a: 'A', b: 'B' }, zh: { a: 'A' } },
})

// @ts-expect-error - zh has a key en does not
defineI18n({
  locales: ['en', 'zh'] as const,
  defaultLocale: 'en',
  messages: { en: { a: 'A' }, zh: { a: 'A', b: 'B' } },
})

// Same keys, different values, is fine.
defineI18n({
  locales: ['en', 'zh'] as const,
  defaultLocale: 'en',
  messages: { en: { a: 'A' }, zh: { a: '啊' } },
})

// --- typed useDictionary -------------------------------------------------
const dictionary = useDictionary(i18n)
dictionary.common.title
// @ts-expect-error - unknown key
dictionary.common.nope

// --- widened dictionary reads -------------------------------------------
// The keys come from the default dictionary, but the values are the *current*
// locale's text, so they must not stay narrowed to English literals.

const zhDictionary = i18n.getMessages('zh')
// @ts-expect-error - values are widened to string, not `'Hello'`
const narrowed: 'Hello' = zhDictionary.common.title
void narrowed

async function readThroughGetI18n() {
  const { dictionary } = await getI18n({ locale: 'zh' }, i18n)
  // @ts-expect-error - same widening through the Next.js helper
  const alsoNarrowed: 'Hello' = dictionary.common.title
  return alsoNarrowed
}
void readThroughGetI18n

// --- render plans --------------------------------------------------------
// `dynamicParams` is a literal per mode, so it can go straight into a Next
// `export const dynamicParams`.

const ssgPlan = createSsgPlan(i18n, { paths: ['/'] })
const ssgDynamic: false = ssgPlan.dynamicParams
void ssgDynamic
// @ts-expect-error - SSG never renders on demand
const ssgWidened: true = ssgPlan.dynamicParams
void ssgWidened

const isrPlan = createIsrPlan(i18n, { paths: ['/'] })
const isrDynamic: true = isrPlan.dynamicParams
void isrDynamic

const fromPlan = ssgPlan.params[0]
const localeFromPlan: string = fromPlan.locale
void localeFromPlan

// --- typed useTranslator / useTrans ----------------------------------------

useTranslator(i18n, 'home').t('heading')
// @ts-expect-error - scoped translator rejects root keys
useTranslator(i18n, 'home').t('home.heading')

const scopedTrans = useTrans(i18n, 'home')
scopedTrans('heading')
// @ts-expect-error - scoped trans rejects root keys
scopedTrans('home.heading')
useTrans(i18n)('common.title')
// --- lazy dictionaries ---------------------------------------------------
// Only the default dictionary ships; the rest load through 'registerMessages'.
// Key types still come from the default dictionary, exactly like 'defineI18n'.

const lazy = defineLazyI18n({
  locales: ['en', 'zh'] as const,
  defaultLocale: 'en',
  messages: {
    en: {
      common: { title: 'Hello', greeting: 'Hi {name}' },
    },
  },
  onMissing: (info) => {
    const locale: string = info.locale
    const key: string = info.key
    void locale
    void key
  },
})

const lazyT = lazy.createTranslator('en')
lazyT('common.title')
lazyT('common.greeting', { name: 'Ada' })
// @ts-expect-error - a typo in the key must not type-check
lazyT('common.titel')
// @ts-expect-error - only declared locales are accepted
lazy.createTranslator('fr')

lazy.isLoaded('zh')
lazy.registerMessages('zh', { common: { title: 'ZH title', greeting: 'ZH hi {name}' } })

// 'const L' infers literal locales even without 'as const'.
const inferred = defineLazyI18n({
  locales: ['en', 'zh'],
  defaultLocale: 'en',
  messages: { en: { a: 'A' } },
})
const inferredLocale: 'en' | 'zh' = inferred.locales[1]
void inferredLocale
// @ts-expect-error - inference keeps the locale union narrow
inferred.createTranslator('fr')
// --- empty dictionaries --------------------------------------------------
// `yuc-i18n init` scaffolds empty dictionaries; `t()` stays usable (loosely
// typed) until the first keys land, instead of collapsing to `never`.

const empty = defineI18n({
  locales: ['en', 'zh'] as const,
  defaultLocale: 'en',
  messages: { en: {}, zh: {} },
  onMissing: () => {},
})
const emptyT = empty.createTranslator('en')
emptyT('anything')
emptyT('anything', { whatever: 1 })
const emptyScoped = empty.createTranslator('en', 'ns')
emptyScoped('anything')

// --- lazy loading helpers --------------------------------------------------

const loadLocale = createLocaleLoader(lazy, async () => ({ default: { common: { title: 'T' } } }))
const localeSwitch = createLocaleSwitch({ initialLocale: 'en' as const, loadLocale })
localeSwitch.switchLocale('zh')
// @ts-expect-error - only declared locales switch
localeSwitch.switchLocale('fr')

const lazyState = useLazyLocale(localeSwitch)
const lazyLocale: 'en' | 'zh' = lazyState.locale
void lazyLocale

// --- domain routing --------------------------------------------------------

const hostDomains: readonly LocaleDomain<'en' | 'zh'>[] = [
  { domain: 'en.example.com', defaultLocale: 'en' },
  { domain: 'zh.example.com', defaultLocale: 'zh' },
]
hostForLocale('zh', hostDomains)
switchDomainUrl(i18n, 'en.example.com', '/home', 'zh', { domains: hostDomains })
// @ts-expect-error - 'fr' was never declared
switchDomainUrl(i18n, 'en.example.com', '/home', 'fr', { domains: hostDomains })