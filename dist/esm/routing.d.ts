import type { I18n, MessagesByLocale } from './core.js';
type Preference = {
    tag: string;
    quality: number;
};
export declare function parseAcceptLanguage(header: string | null | undefined): Preference[];
export type LocaleMatcher = (requested: readonly string[], available: readonly string[], defaultLocale: string) => string;
export type NegotiateOptions = {
    preference?: string | null;
    match?: LocaleMatcher;
};
export declare function negotiateLocale<L extends string, M extends MessagesByLocale<L>, D extends L = L>(i18n: I18n<L, M, D>, header: string | null | undefined, options?: NegotiateOptions): L;
export type TrailingSlash = 'never' | 'always';
export type BasePathOptions = {
    basePath?: string;
};
export declare function normalizeBasePath(basePath: string | null | undefined): string;
export declare function stripBasePath(pathname: string, basePath: string | null | undefined): string | null;
export declare function withBasePath(pathname: string, basePath: string | null | undefined): string;
export type RedirectOptions = NegotiateOptions & BasePathOptions & {
    strategy?: 'always' | 'as-needed';
    trailingSlash?: TrailingSlash;
    landingPath?: string;
};
export declare function withTrailingSlash(path: string, trailingSlash?: TrailingSlash): string;
export declare function normalizeLocalePath<L extends string, M extends MessagesByLocale<L>, D extends L = L>(i18n: I18n<L, M, D>, pathname: string, options?: BasePathOptions): string | null;
export declare function planLocaleRedirect<L extends string, M extends MessagesByLocale<L>, D extends L = L>(i18n: I18n<L, M, D>, pathname: string, acceptLanguage: string | null | undefined, options?: RedirectOptions): string | null;
export declare function normalizeLanding(path: string): string;
export declare function stripLocale<L extends string, M extends MessagesByLocale<L>, D extends L = L>(i18n: I18n<L, M, D>, pathname: string, options?: BasePathOptions): {
    locale: L;
    path: string;
} | null;
export declare function resolveClientLocale<L extends string, M extends MessagesByLocale<L>, D extends L = L>(i18n: I18n<L, M, D>, pathname: string, languages?: readonly string[] | string | null, options?: NegotiateOptions & BasePathOptions): L;
export type SwitchLocaleOptions = BasePathOptions & {
    trailingSlash?: TrailingSlash;
    landingPath?: string;
    strategy?: 'always' | 'as-needed';
};
export declare function switchLocalePath<L extends string, M extends MessagesByLocale<L>, D extends L = L>(i18n: I18n<L, M, D>, pathname: string, locale: L, options?: SwitchLocaleOptions): string;
export type LocaleDomain<L extends string> = {
    domain: string;
    defaultLocale: L;
    locales?: readonly L[];
};
export type DomainOptions<L extends string> = {
    domains: readonly LocaleDomain<L>[];
    protocol?: string;
};
export declare function normalizeHost(host: string): string;
export declare function schemeOf(protocol?: string): string;
export declare function localeFromHost<L extends string>(host: string | null | undefined, domains: readonly LocaleDomain<L>[]): L | null;
export declare function hostForLocale<L extends string>(locale: L, domains: readonly LocaleDomain<L>[]): string | null;
export declare function planDomainRedirect<L extends string, M extends MessagesByLocale<L>, D extends L = L>(i18n: I18n<L, M, D>, host: string | null | undefined, pathname: string, acceptLanguage: string | null | undefined, options: NegotiateOptions & DomainOptions<L>): string | null;
export declare function switchDomainUrl<L extends string, M extends MessagesByLocale<L>, D extends L = L>(i18n: I18n<L, M, D>, host: string | null | undefined, pathname: string, locale: L, options: SwitchLocaleOptions & DomainOptions<L>): string;
export declare const LOCALE_COOKIE = "NEXT_LOCALE";
export declare function readLocaleCookie(cookieHeader: string | null | undefined, name?: string): string | null;
export type LocaleCookieOptions = {
    name?: string;
    maxAge?: number;
    path?: string;
    secure?: boolean;
    domain?: string;
};
export declare function serializeLocaleCookie(locale: string, options?: LocaleCookieOptions): string;
export declare function writeLocaleCookie(locale: string, options?: LocaleCookieOptions): void;
export {};
