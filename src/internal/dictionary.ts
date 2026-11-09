import type { MessageTree, Values } from './types.js'
import { stripQuoted } from './message.js'

export const hasOwn = (target: object, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(target, key)

/** Accepts a dotted path or an already-split key array. */
export type KeyPath = string | readonly string[]

const toParts = (key: KeyPath): readonly string[] =>
  typeof key === 'string' ? key.split('.') : key

function walkNode(messages: MessageTree, key: KeyPath): string | MessageTree | undefined {
  let node: string | MessageTree = messages
  for (const part of toParts(key)) {
    if (typeof node !== 'object' || !hasOwn(node, part)) return undefined
    node = node[part]
  }
  return node
}

/**
 * Looks a dotted key up and returns whatever sits there: a message string or a
 * namespace object. Aliased as `getNestedValue` for code migrating from a
 * hand-written i18n layer.
 */
export function resolveNode(
  messages: MessageTree,
  key: KeyPath
): string | MessageTree | undefined {
  return walkNode(messages, key)
}

export const getNestedValue = resolveNode

/** Looks a message up by dotted key; undefined for namespaces and missing keys. */
export function resolveMessage(messages: MessageTree, key: KeyPath): string | undefined {
  const node = walkNode(messages, key)
  return typeof node === 'string' ? node : undefined
}

/**
 * Replaces `{name}` placeholders. Unknown placeholders are left untouched, so a
 * partially filled template still shows what is missing instead of blanking it.
 * Aliased as `interpolate` for code migrating from a hand-written layer.
 */
export function formatMessage(template: string, values?: Values): string {
  if (!values) return template
  return template.replace(/\{(\w+)\}/g, (raw, name: string) =>
    hasOwn(values, name) ? String(values[name]) : raw
  )
}

export const interpolate = formatMessage

/**
 * Dotted paths present in `reference` but unusable in `target` — either absent,
 * or present with the wrong shape (a message where the reference has a
 * namespace, or the reverse). Shape mismatches matter because a namespace read
 * as a message silently renders the raw key.
 */
export function missingKeysIn(reference: MessageTree, target: MessageTree): string[] {
  const missing: string[] = []
  const visit = (ref: MessageTree, tgt: MessageTree, path: string) => {
    for (const key of Object.keys(ref)) {
      const full = path ? `${path}.${key}` : key
      if (!hasOwn(tgt, key)) {
        missing.push(full)
        continue
      }
      const expected = ref[key]
      const actual = tgt[key]
      if (typeof expected === 'object' && typeof actual === 'object') {
        visit(expected, actual, full)
      } else if (typeof expected !== typeof actual) {
        missing.push(full)
      }
    }
  }
  visit(reference, target, '')
  return missing
}

export const deepCompareKeys = missingKeysIn

/** Every dotted leaf path of a dictionary. */
export function flattenKeys(messages: MessageTree, prefix = ''): string[] {
  const keys: string[] = []
  for (const key of Object.keys(messages)) {
    const full = prefix ? `${prefix}.${key}` : key
    const value = messages[key]
    if (typeof value === 'string') keys.push(full)
    else keys.push(...flattenKeys(value, full))
  }
  return keys
}

/** `{name}` / `{name, plural, …}` placeholder names used by a message. */
export function placeholdersIn(message: string): string[] {
  const names = new Set<string>()
  for (const match of stripQuoted(message).matchAll(/\{\s*([A-Za-z0-9_][\w.-]*)\s*(?=[,}])/g)) {
    names.add(match[1])
  }
  return [...names]
}

/**
 * Messages whose placeholders disagree with the reference dictionary's.
 *
 * Key parity alone still lets a translation drop `{name}` — the page renders a
 * sentence with the value missing, and nothing warns. This is the same idea as
 * `missingKeysIn`, one level down.
 */
export function placeholderMismatches(
  reference: MessageTree,
  target: MessageTree
): Array<{ key: string; missing: string[]; surplus: string[] }> {
  const result: Array<{ key: string; missing: string[]; surplus: string[] }> = []

  const visit = (ref: MessageTree, tgt: MessageTree, path: string) => {
    for (const key of Object.keys(ref)) {
      const full = path ? `${path}.${key}` : key
      if (!hasOwn(tgt, key)) continue
      const expected = ref[key]
      const actual = tgt[key]
      if (typeof expected === 'object' && typeof actual === 'object') {
        visit(expected, actual, full)
        continue
      }
      if (typeof expected !== 'string' || typeof actual !== 'string') continue

      const want = placeholdersIn(expected)
      const got = placeholdersIn(actual)
      const missing = want.filter((name) => !got.includes(name))
      const surplus = got.filter((name) => !want.includes(name))
      if (missing.length > 0 || surplus.length > 0) result.push({ key: full, missing, surplus })
    }
  }

  visit(reference, target, '')
  return result
}
