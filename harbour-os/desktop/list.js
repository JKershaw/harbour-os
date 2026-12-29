// The app list, and the command list that Ctrl+K makes of it. Page: desktop/dock.md.
import { h } from './dom.js';
import { icons } from './icons.js';
import { onHold } from './popup.js';

export const ORDER = ['files', 'store', 'settings', 'activity', 'assistant', 'welcome'];
const HOME = '/home/me';

export function createList(d) {
  const { os } = d;
  let panel = null, files = null, looked = 0;

  /**
   * The names of the files, looked up when somebody searches, those that begin with a dot among them. Harbour's own folder
   * is made afresh at every start and isn't somebody's. Packages and histories are very many, so they are looked through
   * after everything else and listed after it.
   */
  async function findFiles(again) {
    if (files && Date.now() - looked < 15000) return;
    looked = Date.now();
    const all = [], later = [];
    const many = new Set(['node_modules', '.git', '.npm']);
    for (const packaged of [false, true]) {
      const folders = packaged ? later.splice(0) : [HOME];
      for (let count = 0; folders.length && count < 5000;) {
        const some = folders.splice(0, 12);
        const lists = await Promise.all(some.map((path) => os.runtime.files.list(path).catch(() => [])));
        lists.forEach((list, index) => {
          for (const { name, folder } of list) {
            const path = `${some[index]}/${name}`;
            if (path === `${HOME}/.harbour-os`) continue;
            if (!folder) { all.push({ path, packaged }); count++; } else if (!packaged && many.has(name)) later.push(path); else folders.push(path);
          }
        });
        if (!panel) return;
      }
    }
    files = all;
    again();
  }

  function entries(text, find) {
    const wanted = text.toLowerCase().split(/\s+/).filter(Boolean);
    const fits = (...where) => { const all = where.join(' ').toLowerCase(); return wanted.every((word) => all.includes(word)); };
    const groups = [];
    // What is called what was typed comes before what only mentions it.
    const rank = ({ name }) => { const all = name.toLowerCase(); return all.startsWith(wanted[0]) ? 0 : all.includes(` ${wanted[0]}`) ? 1 : all.includes(wanted[0]) ? 2 : 3; };
    const group = (name, items) => {
      if (!items.length) return;
      if (wanted.length) { for (const item of items) item.rank = rank(item); items.sort((a, b) => a.rank - b.rank); }
      groups.push({ name, items });
    };
    if (text.startsWith('>')) {
      const command = text.slice(1).trim();
      group('', [{ icon: () => d.icons.screen(icons.command), name: command ? `Run ${command}` : 'Type a command to run', about: 'In a new terminal', mono: command && 'name', off: !command, press: () => d.act('run', { command }).then((answer) => answer.ok && d.goTo(answer.window)) }]);
      return groups;
    }
    const apps = os.records.all('apps').filter((app) => fits(app.name, app.about ?? '', app.id)).map((app) => ({
      icon: () => d.icons.icon(app.id), name: app.name, about: app.about || (app.id === 'terminal' ? 'A command line' : 'An app'), app: app.id, press: () => d.openApp(app.id),
    }));
    const place = (name) => { const at = ORDER.indexOf(name); return at < 0 ? ORDER.length : at; };
    const screens = [...d.screens].sort((a, b) => place(a[0]) - place(b[0])).filter(([name, screen]) => fits(name, screen.title, screen.about ?? '')).map(([name, screen]) => ({
      icon: () => d.icons.screen(screen.icon), name: screen.title, about: screen.about ?? '', press: () => d.openScreen(name),
    }));
    group('', [...apps, ...screens]);
    if (!find && !wanted.length) return groups;

    if (wanted.length) {
      group('Open windows', os.records.all('windows').filter((one) => fits(d.title(one.id))).map((one) => ({ icon: () => d.icons.screen(icons.window), name: d.title(one.id), about: 'Go to this window', press: () => d.goTo(one.id) })));
      group('Pages', d.pages.ports().filter(({ port, program }) => fits('port', String(port), 'localhost', d.nameOf(program))).map(({ port, program }) => ({ icon: () => d.icons.screen(icons.page), name: `localhost:${port}`, mono: 'name', about: `Served by ${d.nameOf(program)}`, press: () => d.act('open', { port }).then((answer) => answer.ok && d.goTo(answer.window)) })));
    }
    const commands = d.commands().filter((one) => fits(one.name, one.about ?? '', one.also ?? '')).map((one) => ({ icon: () => d.icons.screen(icons.command), ...one }));
    group(d.current() ? `With ${d.title(d.current())}` : '', commands.filter((one) => one.window));
    group('All windows', commands.filter((one) => !one.window));
    if (text.trim().length > 1 && files) {
      const last = (path) => path.slice(path.lastIndexOf('/') + 1);
      group('Files', files.filter(({ path }) => fits(path.slice(HOME.length + 1))).sort((a, b) => a.packaged - b.packaged || Number(!last(a.path).toLowerCase().includes(wanted[0])) - Number(!last(b.path).toLowerCase().includes(wanted[0])) || a.path.length - b.path.length).slice(0, 12)
        .map(({ path }) => ({ icon: () => d.icons.screen(icons.file), name: last(path), about: path, mono: 'about', press: () => d.act('open', { screen: 'files', about: path }).then((answer) => answer.ok && d.goTo(answer.window)) })));
    }
    return groups;
  }

  function open({ find = false } = {}) {
    if (panel) { panel.element.querySelector('input').focus(); return; }
    let at = 0, all = [];
    const field = h('input', { type: 'text', placeholder: find ? 'Find anything, or type > and a command' : 'Find an app', 'aria-label': 'Find', autocomplete: 'off', spellcheck: false, role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'desktop-list-items' });
    const list = h('div.desktop-list-items', { id: 'desktop-list-items', role: 'listbox', 'aria-label': 'What can be opened' });
    const mark = (to, scroll) => {
      all[at]?.element.setAttribute('aria-selected', 'false');
      at = Math.max(0, Math.min(all.length - 1, to));
      const now = all[at]?.element;
      if (!now) return;
      now.setAttribute('aria-selected', 'true');
      field.setAttribute('aria-activedescendant', now.id);
      if (scroll) now.scrollIntoView({ block: 'nearest' });
    };
    const press = (item) => { if (item.off) return; panel?.close({ keepFocus: true }); item.press(); };
    const draw = () => {
      all = [];
      const groups = entries(field.value, find);
      const ready = os.starting?.state?.()?.ready !== false;
      const parts = ready ? [] : [h('p.muted.desktop-list-note', {}, `${os.starting.state().stage || 'Getting ready'}. Things can be opened in a moment.`)];
      for (const { name, items } of groups) {
        if (name) parts.push(h('h3', {}, name));
        for (const item of items) {
          const element = h('button.desktop-entry', { role: 'option', id: `desktop-entry-${all.length}`, 'aria-selected': 'false', tabIndex: -1, disabled: !ready || item.off, onclick: () => press(item) },
            item.icon(), h('span', {}, h(`b${item.mono === 'name' ? '.mono' : ''}`, {}, item.name), item.about ? h(`small.muted${item.mono === 'about' ? '.mono' : ''}`, {}, item.about) : null));
          item.element = element;
          element.addEventListener('pointermove', (event) => { if (event.pointerType === 'mouse' && all[at] !== item) mark(all.indexOf(item)); });
          if (item.app) onHold(element, (point) => d.apps.menu(item.app, { ...point, below: true }));
          all.push(item);
          parts.push(element);
        }
      }
      if (!all.length) parts.push(h('p.muted.desktop-list-note', {}, 'Nothing here is called that. The Store has more apps.'));
      list.replaceChildren(...parts);
      mark(field.value.trim() && !field.value.startsWith('>') ? all.reduce((best, one, index) => (!one.off && one.rank < all[best].rank ? index : best), 0) : 0, true);
    };
    field.addEventListener('input', () => { draw(); list.scrollTop = 0; if (field.value.trim().length > 1 && !field.value.startsWith('>')) findFiles(draw); });
    field.addEventListener('keydown', (event) => {
      const by = { ArrowDown: 1, ArrowUp: -1, PageDown: 6, PageUp: -6 }[event.key];
      if (by) { event.preventDefault(); mark(at + by, true); }
      else if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); if (all[at] && !all[at].element.disabled) press(all[at]); }
      else if (event.key === 'ContextMenu' && all[at]?.app) { event.preventDefault(); const box = all[at].element.getBoundingClientRect(); d.apps.menu(all[at].app, { x: box.left + 40, y: box.bottom, below: true }); }
    });
    const element = h('div.desktop-list', { role: 'dialog', 'aria-label': find ? 'Find anything' : 'Apps' }, h('div.desktop-search', {}, h('span', { svg: icons.search }), field), list);
    draw();
    const end = os.records.on(({ kind }) => { if (kind === 'apps') { draw(); panel?.place(); } });
    const ready = os.starting?.on?.(() => { if (panel) draw(); });
    panel = d.popups.popup(element, { above: !d.compact, top: d.compact, anchor: d.dock.plus, focus: false, onClose: () => { panel = null; files = null; end?.(); ready?.(); d.dock.plus.setAttribute('aria-expanded', 'false'); } });
    d.dock.plus.setAttribute('aria-expanded', 'true');
    // On a phone the keyboard stays away until somebody touches the box.
    if (find || !(d.compact || d.coarse)) field.focus({ preventScroll: true });
  }

  return { open, toggle() { if (panel) panel.close(); else open(); }, get isOpen() { return Boolean(panel); } };
}
