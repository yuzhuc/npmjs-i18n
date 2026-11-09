/**
 * Vue 3 bindings: a plugin that provides the i18n context and composables that
 * read it. Nothing here knows about Nuxt — see `./nuxt.js` for that.
 *
 * ```ts
 * // main.ts
 * import { createApp } from 'vue'
 * import { createI18nPlugin } from '@yuzhuc/i18n/vue'
 * import { i18n } from './i18n'
 *
 * createApp(App).use(createI18nPlugin(i18n, { locale: 'zh' })).mount('#app')
 * ```
 */
import {
  computed,
  createTextVNode,
  defineComponent,
  Fragment,
  h,
  inject,
  ref,
  type App,
  type Component,
  type ComputedRef,
  type InjectionKey,
  type Plugin,
  type PropType,
  type Ref,
  type VNode,
} from 'vue'
import { formatMessage, getLocaleDirection } from './core.js'
import type { I18n } from './core.js'
import { createFormatter } from './format.js'
import { planLocaleRedirect, readLocaleCookie } from './routing.js'
import { parseRich, type RichNode } from './internal/rich.js'
import type {
  MessageTree,
  NamespaceOf,
  TranslateOptions,
  TranslatorFor,
  Values,
  Widen,
} from './internal/types.js'

export type VueI18nContext<L extends string = string, D = MessageTree> = {
  /** Reactive, so templates re-render when it changes. */
  locale: Ref<L>
  dir: ComputedRef<'ltr' | 'rtl'>
  /** The current locale's dictionary. */
  dictionary: ComputedRef<Widen<D>>
  /** Looks a message up in the current locale. */
  t: TranslatorFor<D, undefined>
  /** Switches locale; unknown values resolve to the default locale. */
  setLocale: (locale: string) => void
}

/** `navigator.languages` as an Accept-Language header, on the client only. */
function navigatorLanguages(): string | null {
  if (typeof navigator === 'undefined') return null
  return navigator.languages.length > 0 ? navigator.languages.join(',') : navigator.language
}

/** The visitor's stored choice, on the client only. */
function storedLocale(): string | null {
  if (typeof document === 'undefined') return null
  return readLocaleCookie(document.cookie)
}

/** What actually crosses the injection boundary — types are cast at the edges. */
type AnyContext = {
  locale: Ref<string>
  dir: ComputedRef<'ltr' | 'rtl'>
  dictionary: ComputedRef<MessageTree>
  t: (key: string, values?: Values, options?: TranslateOptions) => string
  setLocale: (locale: string) => void
}

const I18N_KEY: InjectionKey<AnyContext> = Symbol('@yuzhuc/i18n')

type LooseTranslator = (key: string, values?: Values, options?: TranslateOptions) => string

export type RouteLocationLike = {
  path: string
  params?: Record<string, string | string[] | undefined>
}

/** What vue-router accepts from a guard: a `{ path }` target or nothing. */
export type RouteRedirect = { path: string }

/**
 * The slice of vue-router a guard needs. Structural, so this entry does not
 * depend on `vue-router`.
 */
export type RouterLike = {
  beforeEach(guard: (to: RouteLocationLike) => RouteRedirect | void): unknown
}

export type VueI18nPluginOptions = {
  /** Initial locale. Omit to start at the default locale. */
  locale?: string
  /**
   * Wires the router: unprefixed paths are redirected to a locale, and a
   * `/[locale]/…` route sets the locale on every navigation.
   */
  router?: RouterLike
  /** Route segment name. Defaults to `'locale'`. */
  param?: string
  /** Where a bare locale root should land, e.g. `/dashboard`. */
  landingPath?: string
  /** Match the router's history mode. */
  trailingSlash?: 'never' | 'always'
}

/**
 * Creates the Vue plugin. `app.use(plugin)` makes `useI18n()` and `$t`
 * available everywhere below it.
 */
export function createI18nPlugin<
  L extends string,
  M extends { readonly [K in L]: MessageTree },
  D extends L,
>(i18n: I18n<L, M, D>, options: VueI18nPluginOptions = {}): Plugin {
  return {
    install(app: App) {
      const locale = ref(i18n.resolveLocale(options.locale)) as Ref<L>

      // Templates call `t` on every render; rebuilding the translator there is
      // the difference between a lookup and a closure per row.
      const translators = new Map<string, LooseTranslator>()
      const translate: LooseTranslator = (key, values, translateOptions) => {
        let translator = translators.get(locale.value)
        if (translator === undefined) {
          translator = i18n.createTranslator(locale.value) as unknown as LooseTranslator
          translators.set(locale.value, translator)
        }
        return translator(key, values, translateOptions)
      }

      const context: AnyContext = {
        locale,
        dir: computed(() => getLocaleDirection(locale.value)),
        dictionary: computed(() => i18n.getMessages(locale.value)),
        t: translate,
        setLocale: (next: string) => {
          locale.value = i18n.resolveLocale(next)
        },
      }

      app.provide(I18N_KEY, context)
      app.config.globalProperties.$t = translate
      app.config.globalProperties.$i18n = context

      if (options.router !== undefined) {
        const param = options.param ?? 'locale'
        options.router.beforeEach((to) => {
          const target = planLocaleRedirect(i18n, to.path, navigatorLanguages(), {
            preference: storedLocale(),
            landingPath: options.landingPath,
            trailingSlash: options.trailingSlash,
          })
          if (target !== null) return { path: target }

          const raw = to.params?.[param]
          const value = Array.isArray(raw) ? raw[0] : raw
          if (value !== undefined && i18n.hasLocale(value)) locale.value = value
          return undefined
        })
      }
    },
  }
}

