// Built from canon/harbour-os/files.md ("The Files screen"). The tree: folders first, opened one by one,
// and looked at again whenever something changes.

import { HOME, SYSTEM, BIN, folderOf, inOrder, isIn, join, nameOf, short } from '../paths.js';
import { icons } from './icons.js';
import { make } from './make.js';

/**
 * @param {{ disk, open: string[], press: (path: string, folder: boolean) => void, menu: (path: string, folder: boolean, at: Element) => void,
 *   waiting?: () => string[], fetch?: (project: string, button: HTMLButtonElement) => void, dots?: boolean, rememberDots: (dots: boolean) => void, dirty: () => string[], remember: (open: string[]) => void }} needs
 */
export function createTree({ disk, open: before, press, menu, dirty, remember, dots = false, rememberDots, pressedDots = () => {}, waiting = () => [], fetch }) {
  const element = make('div', { class: 'files-tree', role: 'tree', 'aria-label': 'Files' });
  const open = new Set(before);
  const lists = new Map();
  const rows = new Map();
  let nodes = [];
  let chosen = null;
  let focused = null;
  let looking = null;
  let again = false;
  let ended = false;

  // What begins with a dot is there for programs, and is shown when somebody asks for it.
  const dotsLine = make('button', { type: 'button', class: 'files-dots muted', onclick: () => { turnDots(!dots); dotsLine.focus(); pressedDots(dots); } });
  let dotted = 0;
  function turnDots(yes) {
    if (dots === yes) return;
    dots = yes;
    rememberDots(yes);
    draw();
  }
  const isDotted = (path) => path.slice(HOME.length).includes('/.');

  // At a folder of somebody's own whose packages weren't saved.
  const notes = new Map();
  function note(project) {
    // With several of these, each button says which packages it fetches.
    const button = make('button', { type: 'button', 'aria-label': `Fetch them: the packages of ${short(project)}`, onclick: () => fetch(project, button) }, 'Fetch them');
    const element = make('div', { class: 'files-unfetched muted' }, make('span', {}, project === HOME ? 'The packages of Home weren\'t saved.' : 'Its packages weren\'t saved.'), button);
    element.dataset.of = project;
    return element;
  }
  function drawNotes() {
    const projects = new Set(waiting());
    for (const [project, one] of notes) if (!projects.has(project)) { one.remove(); notes.delete(project); }
    for (const project of projects) {
      const row = project === HOME ? null : rowOf(project);
      if (project !== HOME && !row) { notes.get(project)?.remove(); continue; }
      let one = notes.get(project);
      if (!one) notes.set(project, one = note(project));
      if (row) { one.style.setProperty('--files-level', row.getAttribute('aria-level')); if (row.nextElementSibling !== one) row.after(one); }
      else if (element.firstElementChild !== one) element.prepend(one);
    }
  }

  function plan() {
    const out = [];
    dotted = 0;
    const walk = (folder, level) => {
      for (const item of lists.get(folder) ?? []) {
        const path = join(folder, item.name);
        if (path === BIN) continue; // it has a place of its own, below the tree
        if (item.name.startsWith('.')) { dotted += 1; if (!dots) continue; }
        out.push({ path, name: item.name, folder: item.folder, level, open: item.folder && open.has(path) });
        if (item.folder && open.has(path)) walk(path, level + 1);
      }
    };
    walk(HOME, 1);
    return out;
  }

  function row(node) {
    const name = make('button', { type: 'button', class: 'files-name', tabindex: '-1' },
      make('span', { class: 'files-arrow', html: node.folder ? icons.arrow : '' }), make('span', { class: 'files-icon', html: node.folder ? icons.folder : icons.file }), make('span', { class: 'files-label' }, node.name), make('span', { class: 'files-dot' }));
    const more = make('button', { type: 'button', class: 'files-more', tabindex: '-1', html: icons.more, 'aria-label': `More for ${node.name}`, title: 'More' });
    const found = make('div', { class: 'files-row', role: 'treeitem', draggable: isIn(node.path, SYSTEM) ? 'false' : 'true' }, name, more);
    found.dataset.path = node.path;
    if (node.path === SYSTEM) { found.classList.add('files-system'); name.title = 'The system\'s own commands. Made afresh at every start, and never saved'; }
    name.addEventListener('click', () => choose(node.path, node.folder));
    more.addEventListener('click', () => menu(node.path, node.folder, more));
    found.addEventListener('contextmenu', (event) => { event.preventDefault(); menu(node.path, node.folder, more); });
    return found;
  }

  function draw() {
    if (ended) return;
    nodes = plan();
    const changed = new Set(dirty());
    const keep = new Set();
    const order = nodes.map((node) => {
      const key = `${node.path}\n${node.folder}`;
      keep.add(key);
      let one = rows.get(key);
      if (!one) rows.set(key, one = row(node));
      one.style.setProperty('--files-level', node.level);
      one.setAttribute('aria-level', node.level);
      if (node.folder) one.setAttribute('aria-expanded', String(node.open));
      one.setAttribute('aria-selected', String(node.path === chosen));
      const typed = changed.has(node.path);
      one.classList.toggle('files-typed', typed);
      one.querySelector('.files-dot').textContent = typed ? '(not saved)' : '';
      // Two of one name in different folders say which folder, so that no two buttons are called the same.
      const twice = nodes.some((other) => other.name === node.name && other.path !== node.path);
      const words = twice ? `${node.name} in ${short(folderOf(node.path))}` : node.name;
      if (twice) one.firstElementChild.setAttribute('aria-label', typed ? `${words} (not saved)` : words);
      else one.firstElementChild.removeAttribute('aria-label');
      one.lastElementChild.setAttribute('aria-label', `More for ${words}`);
      return one;
    });
    const hadFocus = element.contains(document.activeElement);
    for (const [key, one] of rows) if (!keep.has(key)) { one.remove(); rows.delete(key); }
    order.forEach((one, i) => { if (element.children[i] !== one) element.insertBefore(one, element.children[i] ?? null); });
    if (!nodes.some((node) => node.path === focused)) focused = nodes.find((node) => node.path === chosen)?.path ?? nodes[0]?.path ?? null;
    for (const [i, one] of order.entries()) one.firstElementChild.tabIndex = nodes[i].path === focused ? 0 : -1;
    drawNotes();
    if (hadFocus && !element.contains(document.activeElement)) focus(focused);
    let empty = element.querySelector('.files-nothing');
    if (!nodes.length && lists.has(HOME)) { if (!empty) element.append(make('p', { class: 'files-nothing muted' }, 'There is nothing here yet. Make a file, or drop some in.')); } else empty?.remove();
    dotsLine.textContent = `${dots ? 'Hide' : 'Show'} ${dotted} hidden ${dotted === 1 ? 'thing' : 'things'}, there for programs`;
    if (!dotted) dotsLine.remove(); else if (element.lastElementChild !== dotsLine) element.append(dotsLine);
  }

  const rowOf = (path) => [...element.children].find((one) => one.dataset.path === path);
  function focus(path) {
    if (!path) return;
    focused = path;
    for (const one of element.querySelectorAll('.files-name')) one.tabIndex = one.parentElement.dataset.path === path ? 0 : -1;
    rowOf(path)?.firstElementChild.focus();
  }

  /** Looks at every open folder again. */
  function refresh() {
    if (looking) { again = true; return looking; }
    looking = (async () => {
      do {
        again = false;
        const seen = new Map();
        const look = async (folder) => {
          let items;
          try { items = await disk.list(folder); } catch { if (folder !== HOME) open.delete(folder); return; }
          seen.set(folder, inOrder(items));
          await Promise.all(items.filter((one) => one.folder && open.has(join(folder, one.name))).map((one) => look(join(folder, one.name))));
        };
        await look(HOME);
        if (seen.has(HOME)) { lists.clear(); for (const [key, value] of seen) lists.set(key, value); }
        draw();
      } while (again && !ended);
    })().finally(() => { looking = null; });
    return looking;
  }

  async function turn(path, yes) {
    if (yes) open.add(path); else open.delete(path);
    remember([...open]);
    if (yes) {
      try { lists.set(path, inOrder(await disk.list(path))); } catch { open.delete(path); }
      // What was open inside it is looked at too.
      if ([...open].some((one) => one !== path && isIn(one, path))) await refresh();
    }
    draw();
  }

  async function choose(path, folder) {
    chosen = path;
    focused = path;
    const opened = folder && !open.has(path);
    if (folder) await turn(path, opened); else draw();
    press(path, folder, opened);
  }

  element.addEventListener('keydown', (event) => {
    const path = event.target.closest('.files-row')?.dataset.path;
    const i = nodes.findIndex((node) => node.path === path);
    if (i < 0 || event.ctrlKey || event.metaKey || event.altKey) return;
    const node = nodes[i];
    const go = (to) => { if (nodes[to]) focus(nodes[to].path); };
    if (event.key === 'ArrowDown') go(i + 1);
    else if (event.key === 'ArrowUp') go(i - 1);
    else if (event.key === 'Home') go(0);
    else if (event.key === 'End') go(nodes.length - 1);
    else if (event.key === 'ArrowRight') { if (node.folder && !node.open) turn(path, true); else if (node.folder) go(i + 1); else event.target.closest('.files-row').lastElementChild.focus(); }
    else if (event.key === 'ArrowLeft') { if (event.target.classList.contains('files-more')) focus(path); else if (node.open) turn(path, false); else focus(nodes.find((one) => one.path === folderOf(path))?.path); }
    else if (event.key === 'F2') menu(path, node.folder, null, 'rename');
    else if (event.key === 'Delete') menu(path, node.folder, null, 'delete');
    else if (event.key === 'ContextMenu') menu(path, node.folder, event.target.closest('.files-row').lastElementChild);
    else if (event.key.length === 1 && event.key !== ' ') {
      const start = event.key.toLowerCase();
      const next = [...nodes.slice(i + 1), ...nodes.slice(0, i + 1)].find((one) => one.name.toLowerCase().startsWith(start));
      if (next) focus(next.path);
    } else return;
    event.preventDefault();
  });

  return {
    element, refresh, draw, focus,
    /** Opens the folders on the way to something and marks it. */
    async show(path, { folder = false } = {}) {
      for (let at = folder ? path : folderOf(path); at !== HOME && isIn(at, HOME); at = folderOf(at)) open.add(at);
      remember([...open]);
      chosen = path;
      focused = path;
      if (isDotted(path)) turnDots(true);
      await refresh();
      rowOf(path)?.scrollIntoView({ block: 'nearest' });
    },
    mark(path) { chosen = path; draw(); },
    moved(from, to) {
      for (const path of [...open]) if (isIn(path, from)) { open.delete(path); open.add(to + path.slice(from.length)); }
      if (chosen && isIn(chosen, from)) chosen = to + chosen.slice(from.length);
      if (isDotted(to)) turnDots(true);
      remember([...open]);
    },
    get chosen() { return chosen; },
    get dots() { return dots; },
    isFolder: (path) => path === HOME || (lists.get(folderOf(path)) ?? []).some((one) => one.folder && one.name === nameOf(path)),
    end() { ended = true; },
  };
}
