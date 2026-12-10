/**
 * Plural rules come from `Intl.PluralRules`, which ships the CLDR data the
 * platform already has. A hand-written table is tempting but wrong past the
 * languages you happened to test: `fr` selects `one` at 0 and `many` at
 * 1,000,000, `cs` needs `few`, `pt` treats 0 as `one`. Intl gets all of it.
 *
 * Instances are cached because constructing one is not free and `t()` runs on
 * every render. Two maps rather than one keyed map: building the key string on
 * every call was measurable.
 */
const cardinalRules = new Map<string, Intl.PluralRules>()
const ordinalRules = new Map<string, Intl.PluralRules>()

// Locales can come from caller-fed options: bound like every other such cache.
const RULE_CACHE_LIMIT = 200

function rulesFor(locale: string, ordinal = false): Intl.PluralRules {
  const cache = ordinal ? ordinalRules : cardinalRules
  const key = locale
  let rules = cache.get(key)
  if (rules === undefined) {
    rules = new Intl.PluralRules(locale, ordinal ? { type: 'ordinal' } : undefined)
    if (cache.size >= RULE_CACHE_LIMIT) cache.clear()
    cache.set(key, rules)
  }
  return rules
}

/**
 * `Intl.PluralRules.select` is the expensive call in this file — hundreds of
 * nanoseconds, against tens for a map lookup — and a UI renders the same few
 * counts over and over (`0`, `1`, a page size). The category is a pure
 * function of (locale, count), so it is worth remembering per locale.
 *
 * Bounded by clearing rather than evicting: an eviction policy would need
 * bookkeeping that costs more than the lookup it saves, and a table that hits
 * the cap is holding counts unlikely to repeat anyway.
 */
const PLURAL_CACHE_LIMIT = 200
const cardinalCategories = new Map<string, Map<number, string>>()
const ordinalCategories = new Map<string, Map<number, string>>()

/**
 * The CLDR plural category for `count`. Safe to memoize: `select` has no state.
 * `-0` and `0` share a map key (SameValueZero); Intl treats them as the same
 * plural operand.
 */
export function pluralCategory(locale: string, count: number, ordinal = false): string {
  const caches = ordinal ? ordinalCategories : cardinalCategories
  let perLocale = caches.get(locale)
  if (perLocale === undefined) {
    perLocale = new Map()
    if (caches.size >= RULE_CACHE_LIMIT) caches.clear()
    caches.set(locale, perLocale)
  }

  let category = perLocale.get(count)
  if (category === undefined) {
    category = rulesFor(locale, ordinal).select(count)
    if (perLocale.size >= PLURAL_CACHE_LIMIT) perLocale.clear()
    perLocale.set(count, category)
  }
  return category
}

/** Inline `one:…|other:…` form head; shared with pseudo-localization. */
export const PLURAL_FORM = /^(zero|one|two|few|many|other):(.*)$/

/** Parsed `one:…|other:…` forms, or null when the message has none. */
type Forms = Record<string, string> | null

// Same bound as the parsed-template cache: the key set is caller-fed.
const FORM_CACHE_LIMIT = 2000

const formCache = new Map<string, Forms>()

/**
 * Splits `one:X|other:Y` on top-level `|` only: a pipe inside `{braces}` or
 * an ICU `'quoted'` section belongs to the form body. Quote handling mirrors
 * the renderer's, so the split and the render agree on what is quoted.
 */
export function splitForms(text: string): string[] {
  const parts: string[] = []
  let depth = 0
  let current = ''

  for (let i = 0; i < text.length; i++) {
    const char = text[i]

    if (char === "'") {
      current += char
      if (text[i + 1] === "'") {
        current += text[i + 1]
        i++
        continue
      }
      const next = text[i + 1]
      if (next === '{' || next === '}' || next === '#') {
        const close = text.indexOf("'", i + 1)
        if (close !== -1) {
          current += text.slice(i + 1, close + 1)
          i = close
        }
      }
      continue
    }

    if (char === '{') depth++
    else if (char === '}' && depth > 0) depth--
    if (char === '|' && depth === 0) {
      parts.push(current)
      current = ''
      continue
    }
    current += char
  }

  parts.push(current)
  return parts
}

function formsOf(text: string): Forms {
  let forms = formCache.get(text)
  if (forms !== undefined) return forms

  let parsed: Record<string, string> | null = null
  // Parts and bodies are trimmed, so `one: a | other: b` works: only padding
  // goes away, never space inside a form body. A literal edge space stays
  // quoted: `one:' x'` keeps its space.
  for (const part of splitForms(text)) {
    const match = PLURAL_FORM.exec(part.trim())
    if (match === null) continue
    parsed ??= {}
    parsed[match[1]] = match[2].trim()
  }

  if (formCache.size >= FORM_CACHE_LIMIT) formCache.clear()
  formCache.set(text, parsed)
  return parsed
}

/**
 * Picks a plural form out of the inline `one:…|other:…` syntax.
 *
 * A message without `form:` prefixes is returned untouched, so `count` is
 * harmless on ordinary messages. A single form such as `other:{count} 个项目`
 * is still a plural message and has its prefix stripped.
 */
export function selectPluralForm(text: string, count: number, locale: string): string {
  const forms = formsOf(text)
  if (forms === null) return text

  const selected = pluralCategory(locale, count)
  return forms[selected] ?? forms.other ?? forms[Object.keys(forms)[0]] ?? text
}
