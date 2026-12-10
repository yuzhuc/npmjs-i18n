/**
 * Pseudo-localization: accents every letter and pads every message, so
 * untranslated strings and clipped layouts show up in a screenshot pass.
 *
 * Placeholders, ICU branches, and quoted literals keep their structure: a
 * pseudo dictionary renders through the same parser, with values substituted
 * and plurals selected exactly as the source message would.
 */
import type { MessageTree } from './types.js'
import { matchBrace, readBranches } from './message.js'
import { PLURAL_FORM, splitForms } from './plural.js'

/** ASCII letters, aligned with ACCENT_CODES below. */
const ASCII_LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'

/**
 * Accented BMP stand-ins for ASCII_LETTERS, as code points: a is U+00E0,
 * b is U+1E03, and so on down each row. One UTF-16 unit each, so padding
 * math stays in `.length` units.
 */
const ACCENT_CODES = [
  0x00e0, 0x1e03, 0x00e7, 0x010f, 0x00eb, 0x1e1f, 0x0121, 0x0127, 0x00ec, // a-i
  0x0135, 0x0137, 0x0142, 0x1e41, 0x00f1, 0x00f2, 0x1e57, 0x024b, 0x0159, // j-r
  0x0161, 0x0167, 0x00f9, 0x1e7d, 0x0175, 0x1e8b, 0x00ff, 0x017e, // s-z
  0x00c0, 0x1e02, 0x00c7, 0x010e, 0x00cb, 0x1e1e, 0x0120, 0x0126, 0x00cc, // A-I
  0x0134, 0x0136, 0x0141, 0x1e40, 0x00d1, 0x00d2, 0x1e56, 0x024a, 0x0158, // J-R
  0x0160, 0x0166, 0x00d9, 0x1e7c, 0x0174, 0x1e8a, 0x0178, 0x017d, // S-Z
]

const ACCENTS: Record<string, string> = Object.fromEntries(
  ACCENT_CODES.map((code, i) => [ASCII_LETTERS[i], String.fromCharCode(code)] as const)
)

function accentChar(char: string): string {
  return ACCENTS[char] ?? char
}

/** Marks a message as pseudo and pads it ~33%, like a German expansion. */
function wrap(body: string): string {
  return `[!! ${body}${'~'.repeat(Math.ceil(body.length / 3))} !!]`
}

/** Head of a `{name, type, ...}` span; character classes mirror BRACE_OPEN. */
const SPAN_HEAD = /^\s*([A-Za-z0-9_.-]+)\s*,\s*([A-Za-z]+)\s*(?:,([\s\S]*))?$/

/** The `offset:N` prologue of a plural body; mirrors parsePlural. */
const OFFSET = /^\s*offset:\s*(\d+)\s*/

/**
 * Pseudo-localizes one ICU span, or null when it must stay verbatim.
 *
 * Only plural, selectordinal, and select branches carry prose worth
 * accenting. `{name}` args and number/date/time spans render values, which
 * must never be corrupted; unknown types echo raw, so they echo here too.
 */
function pseudoSpan(span: string): string | null {
  const head = SPAN_HEAD.exec(span.slice(1, -1))
  if (head === null) return null
  const name = head[1]
  const type = head[2]
  const body = head[3] ?? ''
  const kind = type.toLowerCase()

  if (kind === 'plural' || kind === 'selectordinal') {
    const offset = OFFSET.exec(body)
    const rest = offset === null ? body : body.slice(offset[0].length)
    const branches = readBranches(rest)
    if (branches === null) return null
    const rebuilt = branches.map((b) => `${b.name} {${pseudoIcu(b.text)}}`).join(' ')
    const prologue = offset === null ? '' : `offset:${offset[1]} `
    return `{${name}, ${type}, ${prologue}${rebuilt}}`
  }

  if (kind === 'select') {
    const branches = readBranches(body)
    if (branches === null) return null
    const rebuilt = branches.map((b) => `${b.name} {${pseudoIcu(b.text)}}`).join(' ')
    return `{${name}, ${type}, ${rebuilt}}`
  }

  return null
}

/**
 * Accents literal text, recursing into ICU branch bodies and quoted sections.
 * A quoted `'{'` stays quoted; an unmatched `{` or an unterminated quote is
 * an ordinary character, exactly as the renderer treats it.
 */
function pseudoIcu(text: string): string {
  let out = ''

  for (let i = 0; i < text.length; i++) {
    const char = text[i]

    if (char === "'") {
      if (text[i + 1] === "'") {
        out += "''"
        i++
        continue
      }
      // Mirrors opensQuote: only a quote before a syntax character opens one.
      const next = text[i + 1]
      if (next === '{' || next === '}' || next === '#') {
        const close = text.indexOf("'", i + 1)
        if (close !== -1) {
          out += `'${pseudoIcu(text.slice(i + 1, close))}'`
          i = close
          continue
        }
      }
      out += "'"
      continue
    }

    if (char === '{') {
      const end = matchBrace(text, i)
      if (end !== -1) {
        const span = text.slice(i, end + 1)
        out += pseudoSpan(span) ?? span
        i = end
        continue
      }
    }

    out += accentChar(char)
  }

  return out
}

/**
 * Pseudo-localizes one message. Inline `one:...|other:...` forms wrap per
 * form so each still renders on its own; anything else wraps whole.
 */
function pseudoMessage(message: string): string {
  // Same split and trim as the renderer, so pseudo treats as inline exactly
  // the messages the renderer does.
  const parts = splitForms(message).map((part) => part.trim())
  if (parts.some((part) => PLURAL_FORM.test(part))) {
    return parts
      .map((part) => {
        const form = PLURAL_FORM.exec(part)
        // A part without a `form:` prefix never renders; leave it alone.
        if (form === null) return part
        return `${form[1]}:${wrap(pseudoIcu(part.slice(form[1].length + 1).trim()))}`
      })
      .join('|')
  }
  return wrap(pseudoIcu(message))
}

/**
 * Returns a pseudo-localized copy of a dictionary. The result is fresh
 * objects throughout, so the frozen source is never mutated, and `__proto__`
 * keys survive as own data properties: `fromEntries` defines them instead of
 * assigning through the prototype.
 */
export function pseudoLocalize(tree: MessageTree): MessageTree {
  const entries = Object.entries(tree).map(
    ([key, value]): [string, string | MessageTree] => [
      key,
      typeof value === 'string' ? pseudoMessage(value) : pseudoLocalize(value),
    ]
  )
  return Object.fromEntries(entries)
}
