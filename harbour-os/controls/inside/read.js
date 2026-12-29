// Built from canon/harbour-os/controls.md, `look`: what a person could read and use, as text and a list.
// It runs in the desktop and inside every app's page.

import { kindOf, nameOf, valueOf, isOff, isSecret, plain } from './things.js';

// A long one is given in parts, so these only keep a page without end from filling the memory.
const MOST_TEXT = 200000;
const MOST_THINGS = 5000;
const SILENT = new Set(['script', 'style', 'template', 'noscript', 'head', 'title', 'meta', 'link', 'datalist']);
const DRAWING = '[a drawing, in which nothing can be read]';

/** Selectors of what shows only while the pointer is near it, such as the ✕ of a line in a list. */
function shownByPointer(doc) {
  const found = new Set();
  const through = (rules) => {
    for (const rule of rules) {
      if (rule.selectorText?.includes(':hover') && rule.style) {
        const { display, visibility } = rule.style;
        if ((display && display !== 'none') || visibility === 'visible') {
          found.add(rule.selectorText.replaceAll(':hover', ':is(*)').replace(/::(before|after)/g, ':not(*)'));
        }
      }
      if (rule.cssRules?.length) through(rule.cssRules);
    }
  };
  for (const sheet of [...doc.styleSheets, ...(doc.adoptedStyleSheets ?? [])]) {
    try { through(sheet.cssRules); } catch { /* a style sheet of another site can't be read */ }
  }
  return [...found].filter((selector) => { try { doc.createElement('i').matches(selector); return true; } catch { return false; } });
}

/**
 * @param {Element} root
 * @param {{ handleOf: (el: Element) => string, skip?: (el: Element) => boolean, forPerson?: (el: Element) => boolean }} how
 * @returns {{ text: string, lines: string[], heads: number[], things: object[], drawings: number }}
 *   `heads` says which lines are headings, and a thing's `at` which line it is on.
 */
