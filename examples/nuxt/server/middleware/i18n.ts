import { createLocaleServerMiddleware } from '@yuzhuc/i18n/nuxt'
import { i18n } from '~/i18n'

export default createLocaleServerMiddleware(i18n)
