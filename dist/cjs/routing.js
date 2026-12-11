"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LOCALE_COOKIE = void 0;
exports.parseAcceptLanguage = parseAcceptLanguage;
exports.negotiateLocale = negotiateLocale;
exports.normalizeBasePath = normalizeBasePath;
exports.stripBasePath = stripBasePath;
exports.withBasePath = withBasePath;
exports.withTrailingSlash = withTrailingSlash;
exports.normalizeLocalePath = normalizeLocalePath;
exports.planLocaleRedirect = planLocaleRedirect;
exports.normalizeLanding = normalizeLanding;
exports.stripLocale = stripLocale;
exports.resolveClientLocale = resolveClientLocale;
exports.switchLocalePath = switchLocalePath;
exports.normalizeHost = normalizeHost;
exports.schemeOf = schemeOf;
exports.localeFromHost = localeFromHost;
exports.hostForLocale = hostForLocale;
exports.planDomainRedirect = planDomainRedirect;
exports.switchDomainUrl = switchDomainUrl;
exports.readLocaleCookie = readLocaleCookie;
exports.serializeLocaleCookie = serializeLocaleCookie;
exports.writeLocaleCookie = writeLocaleCookie;
const core_js_1 = require("./core.js");
function parseAcceptLanguage(header) {
    if (!header)
        return [];
    const preferences = [];
    for (const entry of header.split(',', 64)) {
        const [rawTag, ...params] = entry.split(';');
        const tag = (0, core_js_1.normalizeLocaleTag)(rawTag);
        if (tag.length === 0)
            continue;
        let quality = 1;
        for (const param of params) {
            const [name, value] = param.split('=');
            if (name.trim().toLowerCase() === 'q') {
                const parsed = Number.parseFloat(value);
                if (Number.isFinite(parsed))
                    quality = parsed;
            }
        }
        if (quality > 0)
            preferences.push({ tag, quality });
    }
    return preferences.sort((a, b) => b.quality - a.quality);
}
function lookupTag(tag, locales) {
    let candidate = tag;
    for (;;) {
        const match = locales.find((locale) => (0, core_js_1.normalizeLocaleTag)(locale) === candidate);
        if (match !== undefined)
            return match;
        const cut = candidate.lastIndexOf('-');
        if (cut === -1)
            return undefined;
        candidate = candidate.slice(0, cut);
    }
}
function prefixTag(tag, locales) {
    return locales.find((locale) => {
        const normalized = (0, core_js_1.normalizeLocaleTag)(locale);
        return normalized.startsWith(`${tag}-`);
    });
}
function languageMatch(tag, locales) {
    const [language, ...subtags] = tag.split('-');
    const sameLanguage = locales.filter((locale) => (0, core_js_1.normalizeLocaleTag)(locale).split('-')[0] === language);
    if (sameLanguage.length === 0)
        return undefined;
    return (sameLanguage.find((locale) => (0, core_js_1.normalizeLocaleTag)(locale)
        .split('-')
        .slice(1)
        .some((subtag) => subtags.includes(subtag))) ?? sameLanguage[0]);
}
function bestMatch(tag, locales) {
    return lookupTag(tag, locales) ?? prefixTag(tag, locales) ?? languageMatch(tag, locales);
}
function negotiateLocale(i18n, header, options = {}) {
    const chosen = options.preference;
    if (chosen != null && chosen !== '') {
        const declared = bestMatch((0, core_js_1.normalizeLocaleTag)(chosen), i18n.locales);
        if (declared !== undefined)
            return declared;
    }
    const preferences = parseAcceptLanguage(header);
    const tags = preferences.map((preference) => preference.tag);
    if (options.match !== undefined) {
        if (tags.length === 0 || tags.includes('*'))
            return i18n.defaultLocale;
        try {
            return i18n.resolveLocale(options.match(tags, i18n.locales, i18n.defaultLocale));
        }
        catch {
            return i18n.defaultLocale;
        }
    }
    for (const tag of tags) {
        if (tag === '*')
            return i18n.defaultLocale;
        const match = bestMatch(tag, i18n.locales);
        if (match !== undefined)
            return match;
    }
    return i18n.defaultLocale;
}
function normalizeBasePath(basePath) {
    if (!basePath || basePath === '/')
        return '';
    const withSlash = basePath.startsWith('/') ? basePath : `/${basePath}`;
    return withSlash.replace(/\/+$/, '');
}
function stripBasePath(pathname, basePath) {
    const base = normalizeBasePath(basePath);
    if (base === '')
        return pathname;
    if (pathname === base)
        return '/';
    if (pathname.startsWith(`${base}/`))
        return pathname.slice(base.length);
    return null;
}
function withBasePath(pathname, basePath) {
    const base = normalizeBasePath(basePath);
    if (base === '')
        return pathname;
    return pathname === '/' ? base : `${base}${pathname}`;
}
function withTrailingSlash(path, trailingSlash = 'never') {
    if (trailingSlash !== 'always')
        return path;
    return path.endsWith('/') ? path : `${path}/`;
}
function normalizeLocalePath(i18n, pathname, options = {}) {
    const inner = stripBasePath(pathname, options.basePath);
    if (inner === null)
        return null;
    const segments = inner.split('/').filter((segment) => segment !== '');
    if (segments.length < 2)
        return null;
    const localeAt = (segment) => i18n.locales.find((locale) => (0, core_js_1.normalizeLocaleTag)(locale) === (0, core_js_1.normalizeLocaleTag)(segment));
    let count = 0;
    let last;
    while (count < segments.length) {
        const hit = localeAt(segments[count]);
        if (hit === undefined)
            break;
        last = hit;
        count++;
    }
    if (count < 2 || last === undefined)
        return null;
    return withBasePath(`/${[last, ...segments.slice(count)].join('/')}`, options.basePath);
}
function planLocaleRedirect(i18n, pathname, acceptLanguage, options = {}) {
    const trimmed = options.trailingSlash === 'always' ? pathname : pathname.replace(/[/]+$/, '') || '/';
    const inner = stripBasePath(trimmed, options.basePath);
    if (inner === null)
        return null;
    const target = decideRedirect(i18n, inner, acceptLanguage, options);
    if (target !== null)
        return withBasePath(target, options.basePath);
    return trimmed === pathname
        ? null
        : withBasePath(withTrailingSlash(inner, options.trailingSlash), options.basePath);
}
function decideRedirect(i18n, pathname, acceptLanguage, options) {
    const landing = options.landingPath === undefined ? '' : normalizeLanding(options.landingPath);
    const defaultRoot = landing === '' ? '/' : landing;
    const normalized = normalizeLocalePath(i18n, pathname);
    if (normalized !== null) {
        if (options.strategy === 'as-needed') {
            const stripped = stripLocale(i18n, normalized);
            if (stripped !== null && stripped.locale === i18n.defaultLocale) {
                const bare = stripped.path === '/' ? defaultRoot : stripped.path;
                return withTrailingSlash(bare, options.trailingSlash);
            }
        }
        return withTrailingSlash(withLanding(i18n, normalized, landing), options.trailingSlash);
    }
    const first = pathname.split('/')[1] ?? '';
    const declared = i18n.locales.find((locale) => (0, core_js_1.normalizeLocaleTag)(locale) === (0, core_js_1.normalizeLocaleTag)(first));
    if (declared !== undefined) {
        const rest = pathname.slice(first.length + 1);
        if (options.strategy === 'as-needed' && declared === i18n.defaultLocale) {
            return withTrailingSlash(rest === '' ? defaultRoot : rest, options.trailingSlash);
        }
        const canonical = `/${declared}${rest}`;
        if (rest === '' && landing !== '') {
            return withTrailingSlash(`${canonical}${landing}`, options.trailingSlash);
        }
        return canonical === pathname ? null : withTrailingSlash(canonical, options.trailingSlash);
    }
    const preferred = negotiateLocale(i18n, acceptLanguage, options);
    if (options.strategy === 'as-needed' && preferred === i18n.defaultLocale) {
        return null;
    }
    const target = pathname === '/' ? `/${preferred}${landing}` : `/${preferred}${pathname}`;
    return withTrailingSlash(target, options.trailingSlash);
}
function normalizeLanding(path) {
    const withSlash = path.startsWith('/') ? path : `/${path}`;
    return withSlash === '/' ? '' : withSlash.replace(/\/+$/, '');
}
function withLanding(i18n, pathname, landing) {
    if (landing === '')
        return pathname;
    return i18n.locales.some((locale) => pathname === `/${locale}`) ? `${pathname}${landing}` : pathname;
}
function stripLocale(i18n, pathname, options = {}) {
    const inner = stripBasePath(pathname, options.basePath);
    if (inner === null)
        return null;
    const first = inner.split('/')[1] ?? '';
    if (first === '')
        return null;
    const declared = i18n.locales.find((locale) => (0, core_js_1.normalizeLocaleTag)(locale) === (0, core_js_1.normalizeLocaleTag)(first));
    if (declared === undefined)
        return null;
    const rest = inner.slice(first.length + 1);
    return { locale: declared, path: rest === '' ? '/' : rest };
}
function resolveClientLocale(i18n, pathname, languages, options = {}) {
    const inner = stripBasePath(pathname, options.basePath) ?? pathname;
    const prefixed = stripLocale(i18n, inner);
    if (prefixed !== null)
        return prefixed.locale;
    if (languages === undefined) {
        languages =
            typeof window === 'undefined' || typeof navigator === 'undefined'
                ? null
                : navigator.languages.join(',');
    }
    const header = typeof languages === 'string' || languages === null ? languages : languages.join(',');
    return negotiateLocale(i18n, header, options);
}
function switchLocalePath(i18n, pathname, locale, options = {}) {
    const inner = stripBasePath(pathname, options.basePath);
    const root = inner ?? pathname;
    const normalized = normalizeLocalePath(i18n, root) ?? root;
    const stripped = stripLocale(i18n, normalized);
    const path = stripped === null ? normalized : stripped.path;
    const landing = options.landingPath === undefined ? '' : normalizeLanding(options.landingPath);
    const rest = path === '/' ? '' : path.replace(/\/+$/, '');
    const target = options.strategy === 'as-needed' && locale === i18n.defaultLocale
        ? withTrailingSlash(rest === '' ? (landing === '' ? '/' : landing) : rest, options.trailingSlash)
        : withTrailingSlash(`/${locale}${rest === '' ? landing : rest}`, options.trailingSlash);
    return inner === null ? target : withBasePath(target, options.basePath);
}
function normalizeHost(host) {
    const bare = host.trim().toLowerCase();
    if (bare.startsWith('[')) {
        const end = bare.indexOf(']');
        return end === -1 ? bare : bare.slice(0, end + 1);
    }
    const cut = bare.lastIndexOf(':');
    return cut === -1 ? bare : bare.slice(0, cut);
}
function schemeOf(protocol) {
    return (protocol ?? 'https://').replace(/:\/*$/, '');
}
function domainLocales(domain) {
    return domain.locales ?? [domain.defaultLocale];
}
function localeFromHost(host, domains) {
    if (!host)
        return null;
    const wanted = normalizeHost(host);
    return domains.find((domain) => normalizeHost(domain.domain) === wanted)?.defaultLocale ?? null;
}
function hostForLocale(locale, domains) {
    const found = domains.find((domain) => domainLocales(domain).includes(locale));
    return found === undefined ? null : normalizeHost(found.domain);
}
function planDomainRedirect(i18n, host, pathname, acceptLanguage, options) {
    if (!host)
        return null;
    const wanted = normalizeHost(host);
    const current = options.domains.find((domain) => normalizeHost(domain.domain) === wanted);
    if (current === undefined)
        return null;
    const preferred = negotiateLocale(i18n, acceptLanguage, options);
    if (domainLocales(current).includes(preferred))
        return null;
    const target = hostForLocale(preferred, options.domains);
    if (target === null || target === wanted)
        return null;
    return `${schemeOf(options.protocol)}://${target}${pathname}`;
}
function switchDomainUrl(i18n, host, pathname, locale, options) {
    const path = switchLocalePath(i18n, pathname, locale, options);
    const target = hostForLocale(locale, options.domains);
    if (target === null || (host !== null && host !== undefined && target === normalizeHost(host))) {
        return path;
    }
    return `${schemeOf(options.protocol)}://${target}${path}`;
}
exports.LOCALE_COOKIE = 'NEXT_LOCALE';
function readLocaleCookie(cookieHeader, name = exports.LOCALE_COOKIE) {
    if (!cookieHeader)
        return null;
    for (const part of cookieHeader.split(';')) {
        const equals = part.indexOf('=');
        if (equals === -1)
            continue;
        if (part.slice(0, equals).trim() !== name)
            continue;
        const value = part.slice(equals + 1).trim();
        try {
            return decodeURIComponent(value);
        }
        catch {
            return value;
        }
    }
    return null;
}
function serializeLocaleCookie(locale, options = {}) {
    const name = options.name ?? exports.LOCALE_COOKIE;
    const maxAge = options.maxAge ?? 60 * 60 * 24 * 365;
    const path = options.path ?? '/';
    const domain = options.domain === undefined ? '' : `; domain=${options.domain}`;
    return `${name}=${encodeURIComponent(locale)}; path=${path}; max-age=${maxAge}; samesite=lax${domain}${options.secure === true ? '; secure' : ''}`;
}
function writeLocaleCookie(locale, options = {}) {
    if (typeof document === 'undefined')
        return;
    const secure = options.secure ?? (typeof location !== 'undefined' && location.protocol === 'https:');
    document.cookie = serializeLocaleCookie(locale, { ...options, secure });
}
