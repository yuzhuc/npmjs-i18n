"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveLocaleParam = resolveLocaleParam;
exports.assertLocaleParam = assertLocaleParam;
function readParam(params, paramName) {
    let raw = params?.[paramName];
    if (raw === undefined && paramName !== 'locale')
        raw = params?.locale;
    if (Array.isArray(raw))
        raw = raw[0];
    if (typeof raw !== 'string' || raw.length === 0) {
        throw new Error(`[i18n] missing "${paramName}" route param; expected app/[${paramName}]/… structure.`);
    }
    return raw;
}
async function resolveLocaleParam(value, paramName = 'locale') {
    const awaited = value !== null && typeof value === 'object' && 'then' in value ? await value : value;
    return readParam(awaited, paramName);
}
function assertLocaleParam(value, paramName = 'locale') {
    if (value !== null && typeof value === 'object' && 'then' in value) {
        throw new Error(`[i18n] "${paramName}" is a Promise here; await it first or use resolveLocaleParam().`);
    }
    if (typeof value === 'string')
        return readParam({ [paramName]: value }, paramName);
    return readParam(value, paramName);
}
