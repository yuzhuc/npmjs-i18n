/**
 * Parses a message containing `<tag>…</tag>` markers into a small tree, so the
 * React and Vue renderers share one implementation. Framework-free on purpose:
 * this module imports nothing.
 *
 * Only simple tags are recognised — `<b>`, `<link/>` — which is what translators
 * actually write. Anything else (`<b class="x">`, a stray `<`) stays text.
 */

export type RichNode =
  | { kind: 'text'; value: string }
  | { kind: 'tag'; name: string; selfClosing: boolean; children: RichNode[] }

const TAG_LIKE = /^<([a-z][a-z0-9]*)\s*(\/?)>/

/** Splits the message into text and tag tokens by scanning, not by one regex. */
function tokenize(message: string): string[] {
  const tokens: string[] = []
  let cursor = 0

  while (cursor < message.length) {
    const open = message.indexOf('<', cursor)
    if (open === -1) {
      tokens.push(message.slice(cursor))
      break
    }
    if (open > cursor) tokens.push(message.slice(cursor, open))

    const close = message.indexOf('>', open)
    if (close === -1) {
      // An unclosed `<` is literal text.
      tokens.push(message.slice(open))
      break
    }
    tokens.push(message.slice(open, close + 1))
    cursor = close + 1
  }

  return tokens
}

/**
 * Builds the tree. An opening tag without its close swallows the rest of the
 * message, which is how a malformed translation degrades: it still renders,
 * just with the marker visible.
 */
export function parseRich(message: string): RichNode[] {
  const tokens = tokenize(message)
  let position = 0

  const parse = (closing?: string): RichNode[] => {
    const nodes: RichNode[] = []

    while (position < tokens.length) {
      const token = tokens[position++]

      if (closing !== undefined && token === `</${closing}>`) return nodes

      const opening = TAG_LIKE.exec(token)
      if (opening === null) {
        nodes.push({ kind: 'text', value: token })
        continue
      }

      const [, name, selfClose] = opening
      if (selfClose === '/') {
        nodes.push({ kind: 'tag', name, selfClosing: true, children: [] })
        continue
      }

      nodes.push({ kind: 'tag', name, selfClosing: false, children: parse(name) })
    }

    return nodes
  }

  return parse()
}
