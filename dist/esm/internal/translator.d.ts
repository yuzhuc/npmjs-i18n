import type { MessageTree, MissingKeyInfo, TFunction } from './types.js';
export declare function buildTranslator(messages: MessageTree, namespace?: string, fallback?: MessageTree, locale?: string, onMissing?: (info: MissingKeyInfo) => void): TFunction;
