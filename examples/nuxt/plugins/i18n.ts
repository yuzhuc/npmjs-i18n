import { defineNuxtPlugin } from '#imports'
import { createNuxtI18nPlugin } from '@yuzhuc/i18n/nuxt'
import { i18n } from '~/i18n'

export default defineNuxtPlugin(createNuxtI18nPlugin(i18n))
