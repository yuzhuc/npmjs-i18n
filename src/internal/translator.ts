import { resolveMessage, resolveNode } from './dictionary.js'
import { renderMessage } from './message.js'
import type { MessageTree, TFunction, TranslateOptions, Values } from './types.js'

/**
 * Builds a `t()` over a raw dictionary. `namespace` makes keys relative to a
 * subtree, `fallback` supplies missing messages per key, and `options` drive
 * plurals / selects / number formatting.
 */
export function buildTranslator(
  messages: MessageTree,
  namespace?: string,
  fallback?: MessageTree,
  locale?: string
): TFunction {
  const root = namespace === undefined ? messages : resolveNode(messages, namespace)
  if (namespace !== undefined && (root === undefined || typeof root === 'string')) {
    throw new Error(`[i18n] namespace "${namespace}" is not an object in this dictionary.`)
  }

  const fallbackRoot = namespace === undefined ? fallback : fallback && resolveNode(fallback, namespace)
  const language = locale ?? 'en'
  const usableFallback =
    fallback === messages || fallbackRoot === undefined || typeof fallbackRoot === 'string'
      ? undefined
      : fallbackRoot

  // Dotted lookups split the key and walk the tree on every call; the dictionary
  // is fixed, so remembering each key's template removes that from the hot path.
  const templates = new Map<string, string | null>()

  return (key: string, values?: Values, options?: TranslateOptions): string => {
    let template = templates.get(key)
    if (template === undefined) {
      template =
        (root === undefined ? undefined : resolveMessage(root as MessageTree, key)) ??
        (usableFallback === undefined ? undefined : resolveMessage(usableFallback, key)) ??
        null
      templates.set(key, template)
    }

    if (template === null) return key
    return renderMessage(template, values, options, language)
  }
}
