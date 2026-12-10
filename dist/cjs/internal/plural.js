"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PLURAL_FORM = void 0;
exports.pluralCategory = pluralCategory;
exports.splitForms = splitForms;
exports.selectPluralForm = selectPluralForm;
const cardinalRules = new Map();
const ordinalRules = new Map();
const RULE_CACHE_LIMIT = 200;
function rulesFor(locale, ordinal = false) {
    const cache = ordinal ? ordinalRules : cardinalRules;
    const key = locale;
    let rules = cache.get(key);
    if (rules === undefined) {
        rules = new Intl.PluralRules(locale, ordinal ? { type: 'ordinal' } : undefined);
        if (cache.size >= RULE_CACHE_LIMIT)
            cache.clear();
        cache.set(key, rules);
    }
    return rules;
}
const PLURAL_CACHE_LIMIT = 200;
const cardinalCategories = new Map();
const ordinalCategories = new Map();
function pluralCategory(locale, count, ordinal = false) {
    const caches = ordinal ? ordinalCategories : cardinalCategories;
    let perLocale = caches.get(locale);
    if (perLocale === undefined) {
        perLocale = new Map();
        if (caches.size >= RULE_CACHE_LIMIT)
            caches.clear();
        caches.set(locale, perLocale);
    }
    let category = perLocale.get(count);
    if (category === undefined) {
        category = rulesFor(locale, ordinal).select(count);
        if (perLocale.size >= PLURAL_CACHE_LIMIT)
            perLocale.clear();
        perLocale.set(count, category);
    }
    return category;
}
exports.PLURAL_FORM = /^(zero|one|two|few|many|other):(.*)$/;
const FORM_CACHE_LIMIT = 2000;
const formCache = new Map();
function splitForms(text) {
    const parts = [];
    let depth = 0;
    let current = '';
    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        if (char === "'") {
            current += char;
            if (text[i + 1] === "'") {
                current += text[i + 1];
                i++;
                continue;
            }
            const next = text[i + 1];
            if (next === '{' || next === '}' || next === '#') {
                const close = text.indexOf("'", i + 1);
                if (close !== -1) {
                    current += text.slice(i + 1, close + 1);
                    i = close;
                }
            }
            continue;
        }
        if (char === '{')
            depth++;
        else if (char === '}' && depth > 0)
            depth--;
        if (char === '|' && depth === 0) {
            parts.push(current);
            current = '';
            continue;
        }
        current += char;
    }
    parts.push(current);
    return parts;
}
function formsOf(text) {
    let forms = formCache.get(text);
    if (forms !== undefined)
        return forms;
    let parsed = null;
    for (const part of splitForms(text)) {
        const match = exports.PLURAL_FORM.exec(part.trim());
        if (match === null)
            continue;
        parsed ??= {};
        parsed[match[1]] = match[2].trim();
    }
    if (formCache.size >= FORM_CACHE_LIMIT)
        formCache.clear();
    formCache.set(text, parsed);
    return parsed;
}
function selectPluralForm(text, count, locale) {
    const forms = formsOf(text);
    if (forms === null)
        return text;
    const selected = pluralCategory(locale, count);
    return forms[selected] ?? forms.other ?? forms[Object.keys(forms)[0]] ?? text;
}
