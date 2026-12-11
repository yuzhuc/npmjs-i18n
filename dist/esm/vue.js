import { computed, createTextVNode, defineComponent, Fragment, h, inject, onUnmounted, ref, shallowRef, } from 'vue';
import { formatMessage, getLocaleDirection } from './core.js';
import { hasOwn } from './internal/dictionary.js';
import { createFormatter } from './format.js';
import { LOCALE_COOKIE, negotiateLocale, normalizeLocalePath, planLocaleRedirect, readLocaleCookie, stripLocale, writeLocaleCookie, } from './routing.js';
import { parseRich } from './internal/rich.js';
function navigatorLanguages() {
    if (typeof window === 'undefined' || typeof navigator === 'undefined')
        return null;
    return navigator.languages.length > 0 ? navigator.languages.join(',') : navigator.language;
}
function storedLocale() {
    if (typeof document === 'undefined')
        return null;
    return readLocaleCookie(document.cookie);
}
const I18N_KEY = Symbol('@yuzhuc/i18n');
export function createI18nPlugin(i18n, options = {}) {
    return {
        install(app) {
            const detected = options.locale ??
                (options.detect === true
                    ? negotiateLocale(i18n, navigatorLanguages(), { preference: storedLocale() })
                    : undefined);
            const locale = ref(i18n.resolveLocale(detected));
            const translate = (key, values, translateOptions) => {
                const translator = i18n.createTranslator(locale.value);
                return translator(key, values, translateOptions);
            };
            const cookie = options.cookie ?? LOCALE_COOKIE;
            const persist = options.persist !== false;
            const context = {
                locale,
                dir: computed(() => getLocaleDirection(locale.value)),
                dictionary: computed(() => i18n.getMessages(locale.value)),
                t: translate,
                setLocale: (next) => {
                    locale.value = i18n.resolveLocale(next);
                    if (persist)
                        writeLocaleCookie(locale.value, { name: cookie });
                },
            };
            app.provide(I18N_KEY, context);
            app.config.globalProperties.$t = translate;
            app.config.globalProperties.$i18n = context;
            if (options.router !== undefined && typeof window !== 'undefined') {
                const param = options.param ?? 'locale';
                options.router.beforeEach((to) => {
                    const target = planLocaleRedirect(i18n, to.path, navigatorLanguages(), {
                        preference: storedLocale(),
                        landingPath: options.landingPath,
                        trailingSlash: options.trailingSlash,
                        strategy: options.strategy,
                    });
                    if (target !== null) {
                        if (persist &&
                            stripLocale(i18n, to.path) === null &&
                            normalizeLocalePath(i18n, to.path) === null) {
                            writeLocaleCookie(stripLocale(i18n, target)?.locale ?? i18n.defaultLocale, {
                                name: cookie,
                            });
                        }
                        const redirect = { path: target };
                        if (to.query !== undefined)
                            redirect.query = to.query;
                        if (to.hash !== undefined)
                            redirect.hash = to.hash;
                        return redirect;
                    }
                    const raw = to.params?.[param];
                    const value = Array.isArray(raw) ? raw[0] : raw;
                    if (value !== undefined && i18n.hasLocale(value))
                        locale.value = value;
                    return undefined;
                });
            }
        },
    };
}
export function useI18n() {
    const context = inject(I18N_KEY, null);
    if (context == null) {
        throw new Error('[i18n] useI18n() called outside an app with createI18nPlugin installed.');
    }
    return context;
}
export function useLocale() {
    return useI18n().locale;
}
export function useSetLocale() {
    return useI18n().setLocale;
}
export function useTranslations(i18n, namespace) {
    const { locale } = useI18n();
    const translate = (key, values, translateOptions) => {
        const translator = i18n.createTranslator(locale.value, namespace);
        return translator(key, values, translateOptions);
    };
    return translate;
}
export function useLazyLocale(localeSwitch) {
    const { locale, setLocale } = useI18n();
    const state = shallowRef(localeSwitch.getState());
    onUnmounted(localeSwitch.subscribe(() => {
        state.value = localeSwitch.getState();
    }));
    async function switchLocale(target) {
        const applied = await localeSwitch.switchLocale(target);
        if (applied)
            setLocale(target);
        return applied;
    }
    return { locale, isLoading: computed(() => state.value.isLoading), switchLocale };
}
export function useFormatter(options = {}) {
    const { locale } = useI18n();
    const timeZone = options.timeZone;
    return computed(() => createFormatter(locale.value, { timeZone }));
}
function renderVueRich(nodes, components) {
    const out = [];
    for (const node of nodes) {
        if (node.kind === 'text') {
            out.push(createTextVNode(node.value));
            continue;
        }
        const component = hasOwn(components, node.name) ? components[node.name] : undefined;
        if (component === undefined) {
            out.push(createTextVNode(node.selfClosing ? `<${node.name}/>` : `<${node.name}>`));
            if (!node.selfClosing) {
                out.push(...renderVueRich(node.children, components), createTextVNode(`</${node.name}>`));
            }
            continue;
        }
        out.push(node.selfClosing ? h(component) : h(component, null, renderVueRich(node.children, components)));
    }
    return out;
}
export const Trans = defineComponent({
    name: 'YuzhucTrans',
    props: {
        t: { type: Function, default: undefined },
        id: { type: String, default: undefined },
        text: { type: String, default: undefined },
        values: { type: Object, default: undefined },
        options: { type: Object, default: undefined },
        components: { type: Object, default: undefined },
    },
    setup(props) {
        return () => {
            const message = props.text !== undefined
                ? formatMessage(props.text, props.values)
                : props.t !== undefined && props.id !== undefined
                    ? props.t(props.id, props.values, props.options)
                    : props.id !== undefined
                        ? formatMessage(String(props.id), props.values)
                        : '';
            return props.components === undefined
                ? message
                : h(Fragment, null, renderVueRich(parseRich(message), props.components));
        };
    },
});
