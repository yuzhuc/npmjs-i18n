"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveLocaleParam = exports.assertLocaleParam = void 0;
exports.createI18nRuntime = createI18nRuntime;
const node_async_hooks_1 = require("node:async_hooks");
function createI18nRuntime(i18n) {
    if (typeof node_async_hooks_1.AsyncLocalStorage !== 'function') {
        throw new Error('[i18n] createI18nRuntime needs AsyncLocalStorage; it cannot run on edge runtime.');
    }
    const storage = new node_async_hooks_1.AsyncLocalStorage();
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
var params_js_1 = require("./internal/params.js");
Object.defineProperty(exports, "assertLocaleParam", { enumerable: true, get: function () { return params_js_1.assertLocaleParam; } });
Object.defineProperty(exports, "resolveLocaleParam", { enumerable: true, get: function () { return params_js_1.resolveLocaleParam; } });
