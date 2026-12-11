"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.i18nStaticParams = i18nStaticParams;
exports.getI18n = getI18n;
exports.getI18nLocale = getI18nLocale;
exports.getI18nLocaleOrNull = getI18nLocaleOrNull;
exports.localeFromRequest = localeFromRequest;
exports.localeMetadata = localeMetadata;
exports.createLocaleMiddleware = createLocaleMiddleware;
const params_js_1 = require("./internal/params.js");
const render_js_1 = require("./render.js");
const routing_js_1 = require("./routing.js");
const seo_js_1 = require("./seo.js");
function i18nStaticParams(i18n, options = {}) {
    return () => (0, render_js_1.localeParams)(i18n, options);
}
async function getI18n(params, i18n, options = {}) {
    const raw = await (0, params_js_1.resolveLocaleParam)(params, options.param ?? 'locale');
    const locale = i18n.resolveLocale(raw);
    const dictionary = i18n.getMessages(locale);
    return {
        locale,
        t: i18n.createTranslator(locale),
        dictionary,
    };
}
async function getI18nLocale(params, i18n, options = {}) {
    return i18n.resolveLocale(await (0, params_js_1.resolveLocaleParam)(params, options.param ?? 'locale'));
}
async function getI18nLocaleOrNull(params, i18n, options = {}) {
    const raw = await (0, params_js_1.resolveLocaleParam)(params, options.param ?? 'locale');
    return i18n.hasLocale(raw) ? raw : null;
}
function localeFromRequest(i18n, request, options = {}) {
    const cookie = options.cookie ?? routing_js_1.LOCALE_COOKIE;
    return (0, routing_js_1.negotiateLocale)(i18n, request.headers.get('accept-language'), {
        preference: (0, routing_js_1.readLocaleCookie)(request.headers.get('cookie'), cookie),
    });
}
async function localeMetadata(i18n, params, options) {
    const raw = await (0, params_js_1.resolveLocaleParam)(params, options.param ?? 'locale');
    if (options.strict === true && !i18n.hasLocale(raw))
        return {};
    const locale = i18n.resolveLocale(raw);
    const dictionary = i18n.getMessages(locale);
    const strings = options.build?.({
        locale,
        t: i18n.createTranslator(locale),
        dictionary,
    });
    return (0, seo_js_1.buildPageMetadata)(i18n, {
        locale,
        path: options.path,
        baseUrl: options.baseUrl,
        siteName: options.siteName,
        image: options.image,
        ogLocaleMap: options.ogLocaleMap,
        hreflangMap: options.hreflangMap,
        trailingSlash: options.trailingSlash,
        domains: options.domains,
        protocol: options.protocol,
        strategy: options.strategy,
        basePath: options.basePath,
        title: strings?.title,
        description: strings?.description,
    });
}
const DEFAULT_IGNORE = /^\/(?:_next|api)(?=[/._]|$)|\.[^/]+$/;
function createLocaleMiddleware(i18n, options = {}) {
    const cookie = options.cookie ?? routing_js_1.LOCALE_COOKIE;
    const ignore = options.ignore ?? DEFAULT_IGNORE;
    const status = options.status ?? 307;
    return function localeMiddleware(request) {
        const url = new URL(request.url);
        const inner = (0, routing_js_1.stripBasePath)(url.pathname, options.basePath);
        if (inner === null)
            return;
        if (ignore.test(inner))
            return;
        const acceptLanguage = request.headers.get('accept-language');
        const preference = (0, routing_js_1.readLocaleCookie)(request.headers.get('cookie'), cookie);
        if (options.domains !== undefined) {
            const crossHost = (0, routing_js_1.planDomainRedirect)(i18n, url.hostname, url.pathname, acceptLanguage, {
                preference,
                domains: options.domains,
                protocol: options.protocol,
            });
            if (crossHost !== null)
                return redirect(`${crossHost}${url.search}`, status);
        }
        const target = (0, routing_js_1.planLocaleRedirect)(i18n, url.pathname, acceptLanguage, {
            preference,
            basePath: options.basePath,
            landingPath: options.landingPath,
            trailingSlash: options.trailingSlash,
            strategy: options.strategy,
        });
        if (target === null)
            return;
        const location = new URL(`${target}${url.search}`, url).toString();
        const negotiated = (0, routing_js_1.stripLocale)(i18n, url.pathname, options) === null &&
            (0, routing_js_1.normalizeLocalePath)(i18n, url.pathname, options) === null;
        return redirect(location, status, options.setCookie !== false && negotiated
            ? (0, routing_js_1.serializeLocaleCookie)((0, routing_js_1.stripLocale)(i18n, target, options)?.locale ?? i18n.defaultLocale, {
                name: cookie,
                secure: options.secure ?? url.protocol === 'https:',
            })
            : undefined);
    };
}
function redirect(location, status, setCookie) {
    return new Response(null, {
        status,
        headers: {
            location,
            vary: 'Accept-Language, Cookie',
            'cache-control': 'no-store',
            ...(setCookie === undefined ? {} : { 'set-cookie': setCookie }),
        },
    });
}
