"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.pseudoLocalize = pseudoLocalize;
const message_js_1 = require("./message.js");
const plural_js_1 = require("./plural.js");
const ASCII_LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const ACCENT_CODES = [
    0x00e0, 0x1e03, 0x00e7, 0x010f, 0x00eb, 0x1e1f, 0x0121, 0x0127, 0x00ec,
    0x0135, 0x0137, 0x0142, 0x1e41, 0x00f1, 0x00f2, 0x1e57, 0x024b, 0x0159,
    0x0161, 0x0167, 0x00f9, 0x1e7d, 0x0175, 0x1e8b, 0x00ff, 0x017e,
    0x00c0, 0x1e02, 0x00c7, 0x010e, 0x00cb, 0x1e1e, 0x0120, 0x0126, 0x00cc,
    0x0134, 0x0136, 0x0141, 0x1e40, 0x00d1, 0x00d2, 0x1e56, 0x024a, 0x0158,
    0x0160, 0x0166, 0x00d9, 0x1e7c, 0x0174, 0x1e8a, 0x0178, 0x017d,
];
const ACCENTS = Object.fromEntries(ACCENT_CODES.map((code, i) => [ASCII_LETTERS[i], String.fromCharCode(code)]));
function accentChar(char) {
    return ACCENTS[char] ?? char;
}
function wrap(body) {
    return `[!! ${body}${'~'.repeat(Math.ceil(body.length / 3))} !!]`;
}
const SPAN_HEAD = /^\s*([A-Za-z0-9_.-]+)\s*,\s*([A-Za-z]+)\s*(?:,([\s\S]*))?$/;
const OFFSET = /^\s*offset:\s*(\d+)\s*/;
function pseudoSpan(span) {
    const head = SPAN_HEAD.exec(span.slice(1, -1));
    if (head === null)
        return null;
    const name = head[1];
    const type = head[2];
    const body = head[3] ?? '';
    const kind = type.toLowerCase();
    if (kind === 'plural' || kind === 'selectordinal') {
        const offset = OFFSET.exec(body);
        const rest = offset === null ? body : body.slice(offset[0].length);
        const branches = (0, message_js_1.readBranches)(rest);
        if (branches === null)
            return null;
        const rebuilt = branches.map((b) => `${b.name} {${pseudoIcu(b.text)}}`).join(' ');
        const prologue = offset === null ? '' : `offset:${offset[1]} `;
        return `{${name}, ${type}, ${prologue}${rebuilt}}`;
    }
    if (kind === 'select') {
        const branches = (0, message_js_1.readBranches)(body);
        if (branches === null)
            return null;
        const rebuilt = branches.map((b) => `${b.name} {${pseudoIcu(b.text)}}`).join(' ');
        return `{${name}, ${type}, ${rebuilt}}`;
    }
    return null;
}
function pseudoIcu(text) {
    let out = '';
    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        if (char === "'") {
            if (text[i + 1] === "'") {
                out += "''";
                i++;
                continue;
            }
            const next = text[i + 1];
            if (next === '{' || next === '}' || next === '#') {
                const close = text.indexOf("'", i + 1);
                if (close !== -1) {
                    out += `'${pseudoIcu(text.slice(i + 1, close))}'`;
                    i = close;
                    continue;
                }
            }
            out += "'";
            continue;
        }
        if (char === '{') {
            const end = (0, message_js_1.matchBrace)(text, i);
            if (end !== -1) {
                const span = text.slice(i, end + 1);
                out += pseudoSpan(span) ?? span;
                i = end;
                continue;
            }
        }
        out += accentChar(char);
    }
    return out;
}
function pseudoMessage(message) {
    const parts = (0, plural_js_1.splitForms)(message).map((part) => part.trim());
    if (parts.some((part) => plural_js_1.PLURAL_FORM.test(part))) {
        return parts
            .map((part) => {
            const form = plural_js_1.PLURAL_FORM.exec(part);
            if (form === null)
                return part;
            return `${form[1]}:${wrap(pseudoIcu(part.slice(form[1].length + 1).trim()))}`;
        })
            .join('|');
    }
    return wrap(pseudoIcu(message));
}
function pseudoLocalize(tree) {
    const entries = Object.entries(tree).map(([key, value]) => [
        key,
        typeof value === 'string' ? pseudoMessage(value) : pseudoLocalize(value),
    ]);
    return Object.fromEntries(entries);
}