/** The whole context. Call it inside `setup()` or a render function. */
export function useI18n<L extends string = string, D = MessageTree>(): VueI18nContext<L, D> {
  // Outside a component Vue's inject() returns undefined rather than the
  // default, so both empty values mean "not installed".
  const context = inject(I18N_KEY, null)
  if (context == null) {
    throw new Error('[i18n] useI18n() called outside an app with createI18nPlugin installed.')
  }
  return context as unknown as VueI18nContext<L, D>
}

/** The reactive current locale. */
export function useLocale<L extends string = string>(): Ref<L> {
  return useI18n<L>().locale
}

/** Switch the current locale from a language picker. */
export function useSetLocale(): (locale: string) => void {
  return useI18n().setLocale
}

/**
 * A translator bound to the *current* locale. `i18n` is only used for its
 * types; the dictionary comes from the injected context, so the call stays
 * reactive inside computed properties and render functions.
 */
export function useTranslations<
  L extends string,
  M extends { readonly [K in L]: MessageTree },
  D extends L,
  NS extends NamespaceOf<M[D]> | undefined = undefined,
>(i18n: I18n<L, M, D>, namespace?: NS): TranslatorFor<M[D], NS> {
  const { locale } = useI18n()
  const translators = new Map<string, LooseTranslator>()
  const translate: LooseTranslator = (key, values, translateOptions) => {
    let translator = translators.get(locale.value)
    if (translator === undefined) {
      translator = i18n.createTranslator(locale.value as L, namespace) as unknown as LooseTranslator
      translators.set(locale.value, translator)
    }
    return translator(key, values, translateOptions)
  }
  return translate as unknown as TranslatorFor<M[D], NS>
}

/** Date/number formatting in the current locale; recomputes when it changes. */
export function useFormatter(options: { timeZone?: string } = {}) {
  const { locale } = useI18n()
  const timeZone = options.timeZone
  return computed(() => createFormatter(locale.value, { timeZone }))
}

// --- rich text -----------------------------------------------------------

/** A tag name (`'strong'`) or a Vue component. */
export type VueTransComponent = string | Component

/** Maps the tag names written in a message to Vue components. */
export type VueTransComponents = Record<string, VueTransComponent>

function renderVueRich(nodes: RichNode[], components: VueTransComponents): VNode[] {
  const out: VNode[] = []

  for (const node of nodes) {
    if (node.kind === 'text') {
      out.push(createTextVNode(node.value))
      continue
    }

    const component = components[node.name]
    if (component === undefined) {
      // Unknown tag: keep the marker and its content literally.
      out.push(createTextVNode(node.selfClosing ? `<${node.name}/>` : `<${node.name}>`))
      if (!node.selfClosing) {
        out.push(...renderVueRich(node.children, components), createTextVNode(`</${node.name}>`))
      }
      continue
    }

    out.push(node.selfClosing ? h(component) : h(component, null, renderVueRich(node.children, components)))
  }

  return out
}

/**
 * Vue's rich-text component, same API as the React one:
 *
 * ```vue
 * <Trans :t="t" id="intro" :components="{ b: 'strong', link: 'a' }" />
 * ```
 *
 * `components` takes a tag name or a component definition. Slots would be more
 * idiomatic Vue, but a prop keeps this identical to React's `Trans`.
 */
export const Trans = defineComponent({
  name: 'YuzhucTrans',
  props: {
    t: { type: Function as PropType<LooseTranslator>, default: undefined },
    id: { type: String, default: undefined },
    text: { type: String, default: undefined },
    values: { type: Object as PropType<Values>, default: undefined },
    options: { type: Object as PropType<TranslateOptions>, default: undefined },
    components: { type: Object as PropType<VueTransComponents>, default: undefined },
  },
  setup(props) {
    return () => {
      const message =
        props.text !== undefined
          ? formatMessage(props.text, props.values)
          : props.t !== undefined && props.id !== undefined
            ? props.t(props.id, props.values, props.options)
            : props.id !== undefined
              ? formatMessage(String(props.id), props.values)
              : ''

      return props.components === undefined
        ? message
        : h(Fragment, null, renderVueRich(parseRich(message), props.components))
    }
  },
})
