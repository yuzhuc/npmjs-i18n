"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Trans = Trans;
exports.createTrans = createTrans;
const react_1 = require("react");
const core_js_1 = require("./core.js");
const dictionary_js_1 = require("./internal/dictionary.js");
const rich_js_1 = require("./internal/rich.js");
function renderRich(message, components) {
    const render = (nodes) => nodes.map((node, index) => {
        if (node.kind === 'text')
            return (0, react_1.createElement)(react_1.Fragment, { key: index }, node.value);
        const component = (0, dictionary_js_1.hasOwn)(components, node.name) ? components[node.name] : undefined;
        const children = render(node.children);
        if (component === undefined) {
            return (0, react_1.createElement)(react_1.Fragment, { key: index }, node.selfClosing ? `<${node.name}/>` : `<${node.name}>`, ...(node.selfClosing
                ? []
                : [(0, react_1.createElement)(react_1.Fragment, null, children), `</${node.name}>`]));
        }
        if (typeof component === 'string') {
            return (0, react_1.createElement)(react_1.Fragment, { key: index }, node.selfClosing ? (0, react_1.createElement)(component) : (0, react_1.createElement)(component, null, children));
        }
        if (node.selfClosing) {
            return (0, react_1.createElement)(react_1.Fragment, { key: index }, typeof component === 'function' ? component(null) : component);
        }
        const content = (0, react_1.createElement)(react_1.Fragment, null, children);
        if (typeof component === 'function') {
            return (0, react_1.createElement)(react_1.Fragment, { key: index }, component(content));
        }
        if ((0, react_1.isValidElement)(component)) {
            return (0, react_1.createElement)(react_1.Fragment, { key: index }, (0, react_1.cloneElement)(component, { key: undefined }, content));
        }
        return (0, react_1.createElement)(react_1.Fragment, { key: index }, component, content);
    });
    return render((0, rich_js_1.parseRich)(message));
}
function Trans(props) {
    const { t, id, text: literal, values, options, components } = props;
    const translate = t;
    const message = literal !== undefined
        ? (0, core_js_1.formatMessage)(literal, values)
        : translate !== undefined && id !== undefined
            ? translate(id, values, options)
            : id !== undefined
                ? (0, core_js_1.formatMessage)(String(id), values)
                : '';
    if (!components)
        return (0, react_1.createElement)(react_1.Fragment, null, message);
    return (0, react_1.createElement)(react_1.Fragment, null, renderRich(message, components));
}
function createTrans(components) {
    return function trans(source, values) {
        if (typeof source === 'string')
            return Trans({ text: source, values, components });
        return Trans({ ...source, components });
    };
}
