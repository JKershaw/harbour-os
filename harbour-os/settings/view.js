// Built from canon/harbour-os/settings.md, "View", and canon/parts.md, `layout`. Desktop keeps it and acts on it.

import { el } from './dom.js';

const CHOICES = [['automatic', 'Automatic'], ['phone', 'Phone'], ['tablet', 'Tablet'], ['desktop', 'Desktop']];

/** The section, or nothing where the desktop has no views. */
export function viewSection({ os, onEnd, tell }) {
  if (!os.desktop.layout) return null;
  const buttons = CHOICES.map(([value, label]) => el('button', {
    type: 'button',
    class: 'settings-choice',
    onclick: () => { os.desktop.layout(value); mark(); tell(`View: ${label}.`); },
  }, el('span', {}, label)));
  const mark = () => {
    const { chosen } = os.desktop.layout();
    CHOICES.forEach(([value], i) => buttons[i].setAttribute('aria-pressed', String(value === chosen)));
  };
  mark();
  // Another tab on this device may change it.
  addEventListener('storage', mark);
  onEnd(() => removeEventListener('storage', mark));
  return el('div', { class: 'settings-choices settings-views', role: 'group', 'aria-label': 'View' }, buttons);
}
