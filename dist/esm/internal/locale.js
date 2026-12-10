export function normalizeLocaleTag(value) {
    return value.trim().replace(/_/g, '-').toLowerCase();
}
export const rtlLocales = [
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
export function isRTL(locale) {
    const language = normalizeLocaleTag(locale).split('-')[0];
    if (rtlLocales.includes(language))
        return true;
    try {
        const info = new Intl.Locale(locale).textInfo;
        return info?.direction === 'rtl';
    }
    catch {
        return false;
    }
}
export function getLocaleDirection(locale) {
    return isRTL(locale) ? 'rtl' : 'ltr';
}
export function makeLocaleResolver(locales, defaultLocale) {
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
