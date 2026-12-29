// Built from canon/packs/plain-javascript.md: the little that is needed to build the screen without a framework.

/** `el('button', { class: 'primary', onclick }, 'Save')`. A `false`, `null` or `undefined` is left out. */
export function el(tag, props = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === false || value === null || value === undefined) continue;
    if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
    else if (name === 'value') element.value = value;
    else if (name === 'checked') element.checked = true;
    else element.setAttribute(name, value === true ? '' : value);
  }
  element.append(...children.flat().filter((child) => child !== false && child !== null && child !== undefined && child !== ''));
  return element;
}

/**
 * Keeps `host` showing `build()`. It is built only when `key` has changed, and of what is built only what differs is
 * put in place, so that a button that somebody has just found can still be pressed. An element with `data-focus` gets
 * the keyboard back if it did have to be drawn anew.
 */
export function painter(host) {
  let last;
  return (key, build) => {
    const now = JSON.stringify(key);
    if (now === last) return;
    last = now;
    const active = host.contains(document.activeElement) ? document.activeElement.dataset.focus : null;
    patch(host, [build()].flat().filter(Boolean));
    if (active && !host.contains(document.activeElement)) host.querySelector(`[data-focus="${CSS.escape(active)}"]`)?.focus({ preventScroll: true });
  };
}

const KEYS = ['data-key', 'data-ai', 'data-workspace', 'data-project', 'data-site', 'data-focus'];
const identity = (node) => (node.nodeType === 1
  ? `${node.tagName} ${KEYS.map((name) => node.getAttribute(name) ?? '').join(' ')} ${node.classList[0] ?? ''}`
  : node.nodeName);

/**
 * Makes the children of `host` as `wanted`, keeping every element that is there already. What listens on a button or a
 * form only knows what the element shows, so one that shows the same stays, with its listeners.
 */
function patch(host, wanted) {
  const old = [...host.childNodes];
  const next = wanted.map((made) => {
    const node = typeof made === 'string' ? document.createTextNode(made) : made;
    const at = old.findIndex((one) => one && identity(one) === identity(node));
    if (at < 0) return node;
    const kept = old[at];
    old[at] = null;
    return merge(kept, node);
  });
  for (const gone of old) gone?.remove();
  next.forEach((node, i) => {
    if (host.childNodes[i] !== node) host.insertBefore(node, host.childNodes[i] ?? null);
  });
}

/** `kept` if it can be made to show what `made` shows, and otherwise `made`, put in its place. */
function merge(kept, made) {
  if (kept.isEqualNode(made)) return kept;
  if (kept.nodeType !== 1) {
    kept.data = made.data;
    return kept;
  }
  const sameInside = kept.childNodes.length === made.childNodes.length
    && [...kept.childNodes].every((child, i) => child.isEqualNode(made.childNodes[i]));
  // A form and its fields belong together, and a button that says something else does something else.
  if (kept.tagName === 'FORM' || (['BUTTON', 'A', 'INPUT'].includes(kept.tagName)
    && !(sameInside && kept.getAttribute('aria-label') === made.getAttribute('aria-label')))) {
    kept.replaceWith(made);
    return made;
  }
  for (const { name } of [...kept.attributes]) if (!made.hasAttribute(name)) kept.removeAttribute(name);
  for (const { name, value } of made.attributes) if (kept.getAttribute(name) !== value) kept.setAttribute(name, value);
  if (!sameInside) patch(kept, [...made.childNodes]);
  return kept;
}

export const focus = (host, name) => host.querySelector(`[data-focus="${CSS.escape(name)}"]`)?.focus({ preventScroll: true });
