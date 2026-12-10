import { getI18n } from '@yuzhuc/i18n/next'
import { i18n } from '../../i18n'

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { t } = await getI18n(params, i18n)
  return (
    <main>
      <h1>{t('home.title')}</h1>
      <p>{t('home.intro', { name: 'Ada' })}</p>
    </main>
  )
}
