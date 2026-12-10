import { resolveMessage, resolveNode } from './dictionary.js';
import { renderMessage } from './message.js';
export function buildTranslator(messages, namespace, fallback, locale, onMissing) {
    const root = namespace === undefined ? messages : resolveNode(messages, namespace);
    if (namespace !== undefined && (root === undefined || typeof root === 'string')) {
        throw new Error(`[i18n] namespace "${namespace}" is not an object in this dictionary.`);
    }
    const fallbackRoot = namespace === undefined ? fallback : fallback && resolveNode(fallback, namespace);
    const language = locale ?? 'en';
    const usableFallback = fallback === messages || fallbackRoot === undefined || typeof fallbackRoot === 'string'
        ? undefined
        : fallbackRoot;
    const TEMPLATE_CACHE_LIMIT = 2000;
    const templates = new Map();
    return (key, values, options) => {
        let template = templates.get(key);
        if (template === undefined) {
            template =
                (root === undefined ? undefined : resolveMessage(root, key)) ??
                    (usableFallback === undefined ? undefined : resolveMessage(usableFallback, key)) ??
                    null;
            if (templates.size >= TEMPLATE_CACHE_LIMIT)
                templates.clear();
            templates.set(key, template);
            if (template === null) {
                onMissing?.({ locale: language, key: namespace === undefined ? key : `${namespace}.${key}` });
            }
        }
        if (template === null) {
            if (options?.defaultValue === undefined)
                return key;
            return renderMessage(options.defaultValue, values, options, language);
        }
        return renderMessage(template, values, options, language);
    };
}
