/**
 * The framework-agnostic core: dictionary types, `defineI18n`, lookup helpers,
 * locale utilities. Everything here is pure — no React, no Next.js, no
 * request state.
 *
 * Implementation lives in `./internal/*`; this file is the public surface.
 */
export { defineI18n } from './internal/createI18n.js'
export {
  createLocaleLoader,
  createLocaleSwitch,
  defineLazyI18n,
  type LocaleSwitch,
  type LocaleSwitchState,
} from './internal/lazy.js'
export { buildTranslator } from './internal/translator.js'
export {
  formatMessage,
  resolveMessage,
  resolveNode,
  missingKeysIn,
  flattenKeys,
  placeholdersIn,
  placeholderMismatches,
  isMessageTree,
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
export { selectPluralForm } from './internal/plural.js'
export { renderIcu, renderMessage, looksLikeIcu } from './internal/message.js'
export { pseudoLocalize } from './internal/pseudo.js'

export type {
  I18n,
  I18nConfig,
  LazyI18n,
  LocaleLabel,
  LocaleParams,
  MessageParams,
  MessageReport,
  MessageTree,
  MissingKeyInfo,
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
