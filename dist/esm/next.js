import { resolveLocaleParam } from './internal/params.js';
import { localeParams } from './render.js';
import { LOCALE_COOKIE, normalizeLocalePath, planDomainRedirect, planLocaleRedirect, readLocaleCookie, serializeLocaleCookie, stripLocale, } from './routing.js';
import { buildPageMetadata, } from './seo.js';
export function i18nStaticParams(i18n, options = {}) {
    return () => localeParams(i18n, options);
}
export async function getI18n(params, i18n, options = {}) {
    const raw = await resolveLocaleParam(params, options.param ?? 'locale');
    const locale = i18n.resolveLocale(raw);
    const dictionary = i18n.getMessages(locale);
    return {
        locale,
        t: i18n.createTranslator(locale),
        dictionary,
    };
}
export async function getI18nLocale(params, i18n, options = {}) {
    return i18n.resolveLocale(await resolveLocaleParam(params, options.param ?? 'locale'));
}
export async function getI18nLocaleOrNull(params, i18n, options = {}) {
    const raw = await resolveLocaleParam(params, options.param ?? 'locale');
    return i18n.hasLocale(raw) ? raw : null;
}
export async function localeMetadata(i18n, params, options) {
    const raw = await resolveLocaleParam(params, options.param ?? 'locale');
    if (options.strict === true && !i18n.hasLocale(raw))
        return {};
    const locale = i18n.resolveLocale(raw);
    const dictionary = i18n.getMessages(locale);
    const strings = options.build?.({
        locale,
        t: i18n.createTranslator(locale),
        dictionary,
    });
    return buildPageMetadata(i18n, {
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
        title: strings?.title,
        description: strings?.description,
    });
}
const DEFAULT_IGNORE = /^\/(?:_next|api)(?=[/._]|$)|\.[^/]+$/;
export function createLocaleMiddleware(i18n, options = {}) {
    const cookie = options.cookie ?? LOCALE_COOKIE;
    const ignore = options.ignore ?? DEFAULT_IGNORE;
    const status = options.status ?? 307;
    return function localeMiddleware(request) {
        const url = new URL(request.url);
        if (ignore.test(url.pathname))
            return;
        const acceptLanguage = request.headers.get('accept-language');
        const preference = readLocaleCookie(request.headers.get('cookie'), cookie);
        if (options.domains !== undefined) {
            const crossHost = planDomainRedirect(i18n, url.hostname, url.pathname, acceptLanguage, {
                preference,
                domains: options.domains,
                protocol: options.protocol,
            });
            if (crossHost !== null)
                return redirect(`${crossHost}${url.search}`, status);
        }
        const target = planLocaleRedirect(i18n, url.pathname, acceptLanguage, {
            preference,
            landingPath: options.landingPath,
            trailingSlash: options.trailingSlash,
            strategy: options.strategy,
        });
        if (target === null)
            return;
        const location = new URL(`${target}${url.search}`, url).toString();
        const negotiated = stripLocale(i18n, url.pathname) === null &&
            normalizeLocalePath(i18n, url.pathname) === null;
        return redirect(location, status, options.setCookie !== false && negotiated
            ? serializeLocaleCookie(stripLocale(i18n, target)?.locale ?? i18n.defaultLocale, {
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
