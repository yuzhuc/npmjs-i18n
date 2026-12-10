import type { DictionaryParity, LazyI18n, LocaleLabel, MessageTree, MissingKeyInfo } from './types.js';
export declare function defineLazyI18n<const L extends string, const M extends {
    readonly [K in string]: MessageTree;
}, const D extends Extract<keyof M, string> & L>(config: {
    locales: readonly L[];
    defaultLocale: D;
    messages: M;
    displayNames?: Partial<Record<L, LocaleLabel>>;
    onMissing?: (info: MissingKeyInfo) => void;
} & DictionaryParity<M, D>): LazyI18n<L, M, D>;
export declare function createLocaleLoader<L extends string>(i18n: {
    isLoaded(locale: string): boolean;
    registerMessages(locale: L, messages: MessageTree): void;
}, importer: (locale: L) => Promise<MessageTree | {
    default: MessageTree;
}>): (locale: L) => Promise<L>;
export type LocaleSwitchState<L extends string> = {
    locale: L;
    isLoading: boolean;
};
export type LocaleSwitch<L extends string> = {
    getState(): LocaleSwitchState<L>;
    subscribe(listener: () => void): () => void;
    switchLocale(locale: L): Promise<boolean>;
};
export declare function createLocaleSwitch<L extends string>(options: {
    initialLocale: L;
    loadLocale: (locale: L) => Promise<L>;
}): LocaleSwitch<L>;
