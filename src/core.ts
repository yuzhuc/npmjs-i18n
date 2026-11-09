/**
 * The framework-agnostic core: dictionary types, `defineI18n`, lookup helpers,
 * locale utilities. Everything here is pure — no React, no Next.js, no
 * request state.
 *
 * Implementation lives in `./internal/*`; this file is the public surface.
 */
export { defineI18n } from './internal/createI18n.js'
export { buildTranslator } from './internal/translator.js'
export {
  formatMessage,
  interpolate,
  resolveMessage,
  resolveNode,
  getNestedValue,
  missingKeysIn,
  deepCompareKeys,
  flattenKeys,
  placeholdersIn,
  placeholderMismatches,
  type KeyPath,
} from './internal/dictionary.js'
export {
  getLocaleDirection,
  isRTL,
  normalizeLocaleTag,
  rtlLocales,
  makeLocaleResolver,
  type RTLLocale,
} from './internal/locale.js'
/** The name a hand-written layer tends to use for `getLocaleDirection`. */
export { getLocaleDirection as getTextDirection } from './internal/locale.js'
export { selectPluralForm } from './internal/plural.js'
export { renderIcu, renderMessage, looksLikeIcu } from './internal/message.js'

export type {
  I18n,
  I18nConfig,
  LocaleLabel,
  LocaleParams,
  MessageParams,
  MessageReport,
  MessageTree,
  PathValue,
  PlaceholderMismatch,
  MessagesAt,
  MessagesByLocale,
  TFunction,
  TranslateOptions,
  TranslatorFor,
  Values,
  ValuesFor,
  Widen,
} from './internal/types.js'
export type { KeysOf, KeysUnder, NamespaceOf } from './internal/types.js'
export type {
  Dictionary,
  DictionaryKeys,
  TranslationKey,
  TranslationVars,
  NestedKeyOf,
} from './internal/types.js'
