"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.localeHead = localeHead;
const core_js_1 = require("./core.js");
const seo_js_1 = require("./seo.js");
function localeHead(i18n, input) {
    const page = (0, seo_js_1.buildPageMetadata)(i18n, {
        locale: input.locale,
        path: input.path,
        baseUrl: input.baseUrl,
        siteName: input.siteName,
        title: input.title,
        description: input.description,
        image: input.image,
        type: input.type,
        ogLocaleMap: input.ogLocaleMap,
        hreflangMap: input.hreflangMap,
        trailingSlash: input.trailingSlash,
        domains: input.domains,
        protocol: input.protocol,
        strategy: input.strategy,
    });
    const og = page.openGraph;
    const images = og.images ?? [];
    const locale = i18n.resolveLocale(input.locale);
    const meta = [
        ...(input.description === undefined
            ? []
            : [{ name: 'description', content: input.description }]),
        ...(input.noIndex ? [{ name: 'robots', content: 'noindex, nofollow' }] : []),
        ...(input.title === undefined ? [] : [{ property: 'og:title', content: input.title }]),
        ...(input.description === undefined
            ? []
            : [{ property: 'og:description', content: input.description }]),
        { property: 'og:url', content: og.url },
        { property: 'og:type', content: og.type },
        ...(og.siteName === undefined ? [] : [{ property: 'og:site_name', content: og.siteName }]),
        { property: 'og:locale', content: og.locale },
        ...og.alternateLocale.map((value) => ({
            property: 'og:locale:alternate',
            content: value,
        })),
        ...images.flatMap((image) => [
            { property: 'og:image', content: image.url },
            ...(image.width === undefined
                ? []
                : [{ property: 'og:image:width', content: String(image.width) }]),
            ...(image.height === undefined
                ? []
                : [{ property: 'og:image:height', content: String(image.height) }]),
            ...(image.alt === undefined ? [] : [{ property: 'og:image:alt', content: image.alt }]),
        ]),
        {
            name: 'twitter:card',
            content: images.length > 0 ? 'summary_large_image' : 'summary',
        },
        ...(input.title === undefined ? [] : [{ name: 'twitter:title', content: input.title }]),
        ...(input.description === undefined
            ? []
            : [{ name: 'twitter:description', content: input.description }]),
        ...images.map((image) => ({ name: 'twitter:image', content: image.url })),
    ];
    const script = [];
    if (input.website !== undefined && input.siteName !== undefined) {
        script.push({
            type: 'application/ld+json',
            innerHTML: (0, seo_js_1.serializeJsonLd)((0, seo_js_1.generateWebsiteJsonLd)(i18n, {
                name: input.siteName ?? '',
                baseUrl: input.baseUrl,
                alternateName: input.website.alternateName,
            })),
        });
    }
    for (const data of input.jsonLd ?? []) {
        script.push({ type: 'application/ld+json', innerHTML: (0, seo_js_1.serializeJsonLd)(data) });
    }
    return {
        htmlAttrs: { lang: locale, dir: (0, core_js_1.getLocaleDirection)(locale) },
        ...(page.title === undefined ? {} : { title: page.title }),
        meta,
        link: [
            { rel: 'canonical', href: page.alternates.canonical },
            ...Object.entries(page.alternates.languages).map(([hreflang, href]) => ({
                rel: 'alternate',
                hreflang,
                href,
            })),
        ],
        script,
    };
}
