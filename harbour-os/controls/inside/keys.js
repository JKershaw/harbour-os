// Built from canon/harbour-os/controls.md, `press`: what a key such as `Ctrl+C` is, for a page and for a terminal.

const NAMES = {
  esc: 'Escape', escape: 'Escape', enter: 'Enter', return: 'Enter', tab: 'Tab', space: ' ', backspace: 'Backspace',
  delete: 'Delete', del: 'Delete', insert: 'Insert', home: 'Home', end: 'End', pageup: 'PageUp', pagedown: 'PageDown',
  up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight',
  arrowup: 'ArrowUp', arrowdown: 'ArrowDown', arrowleft: 'ArrowLeft', arrowright: 'ArrowRight', plus: '+',
};
const NUMBERS = { Enter: 13, Escape: 27, Tab: 9, ' ': 32, Backspace: 8, Delete: 46, Insert: 45, Home: 36, End: 35, PageUp: 33, PageDown: 34, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 };
const HELPERS = { ctrl: 'ctrl', control: 'ctrl', shift: 'shift', alt: 'alt', option: 'alt', meta: 'meta', cmd: 'meta', command: 'meta' };

/** `{ key, ctrl, shift, alt, meta }`, or null for something that isn't a key. */
export function readKey(text) {
  const parts = text === ' ' ? [' '] : text.trim().split(/\s*\+\s*(?=.)/).filter(Boolean);
  if (!parts.length) return null;
  const last = parts.pop();
  const found = { key: '', ctrl: false, shift: false, alt: false, meta: false };
  for (const part of parts) {
    const helper = HELPERS[part.toLowerCase()];
    if (!helper) return null;
    found[helper] = true;
  }
  if ([...last].length === 1) found.key = last;
  else if (NAMES[last.toLowerCase()]) found.key = NAMES[last.toLowerCase()];
  else if (/^f([1-9]|1[0-2])$/i.test(last)) found.key = last.toUpperCase();
  else return null;
  if (found.shift && /^[a-z]$/.test(found.key)) found.key = found.key.toUpperCase();
  if (/^[A-Z]$/.test(found.key) && !found.shift) { if (found.ctrl || found.alt || found.meta) found.key = found.key.toLowerCase(); else found.shift = true; }
  return found;
}

/** What a terminal sends for it. `far` is the mode in which full-screen programs want the arrows. */
export function forTerminal({ key, ctrl, shift, alt, meta }, far = false) {
  if (meta) return null;
  const extra = 1 + (shift ? 1 : 0) + (alt ? 2 : 0) + (ctrl ? 4 : 0);
  const letter = { ArrowUp: 'A', ArrowDown: 'B', ArrowRight: 'C', ArrowLeft: 'D', Home: 'H', End: 'F' }[key];
  if (letter) return extra > 1 ? `\x1b[1;${extra}${letter}` : `\x1b${far ? 'O' : '['}${letter}`;
  const tilde = { Insert: 2, Delete: 3, PageUp: 5, PageDown: 6, F5: 15, F6: 17, F7: 18, F8: 19, F9: 20, F10: 21, F11: 23, F12: 24 }[key];
  if (tilde) return extra > 1 ? `\x1b[${tilde};${extra}~` : `\x1b[${tilde}~`;
  const f = { F1: 'P', F2: 'Q', F3: 'R', F4: 'S' }[key];
  if (f) return extra > 1 ? `\x1b[1;${extra}${f}` : `\x1bO${f}`;
  let sent = { Enter: '\r', Escape: '\x1b', Tab: shift ? '\x1b[Z' : '\t', Backspace: ctrl ? '\x08' : '\x7f' }[key] ?? key;
  if (ctrl && sent.length === 1) {
    const code = sent.toUpperCase().charCodeAt(0);
    if (code >= 64 && code <= 95) sent = String.fromCharCode(code - 64);
    else if (sent === ' ') sent = '\0';
    else if (sent === '?') sent = '\x7f';
    else if (sent === '/') sent = '\x1f';
    else if (!/[\r\t\x08\x1b]/.test(sent)) return null;
  }
  return alt ? `\x1b${sent}` : sent;
}

/** What a page is told, for `new KeyboardEvent(type, …)`. */
export function forPage({ key, ctrl, shift, alt, meta }) {
  const keyCode = NUMBERS[key] ?? (/^F\d+$/.test(key) ? 111 + Number(key.slice(1)) : /^[a-z0-9]$/i.test(key) ? key.toUpperCase().charCodeAt(0) : 0);
  const code = /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : /^\d$/.test(key) ? `Digit${key}` : key === ' ' ? 'Space' : key.length > 1 ? key : '';
  return { key, code, keyCode, which: keyCode, ctrlKey: ctrl, shiftKey: shift, altKey: alt, metaKey: meta, bubbles: true, cancelable: true, composed: true };
}
