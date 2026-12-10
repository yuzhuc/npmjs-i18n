import type { ReactNode } from 'react'
import { notFound } from 'next/navigation'
import { getI18n, getI18nLocaleOrNull, i18nStaticParams } from '@yuzhuc/i18n/next'
import { I18nProvider } from '@yuzhuc/i18n/react'
import { getLocaleDirection } from '@yuzhuc/i18n'
import { i18n } from '../../i18n'

export const generateStaticParams = i18nStaticParams(i18n)

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ locale: string }>
}) {
  // Unknown locale -> 404: never render the default language under a foreign URL.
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
