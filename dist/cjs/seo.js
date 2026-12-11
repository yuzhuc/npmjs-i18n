"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getBaseUrl = getBaseUrl;
exports.normalizePath = normalizePath;
exports.generateAlternates = generateAlternates;
exports.generateSitemap = generateSitemap;
exports.splitSitemapRoutes = splitSitemapRoutes;
exports.serializeSitemap = serializeSitemap;
exports.serializeSitemapIndex = serializeSitemapIndex;
exports.generateBreadcrumbJsonLd = generateBreadcrumbJsonLd;
exports.getOgLocale = getOgLocale;
exports.getOgLocaleAlternates = getOgLocaleAlternates;
exports.generateRobots = generateRobots;
exports.serializeRobots = serializeRobots;
exports.buildPageMetadata = buildPageMetadata;
exports.createSeo = createSeo;
exports.getMetadataBase = getMetadataBase;
exports.generateWebsiteJsonLd = generateWebsiteJsonLd;
exports.serializeJsonLd = serializeJsonLd;
const routing_js_1 = require("./routing.js");
function getBaseUrl(domain) {
    const value = domain ??
        (typeof process === 'undefined' ? undefined : process.env.NEXT_PUBLIC_SITE_DOMAIN);
    return value ? `https://${value.replace(/^https?:\/\//, '')}` : '';
}
function normalizePath(path, trailingSlash = 'never') {
    const withSlash = path.startsWith('/') ? path : `/${path}`;
    if (withSlash === '/')
        return withSlash;
    if (trailingSlash === 'always')
        return withSlash.endsWith('/') ? withSlash : `${withSlash}/`;
    return withSlash.replace(/\/+$/, '') || '/';
}
function resolveUrl(origin, url) {
    if (/^(https?:)?\/\//.test(url) || url.startsWith('data:'))
        return url;
    return `${origin}/${url.replace(/^\/+/, '')}`;
}
function localeUrl(origin, locale, path, trailingSlash) {
    const tail = normalizePath(path, trailingSlash);
    if (tail === '/') {
        return trailingSlash === 'always' ? `${origin}/${locale}/` : `${origin}/${locale}`;
    }
    return `${origin}/${locale}${tail}`;
}
function localePageUrl(origin, locale, path, options) {
    const base = (0, routing_js_1.normalizeBasePath)(options.basePath);
    const root = `${origin}${base}`;
    const host = options.domains === undefined ? null : (0, routing_js_1.hostForLocale)(locale, options.domains);
    if (host !== null) {
        return `${(0, routing_js_1.schemeOf)(options.protocol)}://${host}${base}${normalizePath(path, options.trailingSlash)}`;
    }
    if (options.strategy === 'as-needed' && locale === options.defaultLocale) {
        return `${root}${normalizePath(path, options.trailingSlash)}`;
    }
    return localeUrl(root, locale, path, options.trailingSlash);
}
function generateAlternates(i18n, path, options = {}) {
    const origin = (options.baseUrl ?? '').replace(/\/$/, '');
    const page = (locale) => localePageUrl(origin, locale, path, {
        trailingSlash: options.trailingSlash,
        domains: options.domains,
        protocol: options.protocol,
        strategy: options.strategy,
        basePath: options.basePath,
        defaultLocale: i18n.defaultLocale,
    });
    const languages = {};
    for (const locale of i18n.locales) {
        languages[options.hreflangMap?.[locale] ?? locale] = page(locale);
    }
    const current = options.locale === undefined ? i18n.defaultLocale : i18n.resolveLocale(options.locale);
    const canonical = page(current);
    const defaultUrl = page(i18n.defaultLocale);
    return { canonical, languages: { ...languages, 'x-default': defaultUrl } };
}
function generateSitemap(i18n, routes, options = {}) {
    const origin = (options.baseUrl ?? '').replace(/\/$/, '');
    const root = `${origin}${(0, routing_js_1.normalizeBasePath)(options.basePath)}`;
    const entries = [];
    const tag = (locale) => options.hreflangMap?.[locale] ?? locale;
    const defaultIndex = i18n.locales.indexOf(i18n.defaultLocale);
    for (const route of routes) {
        const urls = i18n.locales.map((locale) => localePageUrl(origin, locale, route.path, {
            trailingSlash: options.trailingSlash,
            domains: options.domains,
            protocol: options.protocol,
            strategy: options.strategy,
            basePath: options.basePath,
            defaultLocale: i18n.defaultLocale,
        }));
        const languages = Object.fromEntries(i18n.locales.map((locale, index) => [tag(locale), urls[index]]));
        i18n.locales.forEach((locale, index) => {
            entries.push({
                url: urls[index],
                ...(route.lastModified === undefined ? {} : { lastModified: route.lastModified }),
                ...(route.changeFrequency === undefined ? {} : { changeFrequency: route.changeFrequency }),
                ...(route.priority === undefined ? {} : { priority: route.priority }),
                ...(route.images === undefined
                    ? {}
                    : { images: route.images.map((image) => resolveUrl(root, image)) }),
                alternates: { languages: { ...languages, 'x-default': urls[defaultIndex] } },
            });
        });
    }
    return entries;
}
function splitSitemapRoutes(i18n, routes, maxUrls = 45000) {
    const perRoute = Math.max(i18n.locales.length, 1);
    const perChunk = Math.max(Math.floor(maxUrls / perRoute), 1);
    const chunks = [];
    for (let start = 0; start < routes.length; start += perChunk) {
        chunks.push(routes.slice(start, start + perChunk));
    }
    return chunks;
}
function escapeXml(value) {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}
function toLastmod(value) {
    return value instanceof Date ? value.toISOString() : value;
}
function serializeSitemap(entries) {
    const withImages = entries.some((entry) => entry.images !== undefined && entry.images.length > 0);
    const urls = entries.map((entry) => {
        const links = Object.entries(entry.alternates?.languages ?? {})
            .map(([hreflang, href]) => `<xhtml:link rel="alternate" hreflang="${escapeXml(hreflang)}" href="${escapeXml(href)}"/>`)
            .join('');
        const images = (entry.images ?? [])
            .map((image) => `<image:image><image:loc>${escapeXml(image)}</image:loc></image:image>`)
            .join('');
        return (`<url><loc>${escapeXml(entry.url)}</loc>` +
            (entry.lastModified === undefined
                ? ''
                : `<lastmod>${escapeXml(toLastmod(entry.lastModified))}</lastmod>`) +
            (entry.changeFrequency === undefined ? '' : `<changefreq>${entry.changeFrequency}</changefreq>`) +
            (entry.priority === undefined ? '' : `<priority>${entry.priority}</priority>`) +
            `${links}${images}</url>`);
    });
    const imageNs = withImages ? ' xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"' : '';
    return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml"${imageNs}>${urls.join('')}</urlset>`;
}
function serializeSitemapIndex(sitemaps) {
    const items = sitemaps.map((sitemap) => `<sitemap><loc>${escapeXml(sitemap.url)}</loc>` +
        (sitemap.lastModified === undefined
            ? ''
            : `<lastmod>${escapeXml(toLastmod(sitemap.lastModified))}</lastmod>`) +
        `</sitemap>`);
    return `<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${items.join('')}</sitemapindex>`;
}
function generateBreadcrumbJsonLd(items, options = {}) {
    const origin = (options.baseUrl ?? '').replace(/\/$/, '');
    return {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: items.map((entry, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            name: entry.name,
            ...(entry.item === undefined ? {} : { item: resolveUrl(origin, entry.item) }),
        })),
    };
}
const toOgTag = (tag) => {
    const parts = tag.split('-');
    const region = parts.length > 1 ? parts[parts.length - 1] : '';
    return region ? `${parts[0]}_${region.toUpperCase()}` : parts[0];
};
function getOgLocale(i18n, locale, map) {
    const resolved = i18n.resolveLocale(locale);
    return map?.[resolved] ?? toOgTag(resolved);
}
function getOgLocaleAlternates(i18n, locale, map) {
    return i18n.locales
        .filter((candidate) => candidate !== i18n.resolveLocale(locale))
        .map((candidate) => getOgLocale(i18n, candidate, map));
}
function ruleList(value) {
    return value === undefined ? [] : Array.isArray(value) ? value : [value];
}
function generateRobots(options = {}) {
    const baseUrl = (options.baseUrl ?? '').replace(/\/$/, '');
    const root = `${baseUrl}${(0, routing_js_1.normalizeBasePath)(options.basePath)}`;
    return {
        rules: options.rules ?? { userAgent: '*', allow: '/' },
        ...(baseUrl ? { sitemap: `${root}/sitemap.xml` } : {}),
        ...(options.host === undefined ? {} : { host: options.host }),
    };
}
function serializeRobots(robots) {
    const groups = Array.isArray(robots.rules) ? robots.rules : [robots.rules];
    const lines = [];
    for (const group of groups) {
        if (lines.length > 0)
            lines.push('');
        lines.push(`User-agent: ${group.userAgent}`);
        for (const allow of ruleList(group.allow))
            lines.push(`Allow: ${allow}`);
        for (const disallow of ruleList(group.disallow))
            lines.push(`Disallow: ${disallow}`);
        if (group.crawlDelay !== undefined)
            lines.push(`Crawl-delay: ${group.crawlDelay}`);
    }
    if (robots.sitemap !== undefined)
        lines.push(`Sitemap: ${robots.sitemap}`);
    if (robots.host !== undefined)
        lines.push(`Host: ${robots.host}`);
    return lines.join('\n') + '\n';
}
function buildPageMetadata(i18n, input) {
    const origin = (input.baseUrl ?? '').replace(/\/$/, '');
    const root = `${origin}${(0, routing_js_1.normalizeBasePath)(input.basePath)}`;
    const resolved = i18n.resolveLocale(input.locale);
    const alternates = generateAlternates(i18n, input.path, {
        baseUrl: input.baseUrl,
        locale: resolved,
        trailingSlash: input.trailingSlash,
        hreflangMap: input.hreflangMap,
        domains: input.domains,
        protocol: input.protocol,
        strategy: input.strategy,
        basePath: input.basePath,
    });
    const url = alternates.canonical;
    const imageUrl = input.image === undefined ? undefined : resolveUrl(root, input.image.url);
    const shared = {
        ...(input.title === undefined ? {} : { title: input.title }),
        ...(input.description === undefined ? {} : { description: input.description }),
    };
    return {
        ...shared,
        alternates,
        openGraph: {
            ...shared,
            url,
            type: input.type ?? 'website',
            ...(input.siteName === undefined ? {} : { siteName: input.siteName }),
            locale: getOgLocale(i18n, resolved, input.ogLocaleMap),
            alternateLocale: getOgLocaleAlternates(i18n, resolved, input.ogLocaleMap),
            ...(imageUrl === undefined
                ? {}
                : { images: [{ ...input.image, url: imageUrl }] }),
        },
        twitter: {
            card: imageUrl === undefined ? 'summary' : 'summary_large_image',
            ...shared,
            ...(imageUrl === undefined ? {} : { images: [imageUrl] }),
        },
    };
}
function createSeo(i18n) {
    return {
        generateAlternates: (path, baseUrl, options = {}) => generateAlternates(i18n, path, { ...options, baseUrl }),
        generateSitemap: (routes, baseUrl, trailingSlash, hreflangMap, domains, protocol, strategy, basePath) => generateSitemap(i18n, routes, {
            baseUrl,
            trailingSlash,
            hreflangMap,
            domains,
            protocol,
            strategy,
            basePath,
        }),
        splitSitemapRoutes: (routes, maxUrls) => splitSitemapRoutes(i18n, routes, maxUrls),
        getOgLocale: (locale, map) => getOgLocale(i18n, locale, map),
        getOgLocaleAlternates: (locale, map) => getOgLocaleAlternates(i18n, locale, map),
        buildPageMetadata: (input) => buildPageMetadata(i18n, input),
    };
}
function getMetadataBase(baseUrl) {
    const value = (baseUrl ?? '').trim();
    if (!value)
        return undefined;
    const absolute = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`;
    try {
        return new URL(absolute);
    }
    catch {
        return undefined;
    }
}
function generateWebsiteJsonLd(i18n, options) {
    const origin = (options.baseUrl ?? '').replace(/\/$/, '');
    return {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: options.name,
        ...(origin ? { url: `${origin}/` } : {}),
        inLanguage: [...i18n.locales],
        ...(options.alternateName === undefined ? {} : { alternateName: options.alternateName }),
    };
}
function serializeJsonLd(data) {
    return JSON.stringify(data)
        .replace(/</g, '\\u003c')
        .replace(/>/g, '\\u003e')
        .replace(/&/g, '\\u0026');
}
