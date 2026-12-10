'use client';
"use strict";

Object.defineProperty(exports, "__esModule", { value: true });
exports.I18nProvider = I18nProvider;
exports.useLocale = useLocale;
exports.useTranslations = useTranslations;
exports.useTranslator = useTranslator;
exports.useFormatter = useFormatter;
exports.useI18n = useI18n;
exports.useDictionary = useDictionary;
exports.TransFromContext = TransFromContext;
exports.useTrans = useTrans;
exports.useLocaleStore = useLocaleStore;
exports.useLazyLocale = useLazyLocale;
const react_1 = require("react");
const core_js_1 = require("./core.js");
const format_js_1 = require("./format.js");
const react_trans_js_1 = require("./react-trans.js");
const I18nContext = (0, react_1.createContext)(null);
const EMPTY_MESSAGES = {};
function I18nProvider(props) {
    const messages = props.messages ?? EMPTY_MESSAGES;
    const value = (0, react_1.useMemo)(() => {
        const cache = new Map();
        return {
            locale: props.locale,
            dir: props.dir ?? (0, core_js_1.getLocaleDirection)(props.locale),
            messages,
            translator: (namespace) => {
                const key = namespace ?? '';
                let translator = cache.get(key);
                if (translator === undefined) {
                    translator = (0, core_js_1.buildTranslator)(messages, namespace, props.defaultMessages, props.locale, props.onMissing);
                    cache.set(key, translator);
                }
                return translator;
            },
        };
    }, [props.locale, messages, props.defaultMessages, props.dir, props.onMissing]);
    return (0, react_1.createElement)(I18nContext.Provider, { value }, props.children);
}
function useI18nContext() {
    const context = (0, react_1.useContext)(I18nContext);
    if (!context)
        throw new Error('[i18n] useTranslations called outside <I18nProvider>.');
    return context;
}
function useLocale() {
    return useI18nContext().locale;
}
function useTranslations(i18n, namespace) {
    const context = useI18nContext();
    void i18n;
    return context.translator(namespace);
}
function useTranslator(i18n, namespace) {
    const t = useTranslations(i18n, namespace);
    return (0, react_1.useMemo)(() => ({ t }), [t]);
}
function useFormatter(options = {}) {
    const locale = useLocale();
    const timeZone = options.timeZone;
    return (0, react_1.useMemo)(() => (0, format_js_1.createFormatter)(locale, { timeZone }), [locale, timeZone]);
}
function useI18n() {
    const context = useI18nContext();
    return { locale: context.locale, dir: context.dir, dictionary: context.messages };
}
function useDictionary() {
    return useI18nContext().messages;
}
function TransFromContext(props) {
    const context = useI18nContext();
    return (0, react_trans_js_1.Trans)({ ...props, t: context.translator(props.namespace) });
}
function useTrans(i18n, namespace) {
    const translator = useTranslations(i18n, namespace);
    return (0, react_1.useMemo)(() => (id, options) => (0, react_trans_js_1.Trans)({
        ...options,
        t: translator,
        id,
    }), [translator]);
}
function useLocaleStore(store) {
    const locale = (0, react_1.useSyncExternalStore)(store.subscribe, store.getLocale, store.getLocale);
    return (0, react_1.useMemo)(() => ({
        locale: locale,
        t: store.t,
        setLocale: store.setLocale,
    }), [locale, store]);
}
function useLazyLocale(localeSwitch) {
    const state = (0, react_1.useSyncExternalStore)(localeSwitch.subscribe, localeSwitch.getState, localeSwitch.getState);
    return (0, react_1.useMemo)(() => ({
        locale: state.locale,
        isLoading: state.isLoading,
        switchLocale: localeSwitch.switchLocale,
    }), [state, localeSwitch]);
}
