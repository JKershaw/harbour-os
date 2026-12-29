// Built from canon/harbour-os/controls.md, `use` and `press`: pressing a thing, filling it in, and telling it about a key.
// It runs in the desktop and inside every app's page. Each gives `{ code, why }` when it can't be done, and otherwise
// nothing.

import { kindOf, isOff, leadsAway, plain } from './things.js';
import { forPage } from './keys.js';

/** The thing used last. Taking the real keyboard there would take it from somebody who is typing elsewhere. */
let last = null;
/** What had the keyboard in this page then. When that has changed since, the page has moved it, and that counts more. */
let was = null;

const no = (code, why) => ({ code, why });

function active(doc) {
  let one = doc.activeElement;
  while (one?.shadowRoot?.activeElement) one = one.shadowRoot.activeElement;
  return one;
}
function remember(el) { last = el; was = active(el.ownerDocument); }

/** The page is told that `el` has the keyboard now, and gets it only if somebody is in this page already. */
function moveTo(el) {
  const doc = el.ownerDocument;
  const before = last?.isConnected ? last : null;
  if (doc.hasFocus()) { el.focus?.({ preventScroll: true }); remember(el); return; }
  remember(el);
  if (before === el) return;
  const tell = (one, type, other) => one.dispatchEvent(new FocusEvent(type, { bubbles: type.startsWith('focus') && type !== 'focus', composed: true, relatedTarget: other }));
  if (before) { tell(before, 'blur', el); tell(before, 'focusout', el); }
  tell(el, 'focus', before);
  tell(el, 'focusin', before);
}

/** @param {{ whole?: boolean }} how `whole` tells of the pointer going down and up too, which many pages go by */
export function press(el, { whole = false } = {}) {
  if (isOff(el)) return no('failed', 'It is switched off now, so it can\'t be pressed.');
  if (el.localName === 'input' && el.type === 'file') return no('not_allowed', 'Only a person can choose files from their computer.');
  const link = el.closest('a[href]');
  const newTab = () => no('not_allowed', `This link opens a new browser tab, and a browser allows that only when a person presses it. It leads to ${link.href}`);
  if (link?.target === '_blank' && !navigator.userActivation?.isActive) return newTab();
  // In a page, a link that leads away from the program opens a new tab too, unless the page does something else with it.
  const away = whole && link && leadsAway(link) && !navigator.userActivation?.isActive;
  if (el.localName === 'option') return pick(el.closest('select'), el);
  if (!whole) { remember(el); el.click(); return undefined; }
  el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  const box = el.getBoundingClientRect();
  const at = { bubbles: true, cancelable: true, composed: true, view: el.ownerDocument.defaultView, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2, button: 0, detail: 1 };
  const pointer = { ...at, pointerId: 1, pointerType: 'mouse', isPrimary: true };
  const tell = (Kind, type, more) => el.isConnected && el.dispatchEvent(new Kind(type, more));
  tell(PointerEvent, 'pointerover', pointer);
  tell(MouseEvent, 'mouseover', at);
  tell(PointerEvent, 'pointerdown', { ...pointer, buttons: 1 });
  if (tell(MouseEvent, 'mousedown', { ...at, buttons: 1 })) moveTo(el);
  tell(PointerEvent, 'pointerup', pointer);
  tell(MouseEvent, 'mouseup', at);
  if (el.isConnected) { if (el.click) el.click(); else tell(MouseEvent, 'click', at); }
  return away && link.target === '_blank' ? newTab() : undefined;
}

const changed = (el, data) => {
  el.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertReplacementText', data }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
};
/** Frameworks watch the element's own `value`, so theirs is gone around. */
const set = (el, text) => Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, text);

function pick(select, option) {
  if (select.multiple) option.selected = true;
  else select.selectedIndex = [...select.options].indexOf(option);
  changed(select, null);
}

