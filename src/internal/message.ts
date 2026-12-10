/**
 * A small ICU MessageFormat implementation.
 *
 * It covers the subset i18n dictionaries actually use: `{name}`, `{n, number}`,
 * `{d, date}`, `{n, plural, …}`, `{n, selectordinal, …}`, `{v, select, …}`, and
 * `#` inside plural branches. Anything it cannot parse is left as literal text,
 * so a malformed message degrades visibly instead of throwing during render.
 *
 * Two syntaxes are accepted for plurals, because both exist in the wild:
 *
 *   ICU     `{count, plural, one {# item} other {# items}}`
 *   inline  `one:{count} item|other:{count} items`
 *
 * A message is parsed once into a node tree and cached: rendering a table of
 * 100 rows must not mean 100 rounds of regex and slicing.
 */
import type { TranslateOptions, Values } from './types.js'
import { pluralCategory, selectPluralForm } from './plural.js'
import { formatRelativeDate } from '../format.js'

type Resolver = (name: string) => string | number | Date | undefined

type RenderOptions = {
  /** Value `#` renders as, set by the enclosing plural branch. */
  pound?: number
  /** IANA zone for date/time placeholders. */
  timeZone?: string
}

type Branch = { name: string; nodes: Node[] }

type Node =
  /** Literal text; `#` is substituted when a plural encloses it. */
  | { kind: 'text'; value: string }
  /** Source kept verbatim — malformed or unsupported input. */
  | { kind: 'raw'; value: string }
  | { kind: 'arg'; name: string; raw: string }
  | {
      kind: 'format'
      name: string
      type: 'number' | 'date' | 'time'
      style: string
      raw: string
    }
  | {
      kind: 'plural'
      name: string
      ordinal: boolean
      offset: number
      /** `one`/`other`/… branches, keyed by CLDR category: no scan per render. */
      byCategory: Map<string, Branch>
      /** `=N` branches keyed by `=N`; empty when the message has none. */
      exact: Map<string, Branch>
      /** Precomputed: nearly every plural has an `other` branch. */
      other: Branch | undefined
      /** `=N` branches are rare; when absent the check is skipped entirely. */
      hasExact: boolean
    }
  | { kind: 'select'; name: string; branches: Branch[]; raw: string }