export function read(root, { handleOf, skip = () => false, forPerson = () => false }) {
  const lines = [];
  const heads = [];
  let heading = false;
  const things = [];
  let line = '';
  let length = 0;
  let drawings = 0;
  let words = 0;
  let missing = 0;
  const near = new Map();
  // Nothing in a hidden window has a size, and yet it can be read.
  const sized = root.getClientRects().length > 0;

  /** One empty line at most, and none at the start. So the numbers of the lines stay as they are. */
  const push = (one) => {
    const clean = one.trimEnd();
    if (!clean && !lines.at(-1)) return;
    lines.push(clean);
    length += clean.length + 1;
  };
  const end = () => {
    const done = line.trim();
    if (done) { if (heading) heads.push(lines.length); push(done); }
    heading = false;
    line = '';
  };
  const put = (text) => {
    const more = text.replace(/\s+/g, ' ');
    if (more.trim()) words += 1;
    line += line.endsWith(' ') || !line ? more.trimStart() : more;
  };

  const nearPointer = (el) => {
    const doc = el.getRootNode();
    if (!near.has(doc)) near.set(doc, shownByPointer(doc.styleSheets ? doc : el.ownerDocument));
    return near.get(doc).some((selector) => el.matches(selector));
  };

  function thing(el) {
    const kind = kindOf(el);
    if (!kind) return null;
    if (isOff(el)) return kind;
    if (things.length >= MOST_THINGS) { missing += 1; return kind; }
    const one = { handle: handleOf(el), kind, name: nameOf(el), at: lines.length };
    const value = valueOf(el);
    if (value !== undefined) one.value = value;
    if (forPerson(el)) one.for = 'person';
    things.push(one);
    return kind;
  }

  /** What a field looks like among the words around it. */
  function field(el) {
    if (el.localName === 'select') {
      const all = [...el.options].map((one) => plain(one.textContent));
      return ` [${valueOf(el)}${all.length > 1 ? `, one of: ${all.slice(0, 40).join(' / ')}${all.length > 40 ? ' / …' : ''}` : ''}] `;
    }
    if (['checkbox', 'radio'].includes(el.type)) return el.checked ? ' [x] ' : ' [ ] ';
    if (['submit', 'reset', 'button', 'image'].includes(el.type)) return ` ${nameOf(el)} `;
    if (isSecret(el)) return el.value ? ' [••••] ' : ' [ ] ';
    return ` [${plain(el.value) || ' '}] `;
  }

  function walk(node, seen) {
    if (node.nodeType === 3) {
      if (!seen || length > MOST_TEXT) return;
      if (seen.keeps && node.data.includes('\n')) node.data.split('\n').forEach((part, at) => { if (at) { push(line); heading = false; line = ''; } line += part; words += part.trim() ? 1 : 0; });
      else put(node.data);
      return;
    }
    if (node.nodeType !== 1 || SILENT.has(node.localName) || skip(node)) return;
    const el = node;
    const tag = el.localName;
    const style = getComputedStyle(el);
    let shown = seen;
    if (el !== root) {
      const pointer = style.display === 'none' || (style.visibility && style.visibility !== 'visible') ? nearPointer(el) : false;
      if (style.display === 'none' && !pointer) return;
      if (style.visibility === 'hidden' || style.visibility === 'collapse') shown = pointer ? seen : null;
      else if (style.opacity === '0' && !el.getAnimations?.().length) shown = null;
      if (sized && style.overflowY !== 'visible' && style.display !== 'inline' && style.display !== 'contents' && !pointer) {
        const box = el.getBoundingClientRect();
        if (el.clientHeight === 0 && box.height === 0 && !['input', 'select', 'textarea', 'img', 'svg', 'canvas'].includes(tag)) return;
      }
      if (style.contentVisibility === 'hidden') return;
    }
    if (shown && style.whiteSpace?.startsWith('pre')) shown = { keeps: true };
    else if (shown?.keeps) shown = { keeps: false };

    const reachable = style.visibility !== 'hidden' || shown;
    const kind = reachable ? thing(el) : null;
    if (tag === 'br') { end(); return; }
    if (tag === 'canvas' || tag === 'video' || tag === 'embed' || tag === 'object') {
      if (tag === 'canvas' || tag === 'video') { drawings += 1; if (shown) { end(); line = tag === 'canvas' ? DRAWING : '[a video]'; end(); } }
      return;
    }
    if (tag === 'img') { drawings += 1; if (shown && el.alt) put(` [picture: ${plain(el.alt)}] `); return; }
    if (['input', 'select', 'textarea'].includes(tag)) { if (shown && el.type !== 'hidden') put(field(el)); return; }
    if (tag === 'iframe') {
      let inner = null;
      try { inner = el.contentDocument?.body; } catch { /* it belongs to another site */ }
      if (inner) { end(); walk(inner, shown); end(); } else if (shown) { end(); line = `[another page${el.title ? `: ${el.title}` : ''}, which can't be read from here]`; end(); }
      return;
    }
    if (tag === 'svg') drawings += 1;

    const level = /^h[1-6]$/.test(tag) ? Number(tag[1]) : el.getAttribute('role') === 'heading' ? Number(el.getAttribute('aria-level')) || 2 : 0;
    const cell = style.display === 'table-cell';
    const block = !cell && !/^(inline|contents|none|ruby|$)/.test(style.display);
    if (block || level) end();
    if (level && shown) { line = `${'#'.repeat(Math.min(level, 6))} `; heading = true; }
    else if (tag === 'li' && shown && !line) line = '- ';
    else if (cell && line.trim()) line += ' | ';
    else if (kind) put(' ');

    const inside = el.shadowRoot ? el.shadowRoot.childNodes : tag === 'slot' && el.assignedNodes().length ? el.assignedNodes({ flatten: true }) : el.childNodes;
    const closed = tag === 'details' && !el.open;
    for (const child of inside) if (!closed || child.localName === 'summary') walk(child, shown);
    if (kind && isOff(el) && shown && kind === 'button' && line.trim()) line += ' (off)';
    if (block || level) { if (/^(#+|-)$/.test(line.trim())) { line = ''; heading = false; } end(); } else if (kind) put(' ');
  }

  walk(root, { keeps: false });
  end();
  while (lines.length && !lines.at(-1)) lines.pop();
  if (length > MOST_TEXT) push('[There is more. It was cut here, because it is very long.]');
  if (missing) push(`[${missing} more things can be used, which aren't listed.]`);
  return { text: lines.join('\n'), lines, heads, things, drawings, words };
}
