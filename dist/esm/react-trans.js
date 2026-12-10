import { cloneElement, createElement, Fragment, isValidElement } from 'react';
import { formatMessage } from './core.js';
import { hasOwn } from './internal/dictionary.js';
import { parseRich } from './internal/rich.js';
function renderRich(message, components) {
    const render = (nodes) => nodes.map((node, index) => {
        if (node.kind === 'text')
            return createElement(Fragment, { key: index }, node.value);
        const component = hasOwn(components, node.name) ? components[node.name] : undefined;
        const children = render(node.children);
        if (component === undefined) {
            return createElement(Fragment, { key: index }, node.selfClosing ? `<${node.name}/>` : `<${node.name}>`, ...(node.selfClosing
                ? []
                : [createElement(Fragment, null, children), `</${node.name}>`]));
        }
        if (typeof component === 'string') {
            return createElement(Fragment, { key: index }, node.selfClosing ? createElement(component) : createElement(component, null, children));
        }
        if (node.selfClosing) {
            return createElement(Fragment, { key: index }, typeof component === 'function' ? component(null) : component);
        }
        const content = createElement(Fragment, null, children);
        if (typeof component === 'function') {
            return createElement(Fragment, { key: index }, component(content));
        }
        if (isValidElement(component)) {
            return createElement(Fragment, { key: index }, cloneElement(component, { key: undefined }, content));
        }
        return createElement(Fragment, { key: index }, component, content);
    });
    return render(parseRich(message));
}
export function Trans(props) {
    const { t, id, text: literal, values, options, components } = props;
    const translate = t;
    const message = literal !== undefined
        ? formatMessage(literal, values)
        : translate !== undefined && id !== undefined
            ? translate(id, values, options)
            : id !== undefined
                ? formatMessage(String(id), values)
                : '';
    if (!components)
        return createElement(Fragment, null, message);
    return createElement(Fragment, null, renderRich(message, components));
}
export function createTrans(components) {
    return function trans(source, values) {
        if (typeof source === 'string')
            return Trans({ text: source, values, components });
        return Trans({ ...source, components });
    };
}
