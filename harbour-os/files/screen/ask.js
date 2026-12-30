// Built from canon/harbour-os/files.md ("The Files screen"). A small panel inside the window that asks for
// a name or a choice, and the menu of one file.

import { make } from './make.js';

export function createAsker(root) {
  let done = null;
  let before = null;
  const end = (answer) => {
    root.querySelector('.files-asking')?.remove();
    const fn = done;
    done = null;
    before?.focus?.({ preventScroll: true });
    fn?.(answer);
  };
  const show = (title, inside, focus) => new Promise((fn) => {
    end(null);
    before = document.activeElement;
    done = fn;
    const panel = make('form', { class: 'files-ask', role: 'dialog', 'aria-label': title }, make('h3', {}, title), ...inside);
    root.append(make('div', { class: 'files-asking', onkeydown: (event) => { if (event.key === 'Escape') { event.stopPropagation(); end(null); } }, onpointerdown: (event) => { if (event.target === event.currentTarget) end(null); } }, panel));
    focus()?.focus({ preventScroll: true });
  });

  return {
    /**
     * Asks for a name. `check` gives what is wrong with it, or an empty text. `then` is called straight from the click.
     * @returns {Promise<any>} what `then` gives, or null
     */
    name({ title, value = '', button, check, then }) {
      const field = make('input', { type: 'text', 'aria-label': 'Name', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
      field.value = value;
      const bad = make('p', { class: 'files-bad', role: 'alert' });
      const promise = show(title, [field, bad, make('div', { class: 'files-buttons' }, make('button', { type: 'submit', class: 'primary' }, button), make('button', { type: 'button', onclick: () => end(null) }, 'Cancel'))], () => field);
      const dot = value.lastIndexOf('.');
      field.setSelectionRange(0, dot > 0 ? dot : value.length);
      field.form.addEventListener('submit', (event) => {
        event.preventDefault();
        const wrong = check(field.value);
        bad.textContent = wrong;
        if (wrong) { field.focus(); return; }
        end(then(field.value));
      });
      field.addEventListener('input', () => { bad.textContent = ''; });
      return promise;
    },
    /** @param {{ title: string, text: string, choices: { text: string, value: string, main?: boolean }[] }} about */
    choice({ title, text, choices }) {
      const buttons = choices.map((one) => make('button', { type: 'button', class: one.main ? 'primary' : null, onclick: () => end(one.value) }, one.text));
      return show(title, [make('p', {}, text), make('div', { class: 'files-buttons' }, ...buttons, make('button', { type: 'button', onclick: () => end(null) }, 'Cancel'))], () => buttons[0]);
    },
    /**
     * Shows folders to choose from.
     * @param {{ title: string, folders: { text: string, value: string, level: number, label: string }[] }} about
     */
    folders({ title, folders }) {
      const buttons = folders.map((one) => make('button', { type: 'button', 'aria-label': one.label, style: `--files-level:${one.level}`, onclick: () => end(one.value) }, one.text));
      return show(title, [make('div', { class: 'files-folders' }, ...buttons), make('div', { class: 'files-buttons' }, make('button', { type: 'button', onclick: () => end(null) }, 'Cancel'))], () => buttons[0]);
    },
    end: () => end(null),
  };
}

/** Shows a menu beside an element. `items` are `[icon, words, press]`. */
export function showMenu(root, near, items) {
  root.querySelector('.files-menu')?.remove();
  const close = (event) => {
    if (event?.type === 'pointerdown' && menu.contains(event.target)) return;
    menu.remove();
    document.removeEventListener('pointerdown', close, true);
    if (event?.type !== 'pointerdown') near.focus({ preventScroll: true });
  };
  const menu = make('div', { class: 'files-menu', role: 'menu' }, ...items.map(([icon, words, press]) => make('button', { type: 'button', role: 'menuitem', onclick: () => { close(); press(); } }, make('span', { class: 'files-icon', html: icon }), words)));
  menu.addEventListener('keydown', (event) => {
    const all = [...menu.children];
    const i = all.indexOf(document.activeElement);
    if (event.key === 'ArrowDown') all[(i + 1) % all.length].focus();
    else if (event.key === 'ArrowUp') all[(i + all.length - 1) % all.length].focus();
    else if (event.key === 'Escape' || event.key === 'Tab') close(event);
    else return;
    event.preventDefault();
    event.stopPropagation();
  });
  root.append(menu);
  // The desktop may be zoomed, so what is measured on the screen is turned back into the window's own pixels.
  const box = root.getBoundingClientRect();
  const zoom = box.width / root.offsetWidth || 1;
  const at = near.getBoundingClientRect();
  const x = (at.right - box.left) / zoom - menu.offsetWidth;
  let y = (at.bottom - box.top) / zoom + 2;
  if (y + menu.offsetHeight > root.clientHeight - 4) y = Math.max(4, (at.top - box.top) / zoom - menu.offsetHeight - 2);
  menu.style.left = `${Math.max(4, Math.min(x, root.clientWidth - menu.offsetWidth - 4))}px`;
  menu.style.top = `${y}px`;
  document.addEventListener('pointerdown', close, true);
  menu.firstElementChild.focus({ preventScroll: true });
}
