// Built from canon/harbour-os/controls.md, `look` and `use`: which things on a page can be used, and what they are called.
// It runs in the desktop and, as part of page-script.js, inside every app's page. So it needs nothing but a browser.

const ROLES = {
  button: 'button', menuitem: 'button', treeitem: 'button', link: 'link', tab: 'tab',
  checkbox: 'box', switch: 'box', menuitemcheckbox: 'box', radio: 'option', option: 'option', menuitemradio: 'option',
  combobox: 'list', listbox: 'list', textbox: 'field', searchbox: 'field', slider: 'slider', spinbutton: 'field',
};
const INPUTS = { checkbox: 'box', radio: 'option', range: 'slider', button: 'button', submit: 'button', reset: 'button', image: 'button', file: 'file' };

/** What kind of thing it is, or null when it is nothing that can be used. */
export function kindOf(el) {
  const tag = el.localName;
  if (tag === 'input') return el.type === 'hidden' ? null : INPUTS[el.type] ?? 'field';
  if (tag === 'textarea') return 'field';
  if (tag === 'select') return 'list';
  if (tag === 'button' || tag === 'summary') return ROLES[el.getAttribute('role')] ?? 'button';
  const role = ROLES[el.getAttribute('role')];
  if (role) return role === 'list' && !el.isContentEditable && el.querySelector('input,select,[role=option]') ? null : role;
  if (tag === 'a' && el.hasAttribute('href')) return 'link';
  if (el.isContentEditable && !el.parentElement?.isContentEditable) return 'field';
  if (el.hasAttribute('onclick')) return 'button';
  // Many pages make a button of a plain element. The hand that the pointer turns into gives it away.
  if (tag !== 'label' && tag !== 'html' && tag !== 'body' && !el.closest('label,svg') && getComputedStyle(el).cursor === 'pointer') {
    const around = el.parentElement;
    if (around && getComputedStyle(around).cursor === 'pointer') return null;
    const inside = el.querySelector('a[href],button,input,select,textarea,[role=button]');
    return inside && plain(inside.textContent) === plain(el.textContent) ? null : 'button';
  }
  return null;
}

/** Whether following it would leave the program. An address on `localhost` is the program's, or another one's here. */
export function leadsAway(link) {
  const view = link.ownerDocument.defaultView;
  return /^https?:$/.test(link.protocol) && link.origin !== view.origin && !/^(localhost|127\.0\.0\.1)$/.test(link.hostname) && !link.hasAttribute('download');
}

export const plain = (text) => (text ?? '').replace(/\s+/g, ' ').trim();

/** How long a name and a value are at most. */
export const NAME = 120;
export const VALUE = 2000;
/**
 * A page knows no secrets. So it keeps this much more than that, and the desktop cuts once it has covered them. A secret
 * that began where the cut is would otherwise be left there in part.
 */
export const SPARE = 1000;
export const cut = (text, most) => (text.length > most ? `${text.slice(0, most - 1)}…` : text);
const short = (text) => cut(plain(text), NAME + SPARE);

/** The words in an element, without those of scripts, and with what its pictures are called. */
function wordsIn(el) {
  if (el.nodeType === 3) return el.data;
  if (el.nodeType !== 1 || ['script', 'style', 'template', 'noscript'].includes(el.localName)) return '';
  if (el.localName === 'img') return ` ${el.alt} `;
  if (el.localName !== 'svg' && el.getAttribute('aria-label')) return ` ${el.getAttribute('aria-label')} `;
  if (el.localName === 'svg') return ` ${el.getAttribute('aria-label') ?? el.querySelector('title')?.textContent ?? ''} `;
  return [...el.childNodes].map(wordsIn).join(el.localName === 'button' || el.localName === 'a' ? ' ' : '');
}

export function nameOf(el) {
  const by = el.getAttribute('aria-labelledby');
  const named = by && by.split(/\s+/).map((id) => el.getRootNode().getElementById?.(id)?.textContent ?? '').join(' ');
  const labels = el.labels ? [...el.labels].map((label) => [...label.childNodes].filter((node) => node !== el && !node.contains?.(el)).map(wordsIn).join(' ')).join(' ') : '';
  const kind = kindOf(el);
  const button = el.localName === 'input' && kind === 'button' ? el.value || { submit: 'Submit', reset: 'Reset' }[el.type] || el.alt : '';
  const inside = ['field', 'list', 'slider'].includes(kind) ? '' : wordsIn(el);
  for (const one of [named, el.getAttribute('aria-label'), button, labels, inside, el.title, el.placeholder, el.getAttribute('data-placeholder'), el.name, el.id, kind === 'field' && el.type !== 'text' ? el.type : '']) {
    if (typeof one === 'string' && plain(one)) return short(one);
  }
  return '';
}

export const isSecret = (el) => el.localName === 'input' && (el.type === 'password' || /cc-|one-time-code|password/.test(el.autocomplete));

export function valueOf(el) {
  const tag = el.localName;
  if (isSecret(el)) return el.value ? '••••' : '';
  if (tag === 'select') return [...el.selectedOptions].map((one) => plain(one.textContent)).join(', ');
  if (tag === 'input' && ['checkbox', 'radio'].includes(el.type)) return el.checked;
  if (tag === 'input' && el.type === 'file') return [...el.files].map((file) => file.name).join(', ');
  if (tag === 'textarea' || (tag === 'input' && INPUTS[el.type] !== 'button')) return cut(el.value, VALUE + SPARE);
  for (const name of ['aria-checked', 'aria-pressed', 'aria-selected', 'aria-expanded']) {
    const value = el.getAttribute(name);
    if (value === 'true' || value === 'false') return value === 'true';
  }
  if (tag === 'summary' && el.parentElement?.localName === 'details') return el.parentElement.open;
  if (el.isContentEditable) return el.innerText.slice(0, VALUE + SPARE);
  return el.getAttribute('aria-valuetext') ?? el.getAttribute('aria-valuenow') ?? undefined;
}

export const isOff = (el) => el.matches(':disabled,[aria-disabled=true]') || Boolean(el.closest('[inert]'));

/** Handles that are never used again: `first` is new for each page that is loaded, and the number only goes up. */
export function makeHandles(first) {
  const handles = new WeakMap();
  const things = new Map();
  let last = 0;
  return {
    of(el) {
      if (!handles.has(el)) {
        const handle = `${first}.${++last}`;
        handles.set(el, handle);
        things.set(handle, new WeakRef(el));
      }
      return handles.get(el);
    },
    /** The element, or null when it is gone. */
    find(handle) {
      const el = things.get(handle)?.deref();
      if (el?.isConnected) return el;
      return null;
    },
  };
}