const BRACE_OPEN = /\{\s*([A-Za-z0-9_.-]+)\s*(?:,\s*([A-Za-z]+)\s*)?(?:,\s*)?/

/** Sentinel a quoted literal is replaced with while the template is parsed. */
const LITERAL = '\u0000'

/**
 * Whether the `'` at `index` starts an ICU quoted section.
 *
 * ICU's DOUBLE_OPTIONAL mode: only a quote before a syntax character opens a
 * quoted section. A plain apostrophe — `it's`, `l'article` — is literal text.
 * Treating every apostrophe as an opener swallows the rest of the message up
 * to the next one, which is how `{c, plural, one {it's fine} …}` used to lose
 * its branches.
 */
function opensQuote(text: string, index: number): boolean {
  const next = text[index + 1]
  return next === '{' || next === '}' || next === '#'
}

/**
 * Replaces quoted sections with placeholders before parsing.
 *
 * It has to happen over the whole template, not per text run: in `'{'` the
 * quote spans the `{` that would otherwise be read as a placeholder.
 */
function protectQuotes(template: string): { text: string; literals: string[] } {
  const literals: string[] = []
  let out = ''

  for (let i = 0; i < template.length; i++) {
    const char = template[i]

    if (char !== "'") {
      out += char
      continue
    }

    if (template[i + 1] === "'") {
      out += "'"
      i++
      continue
    }

    if (opensQuote(template, i)) {
      const close = template.indexOf("'", i + 1)
      // An unterminated quote is literal text, like the rest of the parser.
      if (close !== -1) {
        literals.push(template.slice(i + 1, close).replace(/''/g, "'"))
        out += `${LITERAL}${literals.length - 1}${LITERAL}`
        i = close
        continue
      }
    }

    out += char
  }

  return { text: out, literals }
}

const LITERAL_PATTERN = new RegExp(`${LITERAL}(\\d+)${LITERAL}`, 'g')

function restoreLiterals(text: string, literals: string[]): string {
  if (literals.length === 0) return text
  return text.replace(LITERAL_PATTERN, (_, index: string) => literals[Number(index)] ?? '')
}

/** Index of the `}` matching the `{` at `start`, honoring nesting. */
export function matchBrace(text: string, start: number): number {
  let depth = 0
  for (let i = start; i < text.length; i++) {
    const char = text[i]
    if (char === '{') depth++
    else if (char === '}') {
      depth--
      if (depth === 0) return i
    }
  }
  return -1
}

/** Splits `one {…} other {…}` style branches out of a plural/select body. */
export function readBranches(body: string): Array<{ name: string; text: string }> | null {
  const branches: Array<{ name: string; text: string }> = []
  let cursor = 0

  while (cursor < body.length) {
    while (cursor < body.length && /\s/.test(body[cursor])) cursor++
    if (cursor >= body.length) break

    const nameMatch = /^([A-Za-z0-9_*=.-]+)\s*/.exec(body.slice(cursor))
    if (nameMatch === null) return null
    cursor += nameMatch[0].length

    if (body[cursor] !== '{') return null
    const end = matchBrace(body, cursor)
    if (end === -1) return null

    branches.push({ name: nameMatch[1], text: body.slice(cursor + 1, end) })
    cursor = end + 1
  }

  return branches.length > 0 ? branches : null
}

/** Applies the plural `#` to a literal run; quoted `'#'` never reaches this. */
function renderText(text: string, pound: number | undefined): string {
  if (pound === undefined) return text
  // Most text runs have no `#`; skipping the scan there is measurable. A
  // manual scan beats `replace(/\#/g, …)` by roughly half on the runs that do.
  const first = text.indexOf('#')
  if (first === -1) return text

  const number = String(pound)
  let out = text.slice(0, first) + number
  let cursor = first + 1
  for (let next = text.indexOf('#', cursor); next !== -1; next = text.indexOf('#', cursor)) {
    out += text.slice(cursor, next) + number
    cursor = next + 1
  }
  return out + text.slice(cursor)
}

/** ICU number argument styles: `integer`, `percent`, `currency`, `::currency/USD`, `::compact-short`. */
function numberOptions(style: string): Intl.NumberFormatOptions {
  if (style === 'integer') return { maximumFractionDigits: 0 }
  if (style === 'percent') return { style: 'percent' }

  const currency = /(?:^|::)currency\/([A-Za-z]{3})\b/.exec(style)?.[1]
  if (style === 'currency' || currency !== undefined) {
    return { style: 'currency', currency: (currency ?? 'USD').toUpperCase() }
  }

  if (style.includes('compact')) {
    return { notation: 'compact', compactDisplay: style.includes('long') ? 'long' : 'short' }
  }

  return {}
}

/**
 * Formatter construction is not free and ICU placeholders render per row of a
 * table; the locale/style pairs are few, so they are built once.
 */
const numberFormats = new Map<string, Intl.NumberFormat>()
const dateFormats = new Map<string, Intl.DateTimeFormat>()

// Locales here can come from `options.locale`, which is caller-fed: bound the
// maps like every other caller-fed cache instead of trusting the key set.
const FORMAT_CACHE_LIMIT = 200

function numberFormat(locale: string, style: string): Intl.NumberFormat {
  const key = `${locale}|${style}`
  let format = numberFormats.get(key)
  if (format === undefined) {
    format = new Intl.NumberFormat(locale, numberOptions(style))
    if (numberFormats.size >= FORMAT_CACHE_LIMIT) numberFormats.clear()
    numberFormats.set(key, format)
  }
  return format
}

function dateFormat(
  locale: string,
  kind: 'date' | 'time',
  style: string,
  timeZone: string | undefined
): Intl.DateTimeFormat {
  const key = `${locale}|${kind}|${style}|${timeZone ?? ''}`
  let format = dateFormats.get(key)
  if (format === undefined) {
    format = new Intl.DateTimeFormat(locale, dateOptions(kind, style, timeZone))
    if (dateFormats.size >= FORMAT_CACHE_LIMIT) dateFormats.clear()
    dateFormats.set(key, format)
  }
  return format
}

const DATE_STYLES = new Set(['short', 'medium', 'long', 'full'])

type DateStyle = 'short' | 'medium' | 'long' | 'full'

function dateOptions(kind: 'date' | 'time', style: string, timeZone: string | undefined) {
  const resolved = (DATE_STYLES.has(style) ? style : 'medium') as DateStyle
  return kind === 'date'
    ? { dateStyle: resolved, ...(timeZone === undefined ? {} : { timeZone }) }
    : { timeStyle: resolved, ...(timeZone === undefined ? {} : { timeZone }) }
}

// --- parse ---------------------------------------------------------------

/** Turns protected template text into nodes. Everything unparseable stays raw. */
function parseNodes(source: string): Node[] {
  const nodes: Node[] = []
  let cursor = 0

  while (cursor < source.length) {
    const open = source.indexOf('{', cursor)
    if (open === -1) {
      nodes.push({ kind: 'text', value: source.slice(cursor) })
      break
    }
    if (open > cursor) nodes.push({ kind: 'text', value: source.slice(cursor, open) })

    const head = BRACE_OPEN.exec(source.slice(open))
    const end = matchBrace(source, open)
    if (head === null || end === -1) {
      nodes.push({ kind: 'raw', value: source.slice(open) })
      break
    }

    const [, name, type] = head
    const raw = source.slice(open, end + 1)
    const inner = source.slice(open + head[0].length, end)

    if (type === undefined) {
      nodes.push({ kind: 'arg', name, raw })
      cursor = end + 1
      continue
    }

    const kind = type.toLowerCase()

    if (kind === 'plural' || kind === 'selectordinal') {
      const parsed = parsePlural(inner)
      if (parsed === null) {
        nodes.push({ kind: 'raw', value: raw })
      } else {
        const byCategory = new Map<string, Branch>()
        const exact = new Map<string, Branch>()
        let other: Branch | undefined
        for (const branch of parsed.branches) {
          if (branch.name.startsWith('=')) exact.set(branch.name, branch)
          else byCategory.set(branch.name, branch)
          if (branch.name === 'other') other = branch
        }
        nodes.push({
          kind: 'plural',
          name,
          ordinal: kind === 'selectordinal',
          offset: parsed.offset,
          byCategory,
          exact,
          other,
          hasExact: exact.size > 0,
        })
      }
      cursor = end + 1
      continue
    }

    if (kind === 'select') {
      const branches = readBranches(inner)
      nodes.push(
        branches === null
          ? { kind: 'raw', value: raw }
          : {
              kind: 'select',
              name,
              raw,
              branches: branches.map((b) => ({ name: b.name, nodes: parseNodes(b.text) })),
            }
      )
      cursor = end + 1
      continue
    }

    if (kind === 'number' || kind === 'date' || kind === 'time') {
      nodes.push({ kind: 'format', name, type: kind, style: inner.trim(), raw })
      cursor = end + 1
      continue
    }

    // Unknown type: emit the raw form so the author can see it.
    nodes.push({ kind: 'raw', value: raw })
    cursor = end + 1
  }

  return nodes
}

/** Plural body includes an optional `offset:1` prologue before the branches. */
function parsePlural(body: string): { offset: number; branches: Branch[] } | null {
  const offsetMatch = /^\s*offset:\s*(\d+)\s*/.exec(body)
  const rest = offsetMatch === null ? body : body.slice(offsetMatch[0].length)
  const branches = readBranches(rest)
  if (branches === null) return null
  return {
    offset: offsetMatch === null ? 0 : Number(offsetMatch[1]),
    branches: branches.map((b) => ({ name: b.name, nodes: parseNodes(b.text) })),
  }
}

// --- render --------------------------------------------------------------

function renderNodes(
  nodes: Node[],
  resolve: Resolver,
  locale: string,
  pound: number | undefined,
  timeZone: string | undefined
): string {
  let out = ''

  for (const node of nodes) {
    switch (node.kind) {
      case 'text':
        out += renderText(node.value, pound)
        break
      case 'raw':
        out += node.value
        break
      case 'arg': {
        const value = resolve(node.name)
        out += value === undefined ? node.raw : String(value)
        break
      }
      case 'format': {
        const value = resolve(node.name)
        if (value === undefined) {
          out += node.raw
        } else if (node.type === 'number') {
          out += numberFormat(locale, node.style).format(Number(value))
        } else {
          const date = value instanceof Date ? value : new Date(value as string | number)
          // A bad value degrades like every other one: raw text, never a throw.
          if (Number.isNaN(date.getTime())) {
            out += node.raw
          } else if (node.type === 'date' && node.style === 'relative') {
            out += formatRelativeDate(date, locale)
          } else {
            out += dateFormat(locale, node.type, node.style, timeZone).format(date)
          }
        }
        break
      }
      case 'plural': {
        const count = Number(resolve(node.name) ?? 0)
        let branch = node.hasExact ? node.exact.get(`=${count}`) : undefined
        let display = count
        if (branch === undefined) {
          // ICU renders `#` as the value *after* the offset, while the plural
          // rule also sees the shifted value; an exact branch keeps the count.
          const category = pluralCategory(locale, count - node.offset, node.ordinal)
          branch = node.byCategory.get(category) ?? node.other
          display = count - node.offset
        }
        if (branch !== undefined) {
          out += renderNodes(branch.nodes, resolve, locale, display, timeZone)
        }
        break
      }
      case 'select': {
        const value = String(resolve(node.name) ?? '')
        const selected =
          node.branches.find((b) => b.name === value) ??
          node.branches.find((b) => b.name === 'other')
        out +=
          selected === undefined
            ? node.raw
            : renderNodes(selected.nodes, resolve, locale, pound, timeZone)
        break
      }
    }
  }

  return out
}

// --- cache ---------------------------------------------------------------

type Parsed = { text: string; literals: string[]; nodes: Node[] }

// `renderIcu` is public, so these key sets are whatever callers feed in - not just
// the frozen dictionaries. Cleared rather than evicted, like the plural cache.
const TEMPLATE_CACHE_LIMIT = 2000

const parsedCache = new Map<string, Parsed>()

/** Message strings are a fixed set, so each template is parsed exactly once. */
function parsed(template: string): Parsed {
  let entry = parsedCache.get(template)
  if (entry === undefined) {
    const { text, literals } = protectQuotes(template)
    entry = { text, literals, nodes: parseNodes(text) }
    if (parsedCache.size >= TEMPLATE_CACHE_LIMIT) parsedCache.clear()
    parsedCache.set(template, entry)
  }
  return entry
}

/**
 * The template with ICU quoted sections blanked out. Scanners that look for
 * `{placeholders}` must use this, or `'{name}'` — a literal brace pair — reads
 * as a placeholder.
 */
export function stripQuoted(template: string): string {
  return parsed(template).text
}

/**
 * Renders an ICU template. Unsupported constructs fall through as text.
 */
export function renderIcu(
  template: string,
  resolve: Resolver,
  locale: string,
  options?: RenderOptions
): string {
  const entry = parsed(template)
  return restoreLiterals(
    renderNodes(entry.nodes, resolve, locale, options?.pound, options?.timeZone),
    entry.literals
  )
}

const ICU_SHAPE = /\{[A-Za-z0-9_.-]+\s*,\s*(plural|select|selectordinal|number|date|time)\s*[,}]/i
const icuCache = new Map<string, boolean>()

/** True when the message looks like ICU rather than the inline `one:…|other:…` syntax. */
export function looksLikeIcu(template: string): boolean {
  let result = icuCache.get(template)
  if (result === undefined) {
    result = ICU_SHAPE.test(template)
    if (icuCache.size >= TEMPLATE_CACHE_LIMIT) icuCache.clear()
    icuCache.set(template, result)
  }
  return result
}

/** A count from `values`: numbers pass through, numeric strings are coerced. */
function countValue(value: string | number | Date | undefined): number | undefined {
  if (value === undefined || value instanceof Date) return undefined
  const count = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(count) ? count : undefined
}

/**
 * Renders a message in whichever syntax it uses: ICU, inline plural, or plain
 * interpolation.
 *
 * ICU names its own variables — `{pos, selectordinal, …}` takes `pos` — so the
 * number must be readable from `values` under the name the message chose.
 * `options.count` covers the inline `one:…|other:…` syntax and is also exposed
 * as `count`, which is what ICU authors expect by convention.
 */
export function renderMessage(
  template: string,
  values: Values | undefined,
  options: TranslateOptions | undefined,
  locale: string
): string {
  // Plain text is the common case; skipping the parser for it is what keeps a
  // table of plain labels cheap.
  if (
    values?.count === undefined &&
    options?.count === undefined &&
    template.indexOf('{') === -1 &&
    template.indexOf("'") === -1
  ) {
    return template
  }

  // No merged object: a `count` from `options` is only read as a fallback, so
  // the resolver checks `values` first and allocates nothing.
  // Object.hasOwn, not the shared helper: dictionary.js already imports this module.
  const fallbackCount = options?.count
  const resolve: Resolver =
    fallbackCount === undefined
      ? (name) => (values !== undefined && Object.hasOwn(values, name) ? values[name] : undefined)
      : (name) =>
          values !== undefined && Object.hasOwn(values, name)
            ? values[name]
            : name === 'count'
              ? fallbackCount
              : undefined

  // `values.count` also selects the inline `one:…|other:…` form: without it,
  // `t(key, { count })` and `<Trans values={{ count }} />` render the raw
  // `one:3 item|other:3 items` instead of picking a branch. An ICU message
  // picks its own branches, so the inline pass is skipped for it.
  const count = fallbackCount ?? countValue(values?.count)
  const text =
    count === undefined || looksLikeIcu(template)
      ? template
      : selectPluralForm(template, count, locale)

  return renderIcu(
    text,
    resolve,
    options?.locale ?? locale,
    options?.timeZone === undefined ? undefined : { timeZone: options.timeZone }
  )
}
