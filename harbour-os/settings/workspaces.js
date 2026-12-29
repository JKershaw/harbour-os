// Built from canon/harbour-os/settings/workspaces.md. All that can be done with one is for the person alone.

import { el, painter, focus } from './dom.js';
import { size, when, contents, nameProblem, listed } from './words.js';

export function workspacesSection({ os, onEnd, why, tell }) {
  const { workspaces } = os.files;
  const list = el('ul', { class: 'settings-list' });
  const adding = el('div', { class: 'settings-new' });
  const problem = el('p', { class: 'settings-bad', role: 'alert', hidden: true });
  const paint = painter(list);
  let all = [];
  let open = null; // What is being done: `{ kind: 'rename' | 'delete' | 'opening', id }`
  let ended = false;
  let turn = 0;
  let timer;

  const say = (text) => {
    problem.textContent = text;
    problem.hidden = !text;
  };
  const nameOfApp = (id) => os.records.get('apps', id)?.name ?? id;
  /** What the list says of one. What Files doesn't tell is left out. */
  const meta = (one) => {
    const parts = [Number.isFinite(one.bytes) ? size(one.bytes) : null];
    if (one.open === 'here') parts.push('open here');
    else if (one.open === 'elsewhere') parts.push('open in another tab');
    else {
      parts.push('not open');
      if (one.opened && when(one.opened)) parts.push(`last open ${when(one.opened)}`);
    }
    if (one.saved !== undefined) parts.push(when(one.saved || null) ? `last saved ${when(one.saved)}` : 'never saved');
    if (typeof one.whole === 'boolean') parts.push(one.whole ? 'everything saved' : 'not everything saved');
    return parts.filter(Boolean).join(' · ');
  };
  const running = (one) => {
    if (!Array.isArray(one.running)) return null;
    return one.running.length ? `Running ${one.open ? 'now' : 'then'}: ${listed(one.running)}.` : `Nothing was running${one.open ? '' : ' then'}.`;
  };
  const button = (text, label, onclick, props = {}) => el('button', { type: 'button', 'data-person': true, 'aria-label': label, 'data-focus': label, onclick, ...props }, text);

  async function refresh() {
    const mine = ++turn;
    try {
      const found = await workspaces.list();
      if (ended || mine !== turn) return;
      all = found;
      show();
    } catch (error) {
      say(why(error));
    }
  }

  function show() {
    paint([all.map((one) => [one.id, one.name, one.open, meta(one), running(one), contents(one, nameOfApp)]), open?.kind, open?.id], () => all.map(rowOf));
  }

  function set(next, then) {
    open = next;
    say('');
    show();
    if (then) focus(list, then);
  }

  function rowOf(one) {
    const doing = open?.id === one.id ? open.kind : null;
    const here = one.open === 'here';
    const row = el('li', { class: `settings-row settings-workspace${here ? ' settings-here' : ''}`, 'data-workspace': one.id });
    if (doing === 'rename') {
      row.append(nameForm({
        name: open.draft ?? one.name,
        label: `New name for ${one.name}`,
        action: 'Rename',
        own: one.id,
        typed: (value) => { open.draft = value; },
        cancel: () => set(null, `Rename ${one.name}`),
        done: async (name) => {
          if (name !== one.name) {
            await workspaces.rename(one.id, name);
            tell(`${one.name} is now called ${name}.`);
          }
          open = null;
          await refresh();
          focus(list, `Rename ${name}`);
        },
      }));
      return row;
    }
    row.append(el('div', { class: 'settings-about' },
      el('strong', {}, one.name, here ? el('span', { class: 'settings-badge' }, 'This one') : null),
      el('span', { class: 'muted' }, meta(one)),
      running(one) ? el('span', { class: 'muted' }, running(one)) : null));
    if (doing === 'delete') {
      const inside = contents(one, nameOfApp);
      row.append(el('div', { class: 'settings-confirm' },
        el('p', {}, `Delete “${one.name}”? ${inside ? `It has ${inside}. ` : ''}Its files, apps and the keys given to its apps are gone for good.`),
        el('div', { class: 'settings-buttons' },
          button('Delete it', `Delete it: ${one.name}`, () => remove(one), { class: 'settings-danger' }),
          button('Keep it', `Keep it: ${one.name}`, () => set(null, `Delete ${one.name}`)))));
      return row;
    }
    row.append(el('div', { class: 'settings-buttons' },
      here ? null : doing === 'opening'
        ? el('span', { class: 'muted' }, 'Opening…')
        : button('Open', `Open ${one.name}`, () => go(one)),
      typeof workspaces.duplicate === 'function'
        ? button('Duplicate', `Duplicate ${one.name}`, () => duplicate(one), { disabled: open?.kind === 'copying' })
        : null,
      button('Rename', `Rename ${one.name}`, () => set({ kind: 'rename', id: one.id }, 'name')),
      one.open ? null : button('Delete', `Delete ${one.name}`, () => set({ kind: 'delete', id: one.id }, `Keep it: ${one.name}`))));
    return row;
  }

  async function go(one) {
    set({ kind: 'opening', id: one.id });
    try {
      await workspaces.open(one.id);
    } catch (error) {
      say(why(error));
    }
    open = null;
    refresh();
  }

  async function duplicate(one) {
    set({ kind: 'copying', id: one.id });
    let wrong = '';
    try {
      await workspaces.duplicate(one.id);
    } catch (error) {
      wrong = why(error);
    }
    open = null;
    await refresh();
    show();
    say(wrong);
    if (!wrong) tell(`${one.name} duplicated.`);
  }

  async function remove(one) {
    open = null;
    try {
      await workspaces.remove(one.id);
      await os.permissions.secrets.drop(one.id);
      tell(`${one.name} deleted.`);
    } catch (error) {
      say(why(error));
    }
    refresh();
  }

  function nameForm({ name, label, action, own, typed, cancel, done }) {
    const note = el('p', { class: 'settings-bad', role: 'alert', hidden: true });
    const field = el('input', { type: 'text', value: name, maxlength: '60', 'data-person': true, 'data-focus': 'name', 'aria-label': label, placeholder: 'Name', autocomplete: 'off', oninput: () => { typed?.(field.value); note.hidden = true; } });
    const submit = el('button', { type: 'submit', class: 'primary', 'data-person': true }, action);
    return el('form', {
      class: 'settings-form settings-naming',
      onkeydown: (event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          cancel();
        }
      },
      onsubmit: async (event) => {
        event.preventDefault();
        let wrong = nameProblem(field.value, all, own);
        if (!wrong) {
          submit.disabled = true;
          try {
            await done(field.value.trim());
          } catch (error) {
            wrong = why(error);
          }
          submit.disabled = false;
        }
        note.textContent = wrong;
        note.hidden = !wrong;
      },
    }, field, submit, el('button', { type: 'button', 'data-person': true, 'aria-label': `Cancel: ${label}`, onclick: cancel }, 'Cancel'), note);
  }

  function newButton() {
    const start = el('button', {
      type: 'button',
      'data-person': true,
      onclick: () => {
        adding.replaceChildren(nameForm({
          name: '',
          label: 'Name of the new workspace',
          action: 'Create and open',
          cancel: () => {
            newButton();
            adding.firstChild.focus();
          },
          done: async (name) => {
            await workspaces.make(name);
            newButton();
            refresh();
          },
        }));
        adding.querySelector('input').focus();
      },
    }, 'New workspace…');
    adding.replaceChildren(start);
  }
  newButton();

  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(refresh, 400);
  };
  onEnd(() => {
    ended = true;
    clearTimeout(timer);
  });
  onEnd(os.files.on(later));
  refresh();
  return el('div', { 'data-person': true },
    el('p', { class: 'muted' }, 'Each one is a computer of its own, with its own files and apps.'),
    list, problem, adding);
}
