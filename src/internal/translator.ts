import { resolveMessage, resolveNode } from './dictionary.js'
import { renderMessage } from './message.js'
import type { MessageTree, MissingKeyInfo, TFunction, TranslateOptions, Values } from './types.js'

/**
 * Builds a `t()` over a raw dictionary. `namespace` makes keys relative to a
 * subtree, `fallback` supplies missing messages per key, and `options` drive
 * plurals / selects / number formatting.
 */
export function buildTranslator(
  messages: MessageTree,
  namespace?: string,
  fallback?: MessageTree,
  locale?: string,
  onMissing?: (info: MissingKeyInfo) => void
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
  // Keys are caller-fed, so the map is bounded like every other such cache:
  // a server rendering `t(params.slug)` must not grow it forever.
  const TEMPLATE_CACHE_LIMIT = 2000
  const templates = new Map<string, string | null>()

  return (key: string, values?: Values, options?: TranslateOptions): string => {
    let template = templates.get(key)
    if (template === undefined) {
      template =
        (root === undefined ? undefined : resolveMessage(root as MessageTree, key)) ??
        (usableFallback === undefined ? undefined : resolveMessage(usableFallback, key)) ??
        null
      if (templates.size >= TEMPLATE_CACHE_LIMIT) templates.clear()
      templates.set(key, template)
      // Inside the cache miss, so a missing key is reported once, not on every render.
      if (template === null) {
        onMissing?.({ locale: language, key: namespace === undefined ? key : `${namespace}.${key}` })
      }
    }

    if (template === null) {
      // The last resort after the fallback dictionary; `onMissing` was
      // already reported on the cache miss above, default or not.
      if (options?.defaultValue === undefined) return key
      return renderMessage(options.defaultValue, values, options, language)
    }
    return renderMessage(template, values, options, language)
  }
}
