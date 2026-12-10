'use client';
import { cloneElement, createContext, createElement, Fragment, isValidElement, useContext, useMemo, useSyncExternalStore, } from 'react';
import { buildTranslator, getLocaleDirection, } from './core.js';
import { createFormatter } from './format.js';
import { Trans } from './react-trans.js';
const I18nContext = createContext(null);
const EMPTY_MESSAGES = {};
export function I18nProvider(props) {
    const messages = props.messages ?? EMPTY_MESSAGES;
    const value = useMemo(() => {
        const cache = new Map();
        return {
            locale: props.locale,
            dir: props.dir ?? getLocaleDirection(props.locale),
            messages,
            translator: (namespace) => {
                const key = namespace ?? '';
                let translator = cache.get(key);
                if (translator === undefined) {
                    translator = buildTranslator(messages, namespace, props.defaultMessages, props.locale, props.onMissing);
                    cache.set(key, translator);
                }
                return translator;
            },
        };
    }, [props.locale, messages, props.defaultMessages, props.dir, props.onMissing]);
    return createElement(I18nContext.Provider, { value }, props.children);
}
function useI18nContext() {
    const context = useContext(I18nContext);
    if (!context)
        throw new Error('[i18n] useTranslations called outside <I18nProvider>.');
    return context;
}
export function useLocale() {
    return useI18nContext().locale;
}
export function useTranslations(i18n, namespace) {
    const context = useI18nContext();
    void i18n;
    return context.translator(namespace);
}
export function useTranslator(i18n, namespace) {
    const t = useTranslations(i18n, namespace);
    return useMemo(() => ({ t }), [t]);
}
export function useFormatter(options = {}) {
    const locale = useLocale();
    const timeZone = options.timeZone;
    return useMemo(() => createFormatter(locale, { timeZone }), [locale, timeZone]);
}
export function useI18n() {
    const context = useI18nContext();
    return { locale: context.locale, dir: context.dir, dictionary: context.messages };
}
export function useDictionary() {
    return useI18nContext().messages;
}
export function TransFromContext(props) {
    const context = useI18nContext();
    return Trans({ ...props, t: context.translator(props.namespace) });
}
export function useTrans(i18n, namespace) {
    const translator = useTranslations(i18n, namespace);
    return useMemo(() => (id, options) => Trans({
        ...options,
        t: translator,
        id,
    }), [translator]);
}
export function useLocaleStore(store) {
    const locale = useSyncExternalStore(store.subscribe, store.getLocale, store.getLocale);
    return useMemo(() => ({
        locale: locale,
        t: store.t,
        setLocale: store.setLocale,
    }), [locale, store]);
}
export function useLazyLocale(localeSwitch) {
    const state = useSyncExternalStore(localeSwitch.subscribe, localeSwitch.getState, localeSwitch.getState);
    return useMemo(() => ({
        locale: state.locale,
        isLoading: state.isLoading,
        switchLocale: localeSwitch.switchLocale,
    }), [state, localeSwitch]);
}
