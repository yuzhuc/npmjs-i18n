import { AsyncLocalStorage } from 'node:async_hooks';
export function createI18nRuntime(i18n) {
    if (typeof AsyncLocalStorage !== 'function') {
        throw new Error('[i18n] createI18nRuntime needs AsyncLocalStorage; it cannot run on edge runtime.');
    }
    const storage = new AsyncLocalStorage();
    function run(locale, fn) {
        const resolved = i18n.resolveLocale(locale);
        return storage.run({ locale: resolved, messages: i18n.getMessages(resolved) }, fn);
    }
    function getScope() {
        const scope = storage.getStore();
        if (!scope) {
            throw new Error('[i18n] no request scope. Wrap the request in runtime.run(locale, fn) or pass locale explicitly.');
        }
        return scope;
    }
    function getLocale() {
        return getScope().locale;
    }
    function getTranslations(namespace) {
        return i18n.createTranslator(getLocale(), namespace);
    }
    function t(key, values, options) {
        return getTranslations()(key, values, options);
    }
    return { i18n, run, getScope, getLocale, getTranslations, t };
}
export { assertLocaleParam, resolveLocaleParam } from './internal/params.js';
