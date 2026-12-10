"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.hasOwn = void 0;
exports.resolveNode = resolveNode;
exports.resolveMessage = resolveMessage;
exports.formatMessage = formatMessage;
exports.missingKeysIn = missingKeysIn;
exports.flattenKeys = flattenKeys;
exports.placeholdersIn = placeholdersIn;
exports.placeholderMismatches = placeholderMismatches;
exports.isMessageTree = isMessageTree;
exports.checkDictionaries = checkDictionaries;
const message_js_1 = require("./message.js");
const hasOwn = (target, key) => Object.prototype.hasOwnProperty.call(target, key);
exports.hasOwn = hasOwn;
const toParts = (key) => typeof key === 'string' ? key.split('.') : key;
function walkNode(messages, key) {
    let node = messages;
    for (const part of toParts(key)) {
        if (typeof node !== 'object' || !(0, exports.hasOwn)(node, part))
            return undefined;
        node = node[part];
    }
    return node;
}
function resolveNode(messages, key) {
    return walkNode(messages, key);
}
function resolveMessage(messages, key) {
    const node = walkNode(messages, key);
    return typeof node === 'string' ? node : undefined;
}
function formatMessage(template, values) {
    if (!values)
        return template;
    return template.replace(/\{(\w+)\}/g, (raw, name) => (0, exports.hasOwn)(values, name) ? String(values[name]) : raw);
}
function missingKeysIn(reference, target) {
    const missing = [];
    const visit = (ref, tgt, path) => {
        for (const key of Object.keys(ref)) {
            const full = path ? `${path}.${key}` : key;
            if (!(0, exports.hasOwn)(tgt, key)) {
                missing.push(full);
                continue;
            }
            const expected = ref[key];
            const actual = tgt[key];
            if (typeof expected === 'object' && typeof actual === 'object') {
                visit(expected, actual, full);
            }
            else if (typeof expected !== typeof actual) {
                missing.push(full);
            }
        }
    };
    visit(reference, target, '');
    return missing;
}
function flattenKeys(messages, prefix = '') {
    const keys = [];
    for (const key of Object.keys(messages)) {
        const full = prefix ? `${prefix}.${key}` : key;
        const value = messages[key];
        if (typeof value === 'string') {
            keys.push(full);
        }
        else {
            for (const nested of flattenKeys(value, full))
                keys.push(nested);
        }
    }
    return keys;
}
function placeholdersIn(message) {
    const names = new Set();
    for (const match of (0, message_js_1.stripQuoted)(message).matchAll(/\{\s*([A-Za-z0-9_][\w.-]*)\s*(?=[,}])/g)) {
        names.add(match[1]);
    }
    return [...names];
}
function placeholderMismatches(reference, target) {
    const result = [];
    const visit = (ref, tgt, path) => {
        for (const key of Object.keys(ref)) {
            const full = path ? `${path}.${key}` : key;
            if (!(0, exports.hasOwn)(tgt, key))
                continue;
            const expected = ref[key];
            const actual = tgt[key];
            if (typeof expected === 'object' && typeof actual === 'object') {
                visit(expected, actual, full);
                continue;
            }
            if (typeof expected !== 'string' || typeof actual !== 'string')
                continue;
            const want = placeholdersIn(expected);
            const got = placeholdersIn(actual);
            const missing = want.filter((name) => !got.includes(name));
            const surplus = got.filter((name) => !want.includes(name));
            if (missing.length > 0 || surplus.length > 0)
                result.push({ key: full, missing, surplus });
        }
    };
    visit(reference, target, '');
    return result;
}
function isMessageTree(value) {
    if (value === null || typeof value !== 'object' || Array.isArray(value))
        return false;
    return Object.values(value).every((entry) => typeof entry === 'string' || isMessageTree(entry));
}
function checkDictionaries(locales, defaultLocale, messageReport, placeholderReport, isLoaded = () => true) {
    if (typeof process === 'undefined' || process.env.NODE_ENV !== 'development')
        return;
    for (const locale of locales) {
        if (locale === defaultLocale || !isLoaded(locale))
            continue;
        const { missing, surplus } = messageReport(locale);
        if (missing.length > 0) {
            console.warn(`[i18n] Missing keys in "${locale}": ${missing.join(', ')}`);
        }
        if (surplus.length > 0) {
            console.warn(`[i18n] Keys in "${locale}" are absent from "${defaultLocale}": ${surplus.join(', ')}`);
        }
        for (const { key, missing: gone, surplus: extra } of placeholderReport(locale)) {
            const parts = [
                gone.length === 0 ? '' : `missing ${gone.map((name) => `{${name}}`).join(', ')}`,
                extra.length === 0 ? '' : `unexpected ${extra.map((name) => `{${name}}`).join(', ')}`,
            ].filter((part) => part !== '');
            console.warn(`[i18n] "${key}" in "${locale}" does not match "${defaultLocale}": ${parts.join('; ')}`);
        }
    }
}
