"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.localeParams = localeParams;
exports.localeRoutes = localeRoutes;
exports.staticLocale = staticLocale;
exports.bounceHtml = bounceHtml;
exports.rootRedirectScript = rootRedirectScript;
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
function rootRedirectScript(input, options = {}) {
    const json = (value) => JSON.stringify(value).replace(/</g, '\\u003c');
    const landing = options.landingPath === undefined ? '' : (0, routing_js_1.normalizeLanding)(options.landingPath);
    const base = (0, routing_js_1.normalizeBasePath)(options.basePath);
    const head = 'var L=[' + input.locales.map(json).join(',') + '],' +
        'D=' + json(input.defaultLocale) + ',' +
        'P=' + json(landing) + ',' +
        'C=' + json(options.cookie ?? routing_js_1.LOCALE_COOKIE) + ',' +
        'B=' + json(base) + ',' +
        'A=' + (options.strategy === 'as-needed' ? 'true' : 'false') + ';';
    return ('try{(function(){' +
        head +
        'function nn(s){return String(s).toLowerCase().replace(/_/g,"-")}' +
        'function ex(v){v=nn(v);for(var i=0;i<L.length;i++){if(nn(L[i])===v)return L[i]}return null}' +
        'function px(v){var b=nn(v).split("-")[0];for(var j=0;j<L.length;j++){if(nn(L[j]).split("-")[0]===b)return L[j]}return null}' +
        'var ck=null,parts=document.cookie.split(";");' +
        'for(var p=0;p<parts.length;p++){' +
        'var e=parts[p].indexOf("=");if(e<0){continue}' +
        'if(parts[p].slice(0,e).trim()!==C){continue}' +
        'var v=parts[p].slice(e+1).trim();' +
        'try{ck=decodeURIComponent(v)}catch(x){ck=v}break}' +
        'var loc=ck?(ex(ck)||px(ck)):null;' +
        'if(!loc){var ls=(navigator.languages&&navigator.languages.length)?navigator.languages:[navigator.language||""];' +
        'for(var k=0;k<ls.length&&!loc;k++){var t=ls[k]||"";if(!t){continue}' +
        'loc=ex(t)||px(t)}}' +
        'if(!loc){loc=D}' +
        'var path=(A&&loc===D)?(P||"/"):("/"+loc+P);' +
        'var tgt=(path==="/")?(B||"/"):(B+path);' +
        'location.replace(tgt+location.search)' +
        '})()}catch(e){}');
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
    if (typeof window === 'undefined' || typeof navigator === 'undefined')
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
