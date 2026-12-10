"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.rtlLocales = void 0;
exports.normalizeLocaleTag = normalizeLocaleTag;
exports.isRTL = isRTL;
exports.getLocaleDirection = getLocaleDirection;
exports.makeLocaleResolver = makeLocaleResolver;
function normalizeLocaleTag(value) {
    return value.trim().replace(/_/g, '-').toLowerCase();
}
exports.rtlLocales = [
    'ar',
    'arc',
    'ckb',
    'dv',
    'fa',
    'he',
    'ku',
    'ps',
    'sd',
    'ug',
    'ur',
    'yi',
];
function isRTL(locale) {
    const language = normalizeLocaleTag(locale).split('-')[0];
    if (exports.rtlLocales.includes(language))
        return true;
    try {
        const info = new Intl.Locale(locale).textInfo;
        return info?.direction === 'rtl';
    }
    catch {
        return false;
    }
}
function getLocaleDirection(locale) {
    return isRTL(locale) ? 'rtl' : 'ltr';
}
function makeLocaleResolver(locales, defaultLocale) {
    return (value) => {
        if (value == null)
            return defaultLocale;
        const wanted = normalizeLocaleTag(value);
        const exact = locales.find((locale) => normalizeLocaleTag(locale) === wanted);
        if (exact !== undefined)
            return exact;
        const language = wanted.split('-')[0];
        const byLanguage = locales.find((locale) => normalizeLocaleTag(locale).split('-')[0] === language);
        return byLanguage ?? defaultLocale;
    };
}
