import { createLocaleMiddleware } from '@yuzhuc/i18n/next'
import { i18n } from './i18n'

// No matcher: the middleware skips assets and /api itself.
export const proxy = createLocaleMiddleware(i18n, { landingPath: '/dashboard' })
