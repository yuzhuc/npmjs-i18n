import { defineI18n } from '@yuzhuc/i18n'
import { defaultLocale, displayNames, locales } from './config.js'
import en from './dictionaries/en.json'
import zh from './dictionaries/zh.json'

export const i18n = defineI18n({ locales, defaultLocale, messages: { en, zh }, displayNames })
export * from './config.js'
