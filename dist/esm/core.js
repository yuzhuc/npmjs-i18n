export { defineI18n } from './internal/createI18n.js';
export { createLocaleLoader, createLocaleSwitch, defineLazyI18n, } from './internal/lazy.js';
export { buildTranslator } from './internal/translator.js';
export { formatMessage, resolveMessage, resolveNode, missingKeysIn, flattenKeys, placeholdersIn, placeholderMismatches, isMessageTree, } from './internal/dictionary.js';
export { getLocaleDirection, isRTL, normalizeLocaleTag, rtlLocales, makeLocaleResolver, } from './internal/locale.js';
export { selectPluralForm } from './internal/plural.js';
export { renderIcu, renderMessage, looksLikeIcu } from './internal/message.js';
export { pseudoLocalize } from './internal/pseudo.js';
