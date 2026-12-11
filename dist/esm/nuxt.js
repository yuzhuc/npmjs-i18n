import { LOCALE_COOKIE, negotiateLocale, normalizeLocalePath, planDomainRedirect, planLocaleRedirect, readLocaleCookie, serializeLocaleCookie, stripBasePath, stripLocale, } from './routing.js';
import { createI18nPlugin } from './vue.js';
export function headerValue(headers, name) {
    if (typeof headers.get === 'function') {
        return headers.get(name);
    }
    const raw = headers[name.toLowerCase()];
    if (Array.isArray(raw))
        return raw[0] ?? null;
    return raw ?? null;
}
export function localeFromRequest(i18n, request, options = {}) {
    const cookie = options.cookie ?? LOCALE_COOKIE;
    return negotiateLocale(i18n, headerValue(request.headers, 'accept-language'), {
        preference: readLocaleCookie(headerValue(request.headers, 'cookie'), cookie),
    });
}
export function eventHeaders(event) {
    return event.headers ?? event.node?.req?.headers ?? event.web?.request?.headers ?? event.req?.headers;
}
function eventUrl(event) {
    const nodeUrl = event.node?.req?.url;
    if (typeof nodeUrl === 'string')
        return nodeUrl;
    const webUrl = event.web?.request?.url;
    if (typeof webUrl === 'string')
        return webUrl;
    const reqUrl = event.req?.url;
    return typeof reqUrl === 'string' ? reqUrl : undefined;
}
function clientPath() {
    return typeof location === 'undefined' ? undefined : location.pathname;
}
function browserLanguages() {
    if (typeof window === 'undefined' || typeof navigator === 'undefined')
        return null;
    return navigator.languages.length > 0 ? navigator.languages.join(',') : navigator.language;
}
function urlLocale(i18n, rawUrl) {
    if (rawUrl === undefined)
        return undefined;
    const url = rawUrl.startsWith('/') ? rawUrl : stripOrigin(rawUrl);
    const queryAt = url.indexOf('?');
    return stripLocale(i18n, queryAt === -1 ? url : url.slice(0, queryAt))?.locale;
}
export function createNuxtI18nPlugin(i18n, options = {}) {
    return (nuxtApp) => {
        const cookie = options.cookie ?? LOCALE_COOKIE;
        const event = nuxtApp.ssrContext?.event;
        let locale = options.locale;
        if (locale === undefined) {
            const raw = event === undefined ? clientPath() : (eventUrl(event) ?? clientPath());
            locale = urlLocale(i18n, raw);
        }
        const headers = event === undefined ? undefined : eventHeaders(event);
        if (locale === undefined && headers !== undefined) {
            locale = localeFromRequest(i18n, { headers }, { cookie });
        }
        else if (locale === undefined && typeof document !== 'undefined') {
            locale = negotiateLocale(i18n, browserLanguages(), {
                preference: readLocaleCookie(document.cookie, cookie),
            });
        }
        const router = options.router === false ? undefined : (options.router ?? nuxtApp.$router);
        nuxtApp.vueApp.use(createI18nPlugin(i18n, {
            locale,
            cookie,
            param: options.param,
            landingPath: options.landingPath,
            trailingSlash: options.trailingSlash,
            strategy: options.strategy,
            router,
        }));
    };
}
const DEFAULT_IGNORE = /^\/(?:_nuxt|__nuxt|api)(?=[/._]|$)|\.[^/]+$/;
export function createLocaleServerMiddleware(i18n, options = {}) {
    const cookie = options.cookie ?? LOCALE_COOKIE;
    const ignore = options.ignore ?? DEFAULT_IGNORE;
    const status = options.status ?? 307;
    return function localeMiddleware(event) {
        const raw = event.node?.req?.url ?? event.web?.request?.url ?? event.req?.url;
        if (raw === undefined)
            return;
        const url = raw.startsWith('/') ? raw : stripOrigin(raw);
        const response = event.node?.res;
        const queryAt = url.indexOf('?');
        const pathname = queryAt === -1 ? url : url.slice(0, queryAt);
        const inner = stripBasePath(pathname, options.basePath);
        if (inner === null)
            return;
        if (ignore.test(inner))
            return;
        const headers = eventHeaders(event) ?? {};
        const acceptLanguage = headerValue(headers, 'accept-language');
        const preference = readLocaleCookie(headerValue(headers, 'cookie'), cookie);
        const query = queryAt === -1 ? '' : url.slice(queryAt);
        if (options.domains !== undefined) {
            const crossHost = planDomainRedirect(i18n, eventHost(raw, headers), pathname, acceptLanguage, {
                preference,
                domains: options.domains,
                protocol: options.protocol,
            });
            if (crossHost !== null)
                return answer(event, response, `${crossHost}${query}`, status);
        }
        const target = planLocaleRedirect(i18n, pathname, acceptLanguage, {
            preference,
            basePath: options.basePath,
            landingPath: options.landingPath,
            trailingSlash: options.trailingSlash,
            strategy: options.strategy,
        });
        if (target === null)
            return;
        const negotiated = stripLocale(i18n, pathname, options) === null &&
            normalizeLocalePath(i18n, pathname, options) === null;
        const setCookie = options.setCookie !== false && negotiated
            ? serializeLocaleCookie(stripLocale(i18n, target, options)?.locale ?? i18n.defaultLocale, {
                name: cookie,
                secure: options.secure ??
                    (raw.startsWith('https://') ||
                        headerValue(headers, 'x-forwarded-proto') === 'https'),
            })
            : undefined;
        return answer(event, response, `${target}${query}`, status, setCookie);
    };
}
function answer(event, response, location, status, setCookie) {
    if (response === undefined) {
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
    response.statusCode = status;
    response.setHeader('location', location);
    response.setHeader('vary', 'Accept-Language, Cookie');
    response.setHeader('cache-control', 'no-store');
    if (setCookie !== undefined)
        response.setHeader('set-cookie', setCookie);
    response.end();
    markHandled(event);
}
function eventHost(raw, headers) {
    if (raw.startsWith('/'))
        return headerValue(headers, 'host');
    try {
        return new URL(raw).hostname;
    }
    catch {
        return headerValue(headers, 'host');
    }
}
function markHandled(event) {
    try {
        event.handled = true;
    }
    catch {
    }
}
function stripOrigin(absolute) {
    try {
        const parsed = new URL(absolute);
        return `${parsed.pathname}${parsed.search}`;
    }
    catch {
        return absolute;
    }
}
