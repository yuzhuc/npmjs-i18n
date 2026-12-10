"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.defineI18n = defineI18n;
exports.deepFreeze = deepFreeze;
const locale_js_1 = require("./locale.js");
const dictionary_js_1 = require("./dictionary.js");
const translator_js_1 = require("./translator.js");
function defineI18n(config) {
    const { locales, defaultLocale, messages } = config;
    if (!locales.includes(defaultLocale)) {
        throw new Error(`[i18n] defaultLocale "${defaultLocale}" is not listed in locales.`);
    }
    for (const locale of locales) {
        if (messages[locale] === undefined) {
            throw new Error(`[i18n] no messages provided for locale "${locale}".`);
        }
        if ((0, dictionary_js_1.isMessageTree)(messages[locale]) === false) {
            throw new Error(`[i18n] messages for "${locale}" is not a dictionary of strings.`);
        }
    }
    for (const locale of locales)
        deepFreeze(messages[locale]);
    Object.freeze(messages);
    const fallbackMessages = messages[defaultLocale];
    const resolveLocale = (0, locale_js_1.makeLocaleResolver)(locales, defaultLocale);
    const hasLocale = (value) => locales.includes(value);
    const rawMessages = (locale) => messages[resolveLocale(locale)];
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
        (0, dictionary_js_1.checkDictionaries)(locales, defaultLocale, messageReport, placeholderReport);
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
    };
}
function deepFreeze(value) {
    if (value === null || typeof value !== 'object' || Object.isFrozen(value))
        return value;
    Object.freeze(value);
    for (const key of Object.keys(value))
        deepFreeze(value[key]);
    return value;
}
