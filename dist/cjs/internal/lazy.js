"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.defineLazyI18n = defineLazyI18n;
exports.createLocaleLoader = createLocaleLoader;
exports.createLocaleSwitch = createLocaleSwitch;
const locale_js_1 = require("./locale.js");
const dictionary_js_1 = require("./dictionary.js");
const translator_js_1 = require("./translator.js");
const createI18n_js_1 = require("./createI18n.js");
function defineLazyI18n(config) {
    const { locales, defaultLocale, messages } = config;
    if (!locales.includes(defaultLocale)) {
        throw new Error(`[i18n] defaultLocale "${defaultLocale}" is not listed in locales.`);
    }
    const loaded = messages;
    if (loaded[defaultLocale] === undefined) {
        throw new Error(`[i18n] no messages provided for the default locale "${defaultLocale}".`);
    }
    for (const locale of locales) {
        const dict = loaded[locale];
        if (dict === undefined)
            continue;
        if ((0, dictionary_js_1.isMessageTree)(dict) === false) {
            throw new Error(`[i18n] messages for "${locale}" is not a dictionary of strings.`);
        }
        (0, createI18n_js_1.deepFreeze)(dict);
    }
    const fallbackMessages = loaded[defaultLocale];
    const resolveLocale = (0, locale_js_1.makeLocaleResolver)(locales, defaultLocale);
    const hasLocale = (value) => locales.includes(value);
    const isLoaded = (locale) => loaded[locale] !== undefined;
    const need = (locale) => {
        const dict = loaded[locale];
        if (dict === undefined) {
            throw new Error(`[i18n] "${locale}" is not loaded yet; call registerMessages("${locale}", messages) first.`);
        }
        return dict;
    };
    const rawMessages = (locale) => need(resolveLocale(locale));
    const getMessages = (locale) => rawMessages(locale);
    const hasKey = (locale, key) => (0, dictionary_js_1.resolveMessage)(rawMessages(resolveLocale(locale)), key) !== undefined;
    const missingKeys = (locale) => (0, dictionary_js_1.missingKeysIn)(fallbackMessages, getMessages(locale));
    const surplusKeys = (locale) => (0, dictionary_js_1.missingKeysIn)(getMessages(locale), fallbackMessages);
    const messageReport = (locale) => ({
        missing: missingKeys(locale),
        surplus: surplusKeys(locale),
    });
    const placeholderReport = (locale) => (0, dictionary_js_1.placeholderMismatches)(fallbackMessages, getMessages(locale));
    function checkMessages() {
        (0, dictionary_js_1.checkDictionaries)(locales, defaultLocale, messageReport, placeholderReport, isLoaded);
    }
    const getLocaleLabel = (locale) => {
        const resolved = resolveLocale(locale);
        return config.displayNames?.[resolved] ?? { native: resolved, english: resolved };
    };
    const getLocaleName = (locale) => {
        const resolved = resolveLocale(locale);
        return config.displayNames?.[resolved]?.english ?? resolved;
    };
    const translators = new Map();
    function createTranslatorFor(locale, namespace) {
        const ns = namespace ?? '';
        let perLocale = translators.get(locale);
        if (perLocale === undefined) {
            perLocale = new Map();
            translators.set(locale, perLocale);
        }
        let translator = perLocale.get(ns);
        if (translator === undefined) {
            const current = rawMessages(locale);
            translator = (0, translator_js_1.buildTranslator)(current, namespace, current === fallbackMessages ? undefined : fallbackMessages, resolveLocale(locale), config.onMissing);
            perLocale.set(ns, translator);
        }
        return translator;
    }
    function registerMessages(locale, dict) {
        if (!locales.includes(locale)) {
            throw new Error(`[i18n] "${locale}" is not a declared locale.`);
        }
        if (!(0, dictionary_js_1.isMessageTree)(dict)) {
            throw new Error(`[i18n] messages for "${locale}" is not a dictionary of strings.`);
        }
        (0, createI18n_js_1.deepFreeze)(dict);
        loaded[locale] = dict;
        translators.delete(locale);
        if (locale === defaultLocale)
            return;
        if (typeof process === 'undefined' || process.env.NODE_ENV !== 'development')
            return;
        const missing = (0, dictionary_js_1.missingKeysIn)(fallbackMessages, dict);
        if (missing.length > 0) {
            console.warn(`[i18n] Missing keys in "${locale}": ${missing.join(', ')}`);
        }
        const surplus = (0, dictionary_js_1.missingKeysIn)(dict, fallbackMessages);
        if (surplus.length > 0) {
            console.warn(`[i18n] Keys in "${locale}" are absent from "${defaultLocale}": ${surplus.join(', ')}`);
        }
        for (const { key, missing: gone, surplus: extra } of (0, dictionary_js_1.placeholderMismatches)(fallbackMessages, dict)) {
            const parts = [
                gone.length === 0 ? '' : `missing ${gone.map((name) => `{${name}}`).join(', ')}`,
                extra.length === 0 ? '' : `unexpected ${extra.map((name) => `{${name}}`).join(', ')}`,
            ].filter((part) => part !== '');
            console.warn(`[i18n] "${key}" in "${locale}" does not match "${defaultLocale}": ${parts.join('; ')}`);
        }
    }
    return {
        locales,
        defaultLocale,
        defaultMessages: fallbackMessages,
        messages,
        hasLocale,
        resolveLocale,
        getMessages,
        hasKey,
        missingKeys,
        surplusKeys,
        messageReport,
        placeholderReport,
        checkMessages,
        getLocaleLabel,
        getLocaleName,
        createTranslator: createTranslatorFor,
        isLoaded,
        registerMessages,
    };
}
function unwrapModule(mod) {
    if (Object.keys(mod).length === 1) {
        const only = mod.default;
        if (only !== undefined && (0, dictionary_js_1.isMessageTree)(only))
            return only;
    }
    return mod;
}
function createLocaleLoader(i18n, importer) {
    const flying = new Map();
    return (locale) => {
        if (i18n.isLoaded(locale))
            return Promise.resolve(locale);
        let pending = flying.get(locale);
        if (pending === undefined) {
            pending = importer(locale).then((mod) => {
                flying.delete(locale);
                i18n.registerMessages(locale, unwrapModule(mod));
                return locale;
            }, (error) => {
                flying.delete(locale);
                throw error;
            });
            flying.set(locale, pending);
        }
        return pending;
    };
}
function createLocaleSwitch(options) {
    let state = { locale: options.initialLocale, isLoading: false };
    const listeners = new Set();
    let token = 0;
    function setState(next) {
        state = next;
        for (const listener of listeners)
            listener();
    }
    async function switchLocale(target) {
        const mine = ++token;
        if (target === state.locale) {
            await options.loadLocale(target);
            return true;
        }
        setState({ locale: state.locale, isLoading: true });
        let loaded;
        try {
            loaded = await options.loadLocale(target);
        }
        catch (error) {
            if (mine === token)
                setState({ locale: state.locale, isLoading: false });
            throw error;
        }
        if (mine !== token)
            return false;
        setState({ locale: loaded, isLoading: false });
        return true;
    }
    return {
        getState: () => state,
        subscribe(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        switchLocale,
    };
}
