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

function rulesFor(locale: string, ordinal = false): Intl.PluralRules {
  const cache = ordinal ? ordinalRules : cardinalRules
  const key = locale
  let rules = cache.get(key)
  if (rules === undefined) {
    rules = new Intl.PluralRules(locale, ordinal ? { type: 'ordinal' } : undefined)
    cache.set(key, rules)
  }
  return rules
}

export { rulesFor }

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

const PLURAL_FORM = /^(zero|one|two|few|many|other):(.*)$/

/** Parsed `one:…|other:…` forms, or null when the message has none. */
type Forms = Record<string, string> | null

const formCache = new Map<string, Forms>()

function formsOf(text: string): Forms {
  let forms = formCache.get(text)
  if (forms !== undefined) return forms

  let parsed: Record<string, string> | null = null
  for (const part of text.split('|')) {
    const match = PLURAL_FORM.exec(part)
    if (match === null) continue
    parsed ??= {}
    parsed[match[1]] = match[2]
  }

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
