import { makeLocaleResolver } from './locale.js';
import { checkDictionaries, isMessageTree, missingKeysIn, placeholderMismatches, resolveMessage } from './dictionary.js';
import { buildTranslator } from './translator.js';
export function defineI18n(config) {
    const { locales, defaultLocale, messages } = config;
    if (!locales.includes(defaultLocale)) {
        throw new Error(`[i18n] defaultLocale "${defaultLocale}" is not listed in locales.`);
    }
    for (const locale of locales) {
        if (messages[locale] === undefined) {
            throw new Error(`[i18n] no messages provided for locale "${locale}".`);
        }
        if (isMessageTree(messages[locale]) === false) {
            throw new Error(`[i18n] messages for "${locale}" is not a dictionary of strings.`);
        }
    }
    for (const locale of locales)
        deepFreeze(messages[locale]);
    Object.freeze(messages);
    const fallbackMessages = messages[defaultLocale];
    const resolveLocale = makeLocaleResolver(locales, defaultLocale);
    const hasLocale = (value) => locales.includes(value);
    const rawMessages = (locale) => messages[resolveLocale(locale)];
    const getMessages = (locale) => rawMessages(locale);
    const hasKey = (locale, key) => resolveMessage(rawMessages(resolveLocale(locale)), key) !== undefined;
    const missingKeys = (locale) => missingKeysIn(fallbackMessages, getMessages(locale));
    const surplusKeys = (locale) => missingKeysIn(getMessages(locale), fallbackMessages);
    const messageReport = (locale) => ({
        missing: missingKeys(locale),
        surplus: surplusKeys(locale),
    });
    const placeholderReport = (locale) => placeholderMismatches(fallbackMessages, getMessages(locale));
    function checkMessages() {
        checkDictionaries(locales, defaultLocale, messageReport, placeholderReport);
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
            translator = buildTranslator(current, namespace, current === fallbackMessages ? undefined : fallbackMessages, resolveLocale(locale), config.onMissing);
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
export function deepFreeze(value) {
    if (value === null || typeof value !== 'object' || Object.isFrozen(value))
        return value;
    Object.freeze(value);
    for (const key of Object.keys(value))
        deepFreeze(value[key]);
    return value;
}
