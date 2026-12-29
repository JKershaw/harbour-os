// Built from canon/harbour-os/apps/doom.md, "Playing": what is held, by keys, mouse and thumbs, told to the engine.
// The engine hears nothing from the browser itself. Everything it gets comes through here.

import { ENGINE_KEYS, STARTS, translate } from './keys.js';
import { engine, later, wake } from './engine.js';

const ours = new WeakSet();
/** By source, such as a key or a finger's button: the engine key that it holds. */
const held = new Map();

function send(type, init) {
  const event = new KeyboardEvent(type, { ...init, bubbles: true, cancelable: true });
  ours.add(event);
  document.dispatchEvent(event);
}
/** A letter of a saved game's name. */
function typed(char) {
  send('keypress', { key: char, charCode: char.charCodeAt(0), keyCode: char.charCodeAt(0), which: char.charCodeAt(0) });
}
function tell(type, name) {
  const key = ENGINE_KEYS[name];
  send(type, { key: key.key, code: key.code, keyCode: key.keyCode, which: key.keyCode, location: key.location ?? 0 });
}

export function press(source, name) {
  if (held.get(source) === name) return;
  release(source);
  if (![...held.values()].includes(name)) tell('keydown', name);
  held.set(source, name);
}
export function release(source) {
  const name = held.get(source);
  if (!name) return;
  held.delete(source);
  if (![...held.values()].includes(name)) tell('keyup', name);
}
export function releaseAll() {
  for (const source of [...held.keys()]) release(source);
}
export function tap(name) {
  const source = Symbol(name);
  press(source, name);
  later(() => release(source), 60);
}
/** Writes a name into the field for a saved game, as keys and letters. */
export function type(text) {
  for (const char of text) {
    const code = char.toUpperCase().charCodeAt(0);
    send('keydown', { key: char, code: `Digit${char}`, keyCode: code, which: code });
    typed(char);
    send('keyup', { key: char, code: `Digit${char}`, keyCode: code, which: code });
  }
}

/**
 * @param {{ starts: (code: string, starting: boolean) => boolean, used: (name: string) => void }} hooks `starts` is
 *   asked first about every press, and says whether it took it for itself.
 */
export function keyboard(hooks) {
  const onKey = (event) => {
    if (ours.has(event)) return;
    // The engine listens to the same events. It must not see the person's own.
    event.stopImmediatePropagation();
    if (event.type === 'keyup') return release(event.code);
    // Ctrl, Alt and the command key stay the browser's and the desktop's.
    if (event.ctrlKey || event.altKey || event.metaKey || /^(Control|Alt|Meta|OS)/.test(event.code)) return;
    if (event.type !== 'keydown') return;
    // Our own two buttons answer to Enter and space like any other.
    if (event.target instanceof HTMLButtonElement && ['Enter', 'Space', 'Tab'].includes(event.code) && (!engine.running || event.target.id === 'sound')) return;
    if (translate(event.code, 'game') || translate(event.code, 'menu') || engine.naming) event.preventDefault();
    if (event.repeat && !engine.menu) return;
    wake();
    // With the mouse taken, Esc only gives it back.
    if (event.code === 'Escape' && document.pointerLockElement) return document.exitPointerLock();
    if (hooks.starts(event.code, STARTS.has(event.code))) return;
    if (engine.naming) {
      const special = { Enter: 'enter', NumpadEnter: 'enter', Escape: 'menu', Backspace: 'backspace' }[event.code];
      if (special) return tap(special);
      if (event.key.length === 1) type(event.key);
      return;
    }
    const name = translate(event.code, engine.menu ? 'menu' : 'game');
    if (!name) return;
    hooks.used(name);
    if (event.repeat) return tap(name);
    press(event.code, name);
  };
  for (const kind of ['keydown', 'keyup', 'keypress']) window.addEventListener(kind, onKey, true);
}

/** Mouse and fingers don't reach the engine either. */
export function hidePointerFromEngine() {
  for (const kind of ['mousedown', 'mouseup', 'mousemove', 'wheel', 'touchstart', 'touchend', 'touchmove', 'touchcancel']) {
    window.addEventListener(kind, (event) => event.stopImmediatePropagation(), { capture: true, passive: true });
  }
}
