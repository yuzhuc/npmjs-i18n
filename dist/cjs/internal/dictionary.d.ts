import type { MessageReport, MessageTree, PlaceholderMismatch, Values } from './types.js';
export declare const hasOwn: (target: object, key: string) => boolean;
export type KeyPath = string | readonly string[];
export declare function resolveNode(messages: MessageTree, key: KeyPath): string | MessageTree | undefined;
export declare function resolveMessage(messages: MessageTree, key: KeyPath): string | undefined;
export declare function formatMessage(template: string, values?: Values): string;
export declare function missingKeysIn(reference: MessageTree, target: MessageTree): string[];
export declare function flattenKeys(messages: MessageTree, prefix?: string): string[];
export declare function placeholdersIn(message: string): string[];
export declare function placeholderMismatches(reference: MessageTree, target: MessageTree): Array<{
    key: string;
    missing: string[];
    surplus: string[];
}>;
export declare function isMessageTree(value: unknown): value is MessageTree;
export declare function checkDictionaries(locales: readonly string[], defaultLocale: string, messageReport: (locale: string) => MessageReport, placeholderReport: (locale: string) => PlaceholderMismatch[], isLoaded?: (locale: string) => boolean): void;
