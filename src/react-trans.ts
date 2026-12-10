import { cloneElement, createElement, Fragment, isValidElement, type ReactNode } from 'react'
import { formatMessage } from './core.js'
import { hasOwn } from './internal/dictionary.js'
import { parseRich, type RichNode } from './internal/rich.js'
import type { TFunction, TranslateOptions, Values } from './internal/types.js'

/**
 * `Trans` renders a message containing `<tag>…</tag>` markers, replacing each
 * tag with the React node given in `components`. The text inside a tag becomes
 * that node's children, so `<strong />` is enough. A tag name string works
 * too (`{ b: 'strong' }`), like Vue's `Trans`. A component may also be a
 * function receiving those children — a plain render function, so it must not
 * use hooks; pass a hook-using component as an element instead. Self-closing
 * `<br/>` is supported, and tags nest: `<b>bold <i>italic</i></b>`.
 *
 * This module has no client directive on purpose. It does not use hooks, so it
 * renders on the server (where the text reaches the HTML) and on the client,
 * without forcing a client boundary of its own. Keep it free of React hooks —
 * adding one here would turn every `<Trans>` into a Client Component.
 */
export type TransComponent = ReactNode | ((children: ReactNode) => ReactNode)

/** Maps the tag names written in a message to React nodes. */
export type TransComponents = Record<string, TransComponent>

export type TransProps<K extends string = string, D = unknown> = {
  /** The translator to look `id` up with. `D` keeps its per-key value typing. */
  t?: TFunction<K, D>
  /** The message key. Inferred from `t`, so a scoped `t` rejects outside keys. */
  id?: NoInfer<K>
  /** The message itself. `{name}` placeholders are filled from `values` (simple interpolation only - ICU and plural forms need `t` + `id`). */
  text?: string
  values?: Values
  /**
   * Same options `t()` takes: `count` (picks an inline plural form), `locale`
   * and `timeZone`. `values.count` also selects a form, so either works.
   */
  options?: TranslateOptions
  components?: TransComponents
}

/**
 * Renders the parsed tree with React nodes. An unknown tag keeps its marker and
 * content literally, so a malformed translation degrades to plain output rather
 * than throwing during render.
 */
function renderRich(message: string, components: TransComponents): ReactNode[] {
  const render = (nodes: RichNode[]): ReactNode[] =>
    nodes.map((node, index) => {
      if (node.kind === 'text') return createElement(Fragment, { key: index }, node.value)

      const component = hasOwn(components, node.name) ? components[node.name] : undefined
      const children = render(node.children)

      if (component === undefined) {
        return createElement(
          Fragment,
          { key: index },
          node.selfClosing ? `<${node.name}/>` : `<${node.name}>`,
          ...(node.selfClosing
            ? []
            : [createElement(Fragment, null, children), `</${node.name}>` as const])
        )
      }

      // A tag name, like Vue's `{ b: 'strong' }`: without this branch the
      // string falls through below and renders as literal text.
      if (typeof component === 'string') {
        return createElement(
          Fragment,
          { key: index },
          node.selfClosing ? createElement(component) : createElement(component, null, children)
        )
      }

      if (node.selfClosing) {
        return createElement(
          Fragment,
          { key: index },
          typeof component === 'function' ? component(null) : component
        )
      }

      const content = createElement(Fragment, null, children)
      if (typeof component === 'function') {
        return createElement(Fragment, { key: index }, component(content))
      }
      if (isValidElement(component)) {
        return createElement(
          Fragment,
          { key: index },
          cloneElement(component, { key: undefined }, content)
        )
      }
      return createElement(Fragment, { key: index }, component, content)
    })

  return render(parseRich(message))
}

export function Trans<K extends string, D = unknown>(props: TransProps<K, D>): ReactNode {
  const { t, id, text: literal, values, options, components } = props
  // The translator's argument list is typed per message; this component cannot
  // resolve `id`'s message type here, so it forwards the values loosely.
  const translate = t as
    | ((key: NoInfer<K>, values?: Values, options?: TranslateOptions) => string)
    | undefined

  const message =
    literal !== undefined
      ? formatMessage(literal, values)
      : translate !== undefined && id !== undefined
        ? translate(id, values, options)
        : id !== undefined
          ? formatMessage(String(id), values)
          : ''

  if (!components) return createElement(Fragment, null, message)
  return createElement(Fragment, null, renderRich(message, components))
}

/**
 * Pre-binds `components` so a translation helper can render rich text without
 * repeating the mapping at every call site.
 *
 * ```ts
 * const trans = createTrans({ b: <strong /> })
 * trans('Read <b>this</b>.')   // ReactNode
 * ```
 */
export function createTrans(components: TransComponents) {
  return function trans<K extends string>(
    source: { t: TFunction<K>; id: NoInfer<K>; values?: Values; options?: TranslateOptions } | string,
    values?: Values
  ): ReactNode {
    if (typeof source === 'string') return Trans({ text: source, values, components })
    return Trans({ ...source, components })
  }
}

export type { TFunction, Values } from './internal/types.js'
