"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.formatDate = formatDate;
exports.formatTime = formatTime;
exports.formatDateTime = formatDateTime;
exports.formatRelativeDate = formatRelativeDate;
exports.formatLocaleName = formatLocaleName;
exports.formatDuration = formatDuration;
exports.formatList = formatList;
exports.formatNumber = formatNumber;
exports.formatCurrency = formatCurrency;
exports.formatCompactNumber = formatCompactNumber;
exports.createFormatter = createFormatter;
const DATE_OPTIONS = {
    short: { year: 'numeric', month: 'numeric', day: 'numeric' },
    medium: { year: 'numeric', month: 'short', day: 'numeric' },
    long: { year: 'numeric', month: 'long', day: 'numeric' },
    full: { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' },
};
const toDate = (value) => value instanceof Date ? value : new Date(value);
const isValid = (date) => !Number.isNaN(date.getTime());
const dateFormats = new Map();
const numberFormats = new Map();
const relativeFormats = new Map();
const listFormats = new Map();
const FORMAT_CACHE_LIMIT = 200;
function dateTimeFormat(locale, key, options) {
    const cacheKey = `${locale}|${key}|${options.timeZone ?? ''}`;
    let format = dateFormats.get(cacheKey);
    if (format === undefined) {
        format = new Intl.DateTimeFormat(locale, options);
        if (dateFormats.size >= FORMAT_CACHE_LIMIT)
            dateFormats.clear();
        dateFormats.set(cacheKey, format);
    }
    return format;
}
function formatDate(value, locale, format = 'medium', options = {}) {
    const date = toDate(value);
    if (!isValid(date))
        return '';
    if (format === 'relative')
        return formatRelativeDate(date, locale);
    return dateTimeFormat(locale, `d:${format}`, {
        ...DATE_OPTIONS[format],
        ...(options.timeZone === undefined ? {} : { timeZone: options.timeZone }),
    }).format(date);
}
function formatTime(value, locale, format = 'medium', options = {}) {
    const date = toDate(value);
    if (!isValid(date))
        return '';
    return dateTimeFormat(locale, `t:${format}`, {
        timeStyle: format,
        ...(options.timeZone === undefined ? {} : { timeZone: options.timeZone }),
    }).format(date);
}
function formatDateTime(value, locale, format = 'medium', options = {}) {
    const date = toDate(value);
    if (!isValid(date))
        return '';
    return dateTimeFormat(locale, `dt:${format}`, {
        dateStyle: format,
        timeStyle: format,
        ...(options.timeZone === undefined ? {} : { timeZone: options.timeZone }),
    }).format(date);
}
function formatRelativeDate(date, locale, now = Date.now()) {
    const target = toDate(date);
    const reference = now instanceof Date ? now.getTime() : now;
    if (!isValid(target) || !Number.isFinite(reference))
        return '';
    const seconds = Math.trunc((reference - target.getTime()) / 1000);
    const magnitude = Math.abs(seconds);
    const direction = seconds < 0 ? 1 : -1;
    const minutes = Math.floor(magnitude / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);
    const months = Math.floor(days / 30);
    const years = Math.floor(days / 365);
    let rtf = relativeFormats.get(locale);
    if (rtf === undefined) {
        rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
        if (relativeFormats.size >= FORMAT_CACHE_LIMIT)
            relativeFormats.clear();
        relativeFormats.set(locale, rtf);
    }
    if (magnitude < 60)
        return rtf.format(direction * magnitude, 'second');
    if (minutes < 60)
        return rtf.format(direction * minutes, 'minute');
    if (hours < 24)
        return rtf.format(direction * hours, 'hour');
    if (days < 30)
        return rtf.format(direction * days, 'day');
    if (months < 12)
        return rtf.format(direction * months, 'month');
    return rtf.format(direction * years, 'year');
}
const displayNames = new Map();
function formatLocaleName(code, inLocale, type = 'language') {
    const key = `${inLocale}|${type}`;
    let names = displayNames.get(key);
    if (names === undefined) {
        try {
            names = new Intl.DisplayNames(inLocale, { type });
        }
        catch {
            names = null;
        }
        if (displayNames.size >= FORMAT_CACHE_LIMIT)
            displayNames.clear();
        displayNames.set(key, names);
    }
    if (names === null)
        return code;
    try {
        return names.of(code) ?? code;
    }
    catch {
        return code;
    }
}
const DURATION_UNITS = [
    ['years', 'year'],
    ['months', 'month'],
    ['weeks', 'week'],
    ['days', 'day'],
    ['hours', 'hour'],
    ['minutes', 'minute'],
    ['seconds', 'second'],
    ['milliseconds', 'millisecond'],
    ['microseconds', 'microsecond'],
    ['nanoseconds', 'nanosecond'],
];
const durationFormats = new Map();
function formatDuration(duration, locale) {
    let formatter = durationFormats.get(locale);
    if (formatter === undefined) {
        const Factory = Intl
            .DurationFormat;
        try {
            formatter = Factory === undefined ? null : new Factory(locale, { style: 'long' });
        }
        catch {
            formatter = null;
        }
        if (durationFormats.size >= FORMAT_CACHE_LIMIT)
            durationFormats.clear();
        durationFormats.set(locale, formatter);
    }
    if (formatter !== null)
        return formatter.format(duration);
    const parts = [];
    for (const [field, unit] of DURATION_UNITS) {
        const value = duration[field];
        if (value === undefined)
            continue;
        parts.push(formatNumber(value, locale, 'decimal', { style: 'unit', unit, unitDisplay: 'long' }));
    }
    return formatList(parts, locale, 'unit');
}
function formatList(items, locale, type = 'conjunction') {
    const key = `${locale}|${type}`;
    let formatter = listFormats.get(key);
    if (formatter === undefined) {
        formatter = new Intl.ListFormat(locale, { style: 'long', type });
        if (listFormats.size >= FORMAT_CACHE_LIMIT)
            listFormats.clear();
        listFormats.set(key, formatter);
    }
    return formatter.format(items);
}
const NUMBER_OPTIONS = {
    decimal: {},
    currency: { style: 'currency', currency: 'USD' },
    percent: { style: 'percent' },
};
function formatNumber(value, locale, format = 'decimal', options) {
    const merged = { ...NUMBER_OPTIONS[format], ...options };
    const key = options === undefined ? `${locale}|${format}` : `${locale}|${format}|${JSON.stringify(merged)}`;
    let formatter = numberFormats.get(key);
    if (formatter === undefined) {
        formatter = new Intl.NumberFormat(locale, merged);
        if (numberFormats.size >= FORMAT_CACHE_LIMIT)
            numberFormats.clear();
        numberFormats.set(key, formatter);
    }
    return formatter.format(value);
}
function formatCurrency(value, locale, currency = 'USD') {
    return formatNumber(value, locale, 'currency', { currency });
}
function formatCompactNumber(value, locale) {
    return formatNumber(value, locale, 'decimal', { notation: 'compact', compactDisplay: 'short' });
}
function createFormatter(locale, options = {}) {
    return {
        date: (value, format) => formatDate(value, locale, format, options),
        time: (value, format) => formatTime(value, locale, format, options),
        dateTime: (value, format) => formatDateTime(value, locale, format, options),
        relativeDate: (value, now) => formatRelativeDate(value, locale, now),
        list: (items, type) => formatList(items, locale, type),
        localeName: (code, type) => formatLocaleName(code, locale, type),
        duration: (duration) => formatDuration(duration, locale),
        number: (value, format, numberOptions) => formatNumber(value, locale, format, numberOptions),
        currency: (value, currency) => formatCurrency(value, locale, currency),
        compact: (value) => formatCompactNumber(value, locale),
    };
}
