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
  onUnmounted,
  ref,
  shallowRef,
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
import { hasOwn } from './internal/dictionary.js'
import type { I18n, LocaleSwitch } from './core.js'
import { createFormatter } from './format.js'
import {
  LOCALE_COOKIE,
  negotiateLocale,
  normalizeLocalePath,
  planLocaleRedirect,
  readLocaleCookie,
  stripLocale,
  writeLocaleCookie,
  type RedirectOptions,
} from './routing.js'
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
  // Node 21+ has a global navigator carrying the server OS locale, so
  // `window` (absent there) is the real client signal, not `navigator`.
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return null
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
  query?: Record<string, string | string[] | null | undefined>
  hash?: string
}

/**
 * What vue-router accepts from a guard: a `{ path }` target or nothing.
 * `query` and `hash` ride along when present, so a locale redirect keeps
 * `?utm=...` and `#section` instead of dropping them.
 */
export type RouteRedirect = {
  path: string
  query?: RouteLocationLike['query']
  hash?: string
}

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
   * Start from the stored choice, then the browser's languages, when `locale`
   * is omitted. Client-only; the server still starts at the default locale.
   */
  detect?: boolean
  /** Cookie that stores the visitor's choice. Defaults to `NEXT_LOCALE`. */
  cookie?: string
  /** Write the choice back to the cookie on `setLocale`. Defaults to true. */
  persist?: boolean
  /**
   * Wires the router: unprefixed paths are redirected to a locale, and a
   * `/[locale]/…` route sets the locale on every navigation.
   * Client-only: skipped on the server, where the middleware owns redirects.
   */
  router?: RouterLike
  /** Route segment name. Defaults to `'locale'`. */
  param?: string
  /** Where a bare locale root should land, e.g. `/dashboard`. */
  landingPath?: string
  /** Match the router's history mode. */
  trailingSlash?: 'never' | 'always'
  /**
   * `as-needed` serves the default locale without a prefix (guard only).
   * The app must serve those bare paths (an optional locale segment).
   */
  strategy?: RedirectOptions['strategy']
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
      const detected =
        options.locale ??
        (options.detect === true
          ? negotiateLocale(i18n, navigatorLanguages(), { preference: storedLocale() })
          : undefined)
      const locale = ref(i18n.resolveLocale(detected)) as Ref<L>

      const translate: LooseTranslator = (key, values, translateOptions) => {
        const translator = i18n.createTranslator(locale.value) as unknown as LooseTranslator
        return translator(key, values, translateOptions)
      }

      const cookie = options.cookie ?? LOCALE_COOKIE
      const persist = options.persist !== false
      const context: AnyContext = {
        locale,
        dir: computed(() => getLocaleDirection(locale.value)),
        dictionary: computed(() => i18n.getMessages(locale.value)),
        t: translate,
        setLocale: (next: string) => {
          locale.value = i18n.resolveLocale(next)
          if (persist) writeLocaleCookie(locale.value, { name: cookie })
        },
      }

      app.provide(I18N_KEY, context)
      app.config.globalProperties.$t = translate
      app.config.globalProperties.$i18n = context

      // Client-only: on the server the guard can neither see the visitor
      // (headers stay in the middleware) nor let a static `/` shell prerender.
      if (options.router !== undefined && typeof window !== 'undefined') {
        const param = options.param ?? 'locale'
        options.router.beforeEach((to) => {
          const target = planLocaleRedirect(i18n, to.path, navigatorLanguages(), {
            preference: storedLocale(),
            landingPath: options.landingPath,
            trailingSlash: options.trailingSlash,
            strategy: options.strategy,
          })
          if (target !== null) {
            // The visitor arrived without a locale: remember the negotiated one,
            // so the next visit skips detection. A prefix repair keeps the cookie.
            if (
              persist &&
              stripLocale(i18n, to.path) === null &&
              normalizeLocalePath(i18n, to.path) === null
            ) {
              writeLocaleCookie(stripLocale(i18n, target)?.locale ?? i18n.defaultLocale, {
                name: cookie,
              })
            }
            // vue-router drops the query and hash when the target omits them.
            const redirect: RouteRedirect = { path: target }
            if (to.query !== undefined) redirect.query = to.query
            if (to.hash !== undefined) redirect.hash = to.hash
            return redirect
          }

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
  const translate: LooseTranslator = (key, values, translateOptions) => {
    const translator = i18n.createTranslator(locale.value as L, namespace) as unknown as LooseTranslator
    return translator(key, values, translateOptions)
  }
  return translate as unknown as TranslatorFor<M[D], NS>
}

/**
 * Async locale switching for lazily-loaded dictionaries. Call it in `setup()`:
 *
 * ```ts
 * const loadLocale = createLocaleLoader(i18n, (locale) => import(`./dictionaries/${locale}.json`))
 * const localeSwitch = createLocaleSwitch({ initialLocale: 'en', loadLocale })
 * const { locale, isLoading, switchLocale } = useLazyLocale(localeSwitch)
 * ```
 *
 * The plugin locale flips only after the load, so templates always have
 * messages; rapid switches resolve latest-wins.
 */
export function useLazyLocale<L extends string>(
  localeSwitch: LocaleSwitch<L>
): {
  locale: Ref<L>
  isLoading: ComputedRef<boolean>
  switchLocale: (locale: L) => Promise<boolean>
} {
  const { locale, setLocale } = useI18n<L>()
  const state = shallowRef(localeSwitch.getState())
  onUnmounted(
    localeSwitch.subscribe(() => {
      state.value = localeSwitch.getState()
    })
  )

  async function switchLocale(target: L): Promise<boolean> {
    const applied = await localeSwitch.switchLocale(target)
    if (applied) setLocale(target)
    return applied
  }

  return { locale, isLoading: computed(() => state.value.isLoading), switchLocale }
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

    const component = hasOwn(components, node.name) ? components[node.name] : undefined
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
 * Like React's, `text` only interpolates `{name}`; ICU and plural forms need `t` + `id`.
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
