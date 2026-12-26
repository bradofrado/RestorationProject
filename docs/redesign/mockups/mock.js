// Tiny renderer so the mockups open straight from disk. Reference only: do not port this file.
class DCLogic {
  constructor() {
    this.state = {};
  }
  setState(patch) {
    Object.assign(this.state, patch);
    render();
  }
}
let component;
const HOLE = /\{\{\s*([\w.]+)\s*\}\}/g;
const lookup = (scope, path) =>
  path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), scope);
const whole = (s) => {
  const m = /^\{\{\s*([\w.]+)\s*\}\}$/.exec(s.trim());
  return m && m[1];
};
const fill = (s, scope) =>
  s.replace(HOLE, (_, p) => {
    const v = lookup(scope, p);
    return v == null ? '' : v;
  });

function build(node, scope, out) {
  if (node.nodeType === 3) return void out.append(fill(node.data, scope));
  if (node.nodeType !== 1) return;
  const tag = node.localName;
  const each = (kids, s, into) => kids.forEach((k) => build(k, s, into));
  if (tag === 'sc-for') {
    const items = lookup(scope, whole(node.getAttribute('list'))) || [];
    return void items.forEach((item) =>
      each(node.childNodes, { ...scope, [node.getAttribute('as')]: item }, out)
    );
  }
  if (tag === 'sc-if') {
    if (lookup(scope, whole(node.getAttribute('value'))))
      each(node.childNodes, scope, out);
    return;
  }
  const el = document.createElementNS(node.namespaceURI, tag);
  for (const { name, value } of node.attributes) {
    const path = whole(value);
    if (/^on/i.test(name))
      el.addEventListener(
        name.toLowerCase() === 'onchange'
          ? 'input'
          : name.slice(2).toLowerCase(),
        lookup(scope, path)
      );
    else if (name === 'value' && path) el.value = lookup(scope, path);
    else el.setAttribute(name, fill(value, scope));
  }
  each(node.childNodes, scope, el);
  out.append(el);
}

function render() {
  const root = document.getElementById('root');
  const active = document.activeElement;
  const buttons = [...root.querySelectorAll('button, input')];
  const at = buttons.indexOf(active);
  const caret = active && active.selectionStart;
  const next = document.createDocumentFragment();
  document
    .getElementById('page')
    .content.childNodes.forEach((n) => build(n, component.renderVals(), next));
  root.replaceChildren(next);
  const again = at >= 0 && root.querySelectorAll('button, input')[at];
  if (again) {
    again.focus({ preventScroll: true });
    if (again.localName === 'input') again.setSelectionRange(caret, caret);
  }
}
function start(Component) {
  component = new Component({});
  render();
  if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
}
