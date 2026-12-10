"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.matchBrace = matchBrace;
exports.readBranches = readBranches;
exports.stripQuoted = stripQuoted;
exports.renderIcu = renderIcu;
exports.looksLikeIcu = looksLikeIcu;
exports.renderMessage = renderMessage;
const plural_js_1 = require("./plural.js");
const format_js_1 = require("../format.js");
const BRACE_OPEN = /\{\s*([A-Za-z0-9_.-]+)\s*(?:,\s*([A-Za-z]+)\s*)?(?:,\s*)?/;
const LITERAL = '\u0000';
function opensQuote(text, index) {
    const next = text[index + 1];
    return next === '{' || next === '}' || next === '#';
}
function protectQuotes(template) {
    const literals = [];
    let out = '';
    for (let i = 0; i < template.length; i++) {
        const char = template[i];
        if (char !== "'") {
            out += char;
            continue;
        }
        if (template[i + 1] === "'") {
            out += "'";
            i++;
            continue;
        }
        if (opensQuote(template, i)) {
            const close = template.indexOf("'", i + 1);
            if (close !== -1) {
                literals.push(template.slice(i + 1, close).replace(/''/g, "'"));
                out += `${LITERAL}${literals.length - 1}${LITERAL}`;
                i = close;
                continue;
            }
        }
        out += char;
    }
    return { text: out, literals };
}
const LITERAL_PATTERN = new RegExp(`${LITERAL}(\\d+)${LITERAL}`, 'g');
function restoreLiterals(text, literals) {
    if (literals.length === 0)
        return text;
    return text.replace(LITERAL_PATTERN, (_, index) => literals[Number(index)] ?? '');
}
function matchBrace(text, start) {
    let depth = 0;
    for (let i = start; i < text.length; i++) {
        const char = text[i];
        if (char === '{')
            depth++;
        else if (char === '}') {
            depth--;
            if (depth === 0)
                return i;
        }
    }
    return -1;
}
function readBranches(body) {
    const branches = [];
    let cursor = 0;
    while (cursor < body.length) {
        while (cursor < body.length && /\s/.test(body[cursor]))
            cursor++;
        if (cursor >= body.length)
            break;
        const nameMatch = /^([A-Za-z0-9_*=.-]+)\s*/.exec(body.slice(cursor));
        if (nameMatch === null)
            return null;
        cursor += nameMatch[0].length;
        if (body[cursor] !== '{')
            return null;
        const end = matchBrace(body, cursor);
        if (end === -1)
            return null;
        branches.push({ name: nameMatch[1], text: body.slice(cursor + 1, end) });
        cursor = end + 1;
    }
    return branches.length > 0 ? branches : null;
}
function renderText(text, pound) {
    if (pound === undefined)
        return text;
    const first = text.indexOf('#');
    if (first === -1)
        return text;
    const number = String(pound);
    let out = text.slice(0, first) + number;
    let cursor = first + 1;
    for (let next = text.indexOf('#', cursor); next !== -1; next = text.indexOf('#', cursor)) {
        out += text.slice(cursor, next) + number;
        cursor = next + 1;
    }
    return out + text.slice(cursor);
}
function numberOptions(style) {
    if (style === 'integer')
        return { maximumFractionDigits: 0 };
    if (style === 'percent')
        return { style: 'percent' };
    const currency = /(?:^|::)currency\/([A-Za-z]{3})\b/.exec(style)?.[1];
    if (style === 'currency' || currency !== undefined) {
        return { style: 'currency', currency: (currency ?? 'USD').toUpperCase() };
    }
    if (style.includes('compact')) {
        return { notation: 'compact', compactDisplay: style.includes('long') ? 'long' : 'short' };
    }
    return {};
}
const numberFormats = new Map();
const dateFormats = new Map();
const FORMAT_CACHE_LIMIT = 200;
function numberFormat(locale, style) {
    const key = `${locale}|${style}`;
    let format = numberFormats.get(key);
    if (format === undefined) {
        format = new Intl.NumberFormat(locale, numberOptions(style));
        if (numberFormats.size >= FORMAT_CACHE_LIMIT)
            numberFormats.clear();
        numberFormats.set(key, format);
    }
    return format;
}
function dateFormat(locale, kind, style, timeZone) {
    const key = `${locale}|${kind}|${style}|${timeZone ?? ''}`;
    let format = dateFormats.get(key);
    if (format === undefined) {
        format = new Intl.DateTimeFormat(locale, dateOptions(kind, style, timeZone));
        if (dateFormats.size >= FORMAT_CACHE_LIMIT)
            dateFormats.clear();
        dateFormats.set(key, format);
    }
    return format;
}
const DATE_STYLES = new Set(['short', 'medium', 'long', 'full']);
function dateOptions(kind, style, timeZone) {
    const resolved = (DATE_STYLES.has(style) ? style : 'medium');
    return kind === 'date'
        ? { dateStyle: resolved, ...(timeZone === undefined ? {} : { timeZone }) }
        : { timeStyle: resolved, ...(timeZone === undefined ? {} : { timeZone }) };
}
function parseNodes(source) {
    const nodes = [];
    let cursor = 0;
    while (cursor < source.length) {
        const open = source.indexOf('{', cursor);
        if (open === -1) {
            nodes.push({ kind: 'text', value: source.slice(cursor) });
            break;
        }
        if (open > cursor)
            nodes.push({ kind: 'text', value: source.slice(cursor, open) });
        const head = BRACE_OPEN.exec(source.slice(open));
        const end = matchBrace(source, open);
        if (head === null || end === -1) {
            nodes.push({ kind: 'raw', value: source.slice(open) });
            break;
        }
        const [, name, type] = head;
        const raw = source.slice(open, end + 1);
        const inner = source.slice(open + head[0].length, end);
        if (type === undefined) {
            nodes.push({ kind: 'arg', name, raw });
            cursor = end + 1;
            continue;
        }
        const kind = type.toLowerCase();
        if (kind === 'plural' || kind === 'selectordinal') {
            const parsed = parsePlural(inner);
            if (parsed === null) {
                nodes.push({ kind: 'raw', value: raw });
            }
            else {
                const byCategory = new Map();
                const exact = new Map();
                let other;
                for (const branch of parsed.branches) {
                    if (branch.name.startsWith('='))
                        exact.set(branch.name, branch);
                    else
                        byCategory.set(branch.name, branch);
                    if (branch.name === 'other')
                        other = branch;
                }
                nodes.push({
                    kind: 'plural',
                    name,
                    ordinal: kind === 'selectordinal',
                    offset: parsed.offset,
                    byCategory,
                    exact,
                    other,
                    hasExact: exact.size > 0,
                });
            }
            cursor = end + 1;
            continue;
        }
        if (kind === 'select') {
            const branches = readBranches(inner);
            nodes.push(branches === null
                ? { kind: 'raw', value: raw }
                : {
                    kind: 'select',
                    name,
                    raw,
                    branches: branches.map((b) => ({ name: b.name, nodes: parseNodes(b.text) })),
                });
            cursor = end + 1;
            continue;
        }
        if (kind === 'number' || kind === 'date' || kind === 'time') {
            nodes.push({ kind: 'format', name, type: kind, style: inner.trim(), raw });
            cursor = end + 1;
            continue;
        }
        nodes.push({ kind: 'raw', value: raw });
        cursor = end + 1;
    }
    return nodes;
}
function parsePlural(body) {
    const offsetMatch = /^\s*offset:\s*(\d+)\s*/.exec(body);
    const rest = offsetMatch === null ? body : body.slice(offsetMatch[0].length);
    const branches = readBranches(rest);
    if (branches === null)
        return null;
    return {
        offset: offsetMatch === null ? 0 : Number(offsetMatch[1]),
        branches: branches.map((b) => ({ name: b.name, nodes: parseNodes(b.text) })),
    };
}
function renderNodes(nodes, resolve, locale, pound, timeZone) {
    let out = '';
    for (const node of nodes) {
        switch (node.kind) {
            case 'text':
                out += renderText(node.value, pound);
                break;
            case 'raw':
                out += node.value;
                break;
            case 'arg': {
                const value = resolve(node.name);
                out += value === undefined ? node.raw : String(value);
                break;
            }
            case 'format': {
                const value = resolve(node.name);
                if (value === undefined) {
                    out += node.raw;
                }
                else if (node.type === 'number') {
                    out += numberFormat(locale, node.style).format(Number(value));
                }
                else {
                    const date = value instanceof Date ? value : new Date(value);
                    if (Number.isNaN(date.getTime())) {
                        out += node.raw;
                    }
                    else if (node.type === 'date' && node.style === 'relative') {
                        out += (0, format_js_1.formatRelativeDate)(date, locale);
                    }
                    else {
                        out += dateFormat(locale, node.type, node.style, timeZone).format(date);
                    }
                }
                break;
            }
            case 'plural': {
                const count = Number(resolve(node.name) ?? 0);
                let branch = node.hasExact ? node.exact.get(`=${count}`) : undefined;
                let display = count;
                if (branch === undefined) {
                    const category = (0, plural_js_1.pluralCategory)(locale, count - node.offset, node.ordinal);
                    branch = node.byCategory.get(category) ?? node.other;
                    display = count - node.offset;
                }
                if (branch !== undefined) {
                    out += renderNodes(branch.nodes, resolve, locale, display, timeZone);
                }
                break;
            }
            case 'select': {
                const value = String(resolve(node.name) ?? '');
                const selected = node.branches.find((b) => b.name === value) ??
                    node.branches.find((b) => b.name === 'other');
                out +=
                    selected === undefined
                        ? node.raw
                        : renderNodes(selected.nodes, resolve, locale, pound, timeZone);
                break;
            }
        }
    }
    return out;
}
const TEMPLATE_CACHE_LIMIT = 2000;
const parsedCache = new Map();
function parsed(template) {
    let entry = parsedCache.get(template);
    if (entry === undefined) {
        const { text, literals } = protectQuotes(template);
        entry = { text, literals, nodes: parseNodes(text) };
        if (parsedCache.size >= TEMPLATE_CACHE_LIMIT)
            parsedCache.clear();
        parsedCache.set(template, entry);
    }
    return entry;
}
function stripQuoted(template) {
    return parsed(template).text;
}
function renderIcu(template, resolve, locale, options) {
    const entry = parsed(template);
    return restoreLiterals(renderNodes(entry.nodes, resolve, locale, options?.pound, options?.timeZone), entry.literals);
}
const ICU_SHAPE = /\{[A-Za-z0-9_.-]+\s*,\s*(plural|select|selectordinal|number|date|time)\s*[,}]/i;
const icuCache = new Map();
function looksLikeIcu(template) {
    let result = icuCache.get(template);
    if (result === undefined) {
        result = ICU_SHAPE.test(template);
        if (icuCache.size >= TEMPLATE_CACHE_LIMIT)
            icuCache.clear();
        icuCache.set(template, result);
    }
    return result;
}
function countValue(value) {
    if (value === undefined || value instanceof Date)
        return undefined;
    const count = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(count) ? count : undefined;
}
function renderMessage(template, values, options, locale) {
    if (values?.count === undefined &&
        options?.count === undefined &&
        template.indexOf('{') === -1 &&
        template.indexOf("'") === -1) {
        return template;
    }
    const fallbackCount = options?.count;
    const resolve = fallbackCount === undefined
        ? (name) => (values !== undefined && Object.hasOwn(values, name) ? values[name] : undefined)
        : (name) => values !== undefined && Object.hasOwn(values, name)
            ? values[name]
            : name === 'count'
                ? fallbackCount
                : undefined;
    const count = fallbackCount ?? countValue(values?.count);
    const text = count === undefined || looksLikeIcu(template)
        ? template
        : (0, plural_js_1.selectPluralForm)(template, count, locale);
    return renderIcu(text, resolve, options?.locale ?? locale, options?.timeZone === undefined ? undefined : { timeZone: options.timeZone });
}