export function fill(el, text) {
  if (isOff(el) || el.readOnly) return no('failed', 'It can\'t be changed now.');
  const kind = kindOf(el);
  if (el.localName === 'select') {
    const all = [...el.options];
    const wanted = plain(text).toLowerCase();
    const option = all.find((one) => plain(one.textContent) === plain(text)) ?? all.find((one) => one.value === text) ?? all.find((one) => plain(one.textContent).toLowerCase() === wanted);
    if (!option) return no('bad_input', `It has no choice called “${text}”. There are: ${all.slice(0, 40).map((one) => plain(one.textContent)).join(', ')}.`);
    if (option.disabled) return no('failed', 'That choice can\'t be made now.');
    moveTo(el);
    pick(el, option);
    return undefined;
  }
  if (kind === 'box' || kind === 'option') {
    const wanted = { true: true, false: false }[text.trim().toLowerCase()];
    if (wanted === undefined) return no('bad_input', 'It is a box, so `text` can only be `true` or `false`.');
    const now = 'checked' in el ? el.checked : el.getAttribute('aria-checked') === 'true' || el.getAttribute('aria-selected') === 'true';
    if (now === wanted) return undefined;
    if (kind === 'option' && !wanted) return no('bad_input', 'It can\'t be taken back by itself. Choose another one instead.');
    return press(el, { whole: el.ownerDocument.defaultView !== el.ownerDocument.defaultView.top });
  }
  if (el.localName === 'input' || el.localName === 'textarea') {
    if (el.type === 'file') return no('not_allowed', 'Only a person can choose files from their computer.');
    if (kind === 'button') return no('bad_input', 'It is a button. Leave `text` out to press it.');
    const before = el.value;
    if (el.maxLength >= 0 && text.length > el.maxLength) return no('bad_input', `It takes no more than ${el.maxLength} characters.`);
    moveTo(el);
    set(el, text);
    if (el.value !== text && text !== '' && (el.value === '' || el.type === 'range' || el.type === 'color') && el.value !== text.trim() && Number(el.value || NaN) !== Number(text)) {
      set(el, before);
      return no('bad_input', `It doesn't take “${text}”. ${{ date: 'It needs a date, such as 2026-12-31.', time: 'It needs a time, such as 14:30.', 'datetime-local': 'It needs a date and a time, such as 2026-12-31T14:30.', number: 'It needs a number.', color: 'It needs a colour, such as #0d9488.', month: 'It needs a month, such as 2026-12.', week: 'It needs a week, such as 2026-W52.' }[el.type] ?? 'It needs another kind of value.'}`);
    }
    changed(el, text);
    return undefined;
  }
  if (el.isContentEditable) {
    const doc = el.ownerDocument;
    el.focus({ preventScroll: true });
    remember(el);
    doc.getSelection().selectAllChildren(el);
    const done = text ? doc.execCommand('insertText', false, text) : doc.execCommand('delete');
    if (!done) { el.textContent = text; changed(el, text); }
    return undefined;
  }
  return no('bad_input', 'It isn\'t something to fill in. Leave `text` out to press it.');
}

/** Where a key goes in this page. `within` is the only part that counts, if it is given. */
export function target(doc, within = doc.documentElement) {
  const now = active(doc);
  const usable = now && now !== doc.body && now !== doc.documentElement && now !== within && within.contains(now) && now.localName !== 'iframe';
  const used = last?.isConnected && within.contains(last);
  if (usable && (!used || now !== was)) return now;
  if (used) return last;
  return within === doc.documentElement ? doc.body ?? within : within;
}

/** Tells `el` about a key. Gives whether the page left the rest to the browser. */
export function tellKey(el, key) {
  const about = forPage(key);
  let left = el.dispatchEvent(new KeyboardEvent('keydown', about));
  if (left && !key.ctrl && !key.meta && (key.key.length === 1 || key.key === 'Enter')) {
    const code = key.key === 'Enter' ? 13 : key.key.charCodeAt(0);
    left = el.dispatchEvent(new KeyboardEvent('keypress', { ...about, keyCode: code, which: code, charCode: code }));
  }
  el.dispatchEvent(new KeyboardEvent('keyup', about));
  return left;
}
