/**
 * Type-level contract for `Trans`: `id` is checked against the translator passed
 * in, so a namespace-scoped `t` rejects keys outside that namespace. Written in
 * JSX on purpose — `createElement(Trans, …)` cannot infer a generic component's
 * parameters, so the constraint would silently degrade to `string` there.
 */
import { defineI18n } from '../dist/esm/core.js'
import { Trans } from '../dist/esm/react-trans.js'
import { useTranslations } from '../dist/esm/react.js'

const i18n = defineI18n({
  locales: ['en'] as const,
  defaultLocale: 'en',
  messages: { en: { home: { banner: 'Read <b>this</b>.', named: 'Hi {name}, <b>welcome</b>' } } },
})

function Good() {
  const t = useTranslations(i18n, 'home')
  return <Trans t={t} id="banner" components={{ b: <strong /> }} />
}

function BadId() {
  const t = useTranslations(i18n, 'home')
  // @ts-expect-error - Trans.id must be a key of the scoped translator
  return <Trans t={t} id="nope" />
}

function RootKey() {
  const t = useTranslations(i18n, 'home')
  // @ts-expect-error - a root-level path is not valid inside the 'home' namespace
  return <Trans t={t} id="home.banner" />
}

void Good, BadId, RootKey


function PlaceholderMessage() {
  const t = useTranslations(i18n, 'home')
  // A translator whose message requires `values` must still fit `Trans.t`.
  return <Trans t={t} id="named" values={{ name: 'Ada' }} components={{ b: <strong /> }} />
}

void PlaceholderMessage
