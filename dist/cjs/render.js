"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.localeParams = localeParams;
exports.localeRoutes = localeRoutes;
exports.staticLocale = staticLocale;
exports.bounceHtml = bounceHtml;
exports.createRenderPlan = createRenderPlan;
exports.createSsgPlan = createSsgPlan;
exports.createIsrPlan = createIsrPlan;
exports.createPprPlan = createPprPlan;
exports.createLocaleStore = createLocaleStore;
const routing_js_1 = require("./routing.js");
function localeParams(i18n, options = {}) {
    const param = options.param ?? 'locale';
    return i18n.locales.map((locale) => ({ [param]: locale }));
}
function localeRoutes(i18n, paths, options = {}) {
    const landing = options.landingPath === undefined ? '' : (0, routing_js_1.normalizeLanding)(options.landingPath);
    const routes = [];
    const bareDefault = options.strategy === 'as-needed';
    for (const locale of i18n.locales) {
        for (const path of paths) {
            const suffix = path === '/' ? landing : (0, routing_js_1.normalizeLanding)(path);
            const route = bareDefault && locale === i18n.defaultLocale
                ? suffix === '' ? '/' : suffix
                : `/${locale}${suffix}`;
            routes.push((0, routing_js_1.withTrailingSlash)((0, routing_js_1.withBasePath)(route, options.basePath), options.trailingSlash));
        }
    }
    return routes;
}
function staticLocale(i18n, raw) {
    return raw != null && i18n.hasLocale(raw) ? raw : null;
}
function bounceHtml(target, options = {}) {
    const safe = target.replace(/"/g, '&quot;');
    const lang = (options.lang ?? target.split('/')[1] ?? '').replace(/"/g, '&quot;');
    const delay = options.delay ?? 0;
    return [
        '<!DOCTYPE html>',
        `<html lang="${lang}">`,
        '<head>',
        '<meta charset="UTF-8" />',
        '<meta name="viewport" content="width=device-width, initial-scale=1.0" />',
        '<meta name="robots" content="noindex" />',
        `<meta http-equiv="refresh" content="${delay};url=${safe}" />`,
        `<link rel="canonical" href="${safe}" />`,
        `<title>${safe}</title>`,
        '</head>',
        `<body><a href="${safe}">${safe}</a></body>`,
        '</html>',
        '',
    ].join('\n');
}
function createRenderPlan(i18n, mode, options = {}) {
    const prerendered = mode === 'ssg' || mode === 'isr' || mode === 'ppr';
    return {
        mode,
        dynamicParams: (mode === 'isr'),
        params: prerendered ? localeParams(i18n, options) : [],
        routes: prerendered ? localeRoutes(i18n, options.paths ?? ['/'], options) : [],
        resolveLocale: prerendered
            ? (raw) => staticLocale(i18n, raw)
            : (raw) => i18n.resolveLocale(raw),
    };
}
function createSsgPlan(i18n, options = {}) {
    return createRenderPlan(i18n, 'ssg', options);
}
function createIsrPlan(i18n, options = {}) {
    return createRenderPlan(i18n, 'isr', options);
}
function createPprPlan(i18n, options = {}) {
    return createRenderPlan(i18n, 'ppr', options);
}
function browserLanguages() {
    if (typeof navigator === 'undefined')
        return null;
    return navigator.languages.length > 0 ? navigator.languages.join(',') : navigator.language;
}
function createLocaleStore(i18n, options = {}) {
    const cookie = options.cookie ?? routing_js_1.LOCALE_COOKIE;
    const stored = options.locale ??
        (typeof document === 'undefined' ? undefined : (0, routing_js_1.readLocaleCookie)(document.cookie, cookie));
    const detected = stored ?? (options.detect === true ? (0, routing_js_1.negotiateLocale)(i18n, browserLanguages()) : undefined);
    let current = i18n.resolveLocale(detected);
    const listeners = new Set();
    function setLocale(locale) {
        const resolved = i18n.resolveLocale(locale);
        if (resolved === current)
            return;
        current = resolved;
        if (options.persist !== false)
            (0, routing_js_1.writeLocaleCookie)(resolved, { name: cookie });
        for (const listener of listeners)
            listener();
    }
    return {
        getLocale: () => current,
        setLocale,
        subscribe(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        t: ((key, values, translateOptions) => {
            const translate = i18n.createTranslator(current);
            return translate(key, values, translateOptions);
        }),
    };
}
