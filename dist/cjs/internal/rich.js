"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseRich = parseRich;
const TAG_LIKE = /^<([a-z][a-z0-9]*)\s*(\/?)>/;
function tokenize(message) {
    const tokens = [];
    let cursor = 0;
    while (cursor < message.length) {
        const open = message.indexOf('<', cursor);
        if (open === -1) {
            tokens.push(message.slice(cursor));
            break;
        }
        if (open > cursor)
            tokens.push(message.slice(cursor, open));
        const close = message.indexOf('>', open);
        if (close === -1) {
            tokens.push(message.slice(open));
            break;
        }
        tokens.push(message.slice(open, close + 1));
        cursor = close + 1;
    }
    return tokens;
}
function parseRich(message) {
    const tokens = tokenize(message);
    let position = 0;
    const parse = (closing) => {
        const nodes = [];
        while (position < tokens.length) {
            const token = tokens[position++];
            if (closing !== undefined && token === `</${closing}>`)
                return nodes;
            const opening = TAG_LIKE.exec(token);
            if (opening === null) {
                nodes.push({ kind: 'text', value: token });
                continue;
            }
            const [, name, selfClose] = opening;
            if (selfClose === '/') {
                nodes.push({ kind: 'tag', name, selfClosing: true, children: [] });
                continue;
            }
            nodes.push({ kind: 'tag', name, selfClosing: false, children: parse(name) });
        }
        return nodes;
    };
    return parse();
}
