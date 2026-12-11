"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Trans = void 0;
exports.createI18nPlugin = createI18nPlugin;
exports.useI18n = useI18n;
exports.useLocale = useLocale;
exports.useSetLocale = useSetLocale;
exports.useTranslations = useTranslations;
exports.useLazyLocale = useLazyLocale;
exports.useFormatter = useFormatter;
const vue_1 = require("vue");
const core_js_1 = require("./core.js");
const dictionary_js_1 = require("./internal/dictionary.js");
const format_js_1 = require("./format.js");
const routing_js_1 = require("./routing.js");
const rich_js_1 = require("./internal/rich.js");
function navigatorLanguages() {
    if (typeof window === 'undefined' || typeof navigator === 'undefined')
        return null;
    return navigator.languages.length > 0 ? navigator.languages.join(',') : navigator.language;
}
function storedLocale() {
    if (typeof document === 'undefined')
        return null;
    return (0, routing_js_1.readLocaleCookie)(document.cookie);
}
const I18N_KEY = Symbol('@yuzhuc/i18n');
function createI18nPlugin(i18n, options = {}) {
    return {
        install(app) {
            const detected = options.locale ??
                (options.detect === true
                    ? (0, routing_js_1.negotiateLocale)(i18n, navigatorLanguages(), { preference: storedLocale() })
                    : undefined);
            const locale = (0, vue_1.ref)(i18n.resolveLocale(detected));
            const translate = (key, values, translateOptions) => {
                const translator = i18n.createTranslator(locale.value);
                return translator(key, values, translateOptions);
            };
            const cookie = options.cookie ?? routing_js_1.LOCALE_COOKIE;
            const persist = options.persist !== false;
            const context = {
                locale,
                dir: (0, vue_1.computed)(() => (0, core_js_1.getLocaleDirection)(locale.value)),
                dictionary: (0, vue_1.computed)(() => i18n.getMessages(locale.value)),
                t: translate,
                setLocale: (next) => {
                    locale.value = i18n.resolveLocale(next);
                    if (persist)
                        (0, routing_js_1.writeLocaleCookie)(locale.value, { name: cookie });
                },
            };
            app.provide(I18N_KEY, context);
            app.config.globalProperties.$t = translate;
            app.config.globalProperties.$i18n = context;
            if (options.router !== undefined && typeof window !== 'undefined') {
                const param = options.param ?? 'locale';
                options.router.beforeEach((to) => {
                    const target = (0, routing_js_1.planLocaleRedirect)(i18n, to.path, navigatorLanguages(), {
                        preference: storedLocale(),
                        landingPath: options.landingPath,
                        trailingSlash: options.trailingSlash,
                        strategy: options.strategy,
                    });
                    if (target !== null) {
                        if (persist &&
                            (0, routing_js_1.stripLocale)(i18n, to.path) === null &&
                            (0, routing_js_1.normalizeLocalePath)(i18n, to.path) === null) {
                            (0, routing_js_1.writeLocaleCookie)((0, routing_js_1.stripLocale)(i18n, target)?.locale ?? i18n.defaultLocale, {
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
function useI18n() {
    const context = (0, vue_1.inject)(I18N_KEY, null);
    if (context == null) {
        throw new Error('[i18n] useI18n() called outside an app with createI18nPlugin installed.');
    }
    return context;
}
function useLocale() {
    return useI18n().locale;
}
function useSetLocale() {
    return useI18n().setLocale;
}
function useTranslations(i18n, namespace) {
    const { locale } = useI18n();
    const translate = (key, values, translateOptions) => {
        const translator = i18n.createTranslator(locale.value, namespace);
        return translator(key, values, translateOptions);
    };
    return translate;
}
function useLazyLocale(localeSwitch) {
    const { locale, setLocale } = useI18n();
    const state = (0, vue_1.shallowRef)(localeSwitch.getState());
    (0, vue_1.onUnmounted)(localeSwitch.subscribe(() => {
        state.value = localeSwitch.getState();
    }));
    async function switchLocale(target) {
        const applied = await localeSwitch.switchLocale(target);
        if (applied)
            setLocale(target);
        return applied;
    }
    return { locale, isLoading: (0, vue_1.computed)(() => state.value.isLoading), switchLocale };
}
function useFormatter(options = {}) {
    const { locale } = useI18n();
    const timeZone = options.timeZone;
    return (0, vue_1.computed)(() => (0, format_js_1.createFormatter)(locale.value, { timeZone }));
}
function renderVueRich(nodes, components) {
    const out = [];
    for (const node of nodes) {
        if (node.kind === 'text') {
            out.push((0, vue_1.createTextVNode)(node.value));
            continue;
        }
        const component = (0, dictionary_js_1.hasOwn)(components, node.name) ? components[node.name] : undefined;
        if (component === undefined) {
            out.push((0, vue_1.createTextVNode)(node.selfClosing ? `<${node.name}/>` : `<${node.name}>`));
            if (!node.selfClosing) {
                out.push(...renderVueRich(node.children, components), (0, vue_1.createTextVNode)(`</${node.name}>`));
            }
            continue;
        }
        out.push(node.selfClosing ? (0, vue_1.h)(component) : (0, vue_1.h)(component, null, renderVueRich(node.children, components)));
    }
    return out;
}
exports.Trans = (0, vue_1.defineComponent)({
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
                ? (0, core_js_1.formatMessage)(props.text, props.values)
                : props.t !== undefined && props.id !== undefined
                    ? props.t(props.id, props.values, props.options)
                    : props.id !== undefined
                        ? (0, core_js_1.formatMessage)(String(props.id), props.values)
                        : '';
            return props.components === undefined
                ? message
                : (0, vue_1.h)(vue_1.Fragment, null, renderVueRich((0, rich_js_1.parseRich)(message), props.components));
        };
    },
});
