// Built from canon/harbour-os/files.md ("The Files screen"). The tree at the left, one file at the right,
// and in a narrow window one of the two at a time.

import { BIN, HOME, SYSTEM, badName, folderOf, freeName, inOrder, isIn, join, nameOf, short } from '../paths.js';
import { createZip } from '../zip.js';
import { asText } from '../kinds.js';
import { hand, pack } from '../carry.js';
import { createAsker, showMenu } from './ask.js';
import { dropped } from './upload.js';
import { createTree } from './tree.js';
import { createViewer } from './viewer.js';
import { icons } from './icons.js';
import { make, tool } from './make.js';

const PERSON = { by: 'person' };
/** What is dragged from the tree, to be moved. */
const ROW = 'application/x-harbour-path';

/** Draws the screen into an element, and gives a function that ends it. */
export function drawFiles(host, about, { os, disk, bin, drafts, worked, over, files, appIn }) {
  const kept = { path: null, from: null, open: [], ...os.records.value('files') };
  const remember = (more) => { Object.assign(kept, more); os.records.setValue('files', { ...kept }); };
  const isPhone = matchMedia('(max-width: 599.98px), (max-height: 449.98px)').matches;
  let ended = false;
  let inBin = false;

  const root = make('div', { class: 'files-screen' });
  const asker = createAsker(root);
  const message = make('div', { class: 'files-message' });
  // The line that screen readers hear. It is always there, because one that only appears may go unheard.
  const line = make('p', { class: 'files-heard', role: 'status' });
  let telling = null;
  const heard = (text) => {
    clearTimeout(telling);
    line.textContent = ''; // so that the same words are heard again
    telling = setTimeout(() => { line.textContent = text; }, 60);
  };
  let quiet = null;
  const say = (text, bad = false, button = null) => {
    clearTimeout(quiet);
    message.replaceChildren(make('p', {}, text));
    if (button) message.append(make('button', { type: 'button', onclick: () => { hush(); button.press(); } }, button.text));
    message.append(tool(icons.close, 'Close this message', () => hush(), { class: 'files-quiet files-only' }));
    message.classList.toggle('files-failed', bad);
    message.hidden = false;
    heard(text);
    if (!bad) quiet = setTimeout(hush, 8000);
  };
  const hush = () => { message.hidden = true; };
  hush();
  /** Runs something, and says so if it fails. */
  const trying = async (fn) => { try { return await fn(); } catch (error) { if (!ended) say(error.message, true); return undefined; } };
  /** An action, straight from the click, as Controls wants it. */
  const act = async (name, input) => {
    const answer = await os.controls.do(name, input, PERSON);
    if (!answer.ok) throw Object.assign(new Error(answer.message), answer);
    return answer;
  };

  const tree = createTree({
    disk,
    waiting: () => files.state().waits.filter((one) => !one.app && one.folder.endsWith('/node_modules')).map((one) => folderOf(one.folder)),
    fetch: (project, button) => trying(async () => {
      button.disabled = true;
      heard(`Fetching the packages of ${short(project)}`);
      try {
        await files.fetchAgain(`${project}/node_modules`, (text) => { button.textContent = text; });
        heard(`The packages of ${short(project)} are there`);
      }
      finally { button.disabled = false; button.textContent = 'Fetch them'; }
    }),
    open: kept.open.filter((path) => typeof path === 'string'),
    press: (path, folder, opened) => {
      if (folder) heard(`${nameOf(path)} ${opened ? 'opened' : 'closed'}`);
      else openFile(path).then((done) => { if (done) heard(`${nameOf(path)} opened`); });
    },
    menu: async (path, folder, near, now) => {
      if (now === 'rename') rename(path);
      else if (now === 'delete') remove(path);
      else {
        const project = folder && await disk.kind(`${path}/package.json`).catch(() => null) === 'file';
        if (ended) return;
        showMenu(root, near, [
        ...(folder ? [[icons.newFile, 'New file', () => newFile(path)], [icons.newFolder, 'New folder', () => newFolder(path)]] : []),
        ...(isIn(path, SYSTEM) ? [] : [[icons.upload, 'Copy here', () => pick(folder ? path : folderOf(path))], [icons.file, 'Open in an app…', () => openIn(path)]]),
        ...(!isIn(path, SYSTEM) && (folder ? project : /\.(tgz|html?|jsx|tsx)$/i.test(path)) ? [[icons.newFolder, 'Install as an app', () => trying(() => act('install', { source: `file:${path}` }))]] : []),
        [icons.download, folder ? 'Download as .zip' : 'Download', () => download(path, folder)],
        ...(path === SYSTEM ? [] : [[icons.rename, 'Rename', () => rename(path)], [icons.folder, 'Move to…', () => moveTo(path)], [icons.remove, 'Delete', () => remove(path)]]),
        ]);
      }
    },
    dirty: () => drafts.paths(),
    remember: (open) => remember({ open }),
    dots: kept.dots === true,
    rememberDots: (dots) => remember({ dots }),
    pressedDots: (dots) => heard(dots ? 'Hidden things shown' : 'Hidden things not shown'),
  });

  const viewer = createViewer({
    disk, bin, drafts, say, heard,
    save: (path, text, base) => { over.set(path, base); return act('write_file', { path, text }).finally(() => over.delete(path)); },
    act: (what, path) => ({ download, rename, delete: remove })[what](path, false),
    menu: (near, items) => showMenu(root, near, items),
    back: () => { toTree(); tree.focus(tree.chosen); },
    wrap: kept.wrap ?? isPhone,
    remember: (wrap) => remember({ wrap }),
  });

  /** On a phone the tree and the file take turns. */
  const toTree = () => { root.classList.remove('files-reading'); heard('Back to the files'); };

  /** Where something new goes: the folder that is marked, or that of the marked file. */
  const target = () => {
    const path = tree.chosen;
    if (!path || isIn(path, SYSTEM)) return HOME;
    return tree.isFolder(path) ? path : folderOf(path);
  };
  const names = async (folder) => new Set((await disk.list(folder)).map((one) => one.name));

  const picker = make('input', { type: 'file', multiple: true, hidden: true, 'aria-hidden': 'true', tabindex: '-1' });
  let pickedFor = HOME;
  picker.addEventListener('change', () => { const list = [...picker.files].map((file) => ({ path: file.name, file })); picker.value = ''; trying(() => upload(pickedFor, list)); });
  const pick = (folder) => { pickedFor = folder; picker.click(); };

  const binButton = make('button', { type: 'button', class: 'files-bin', onclick: () => showBin().then(() => heard('Bin opened')) }, make('span', { class: 'files-icon', html: icons.remove }), make('span', { class: 'files-label' }, 'Bin'), make('span', { class: 'files-count muted' }));
  const side = make('div', { class: 'files-side' },
    make('div', { class: 'files-tools' },
      tool(icons.newFile, 'New file', () => newFile(target())),
      tool(icons.newFolder, 'New folder', () => newFolder(target())),
      tool(icons.upload, 'Upload', () => pick(target())), picker),
    tree.element, binButton);
  const start = make('div', { class: 'files-start' }, make('span', { class: 'files-big', html: icons.folder }), make('p', {}, 'Choose a file to read or change it.'), make('p', { class: 'muted' }, 'You can drag files and folders in from your computer.'));
  const binPane = make('div', { class: 'files-main files-binned' });
  root.append(side, start, viewer.element, binPane, message, line);
  host.append(root);

  /** Shows one of: nothing, a file, the bin. */
  function pane(which) {
    inBin = which === 'bin';
    start.hidden = which !== 'start';
    viewer.element.hidden = which !== 'file';
    binPane.hidden = which !== 'bin';
    root.classList.toggle('files-reading', which !== 'start');
    binButton.setAttribute('aria-pressed', String(inBin));
  }
  pane('start');

  async function openFile(path) {
    pane('file');
    try {
      await viewer.open(path);
      if (!ended) remember({ path });
      return true;
    } catch (error) {
      if (ended) return;
      pane('start');
      if (error.folder) await tree.show(path, { folder: true });
      else say(error.message, true);
    }
  }

  const nameCheck = (folder, but) => (name) => {
    const bad = badName(name);
    if (bad) return bad;
    return name !== but && siblings.has(name) ? `There is already something called "${name}" in ${short(folder)}.` : '';
  };
  let siblings = new Set();

  async function openIn(path) {
    const apps = os.records.all('apps').filter((app) => app.id !== 'terminal');
    if (!apps.length) return say('There is no app to open it in. The Store has some.', true);
    const app = await asker.choice({ title: `Open ${nameOf(path)} in an app`, text: 'The app is started with its path.', choices: apps.map((one) => ({ text: one.name, value: one.id })) });
    if (app && !ended) await trying(() => act('open', { app, args: [path] }));
  }

  async function newFile(folder) {
    siblings = await trying(() => names(folder)) ?? new Set();
    const path = await trying(() => asker.name({ title: `New file in ${short(folder)}`, button: 'Make it', check: nameCheck(folder), then: (name) => {
      const made = join(folder, name);
      over.set(made, null);
      return act('write_file', { path: made, text: '' }).then(() => made);
    } }));
    if (!path || ended) return;
    await tree.show(path);
    await openFile(path);
    heard(`${nameOf(path)} made and opened`);
    viewer.element.querySelector('textarea')?.focus({ preventScroll: true });
  }

  async function newFolder(folder) {
    siblings = await trying(() => names(folder)) ?? new Set();
    const path = await trying(() => asker.name({ title: `New folder in ${short(folder)}`, button: 'Make it', check: nameCheck(folder), then: (name) => disk.makeFolder(join(folder, name)).then(() => join(folder, name)) }));
    if (!path || ended) return;
    worked();
    heard(`Folder ${nameOf(path)} made`);
    await tree.show(path, { folder: true });
  }

  async function rename(path) {
    const folder = folderOf(path);
    siblings = await trying(() => names(folder)) ?? new Set();
    const to = await trying(() => asker.name({ title: `Rename ${nameOf(path)}`, value: nameOf(path), button: 'Rename', check: nameCheck(folder, nameOf(path)), then: (name) => {
      const next = join(folder, name);
      return next === path ? null : disk.rename(path, next).then(() => next);
    } }));
    if (!to) return;
    worked();
    drafts.move(path, to);
    if (ended) return;
    heard(`${nameOf(path)} is now ${nameOf(to)}`);
    tree.moved(path, to);
    if (viewer.path && isIn(viewer.path, path)) { viewer.renamed(to + viewer.path.slice(path.length)); remember({ path: viewer.path }); }
    await tree.refresh();
  }

  /** Why this can't be moved, or nothing. */
  function stays(path) {
    if (path === HOME || isIn(path, SYSTEM) || isIn(path, BIN)) return `${short(path)} stays where it is.`;
    const app = appIn(path);
    if (app?.fixed) return `${app.name} belongs to Harbour OS and can't be moved.`;
    if (app?.all) return 'This folder holds all your apps, so it can\'t be moved.';
    return app ? `This is the folder of the app ${app.name}. It would stop working anywhere else.` : '';
  }

  /** The folders that something can be moved to, as in the tree. */
  async function foldersFor(path) {
    const found = [{ value: HOME, level: 0 }];
    const walk = async (folder, level) => {
      for (const one of inOrder(await disk.list(folder).catch(() => []))) {
        const at = join(folder, one.name);
        if (!one.folder || found.length >= 2000 || at === SYSTEM || at === BIN || (one.name.startsWith('.') && !tree.dots) || isIn(at, path)) continue;
        found.push({ value: at, level });
        // What is inside these is there for programs, and is far too much to choose from.
        if (one.name !== 'node_modules' && one.name !== '.git' && level < 24) await walk(at, level + 1);
      }
    };
    await walk(HOME, 1);
    return found.filter((one) => one.value !== folderOf(path)).map((one) => ({ ...one, text: one.value === HOME ? 'Home' : nameOf(one.value), label: `Move into ${short(one.value)}` }));
  }

  async function moveTo(path) {
    if (stays(path)) return say(stays(path), true);
    const folders = await trying(() => foldersFor(path));
    if (ended || !folders) return;
    if (!folders.length) return say('There is no other folder to move it to. Make one first.', true);
    const folder = await asker.folders({ title: `Move ${nameOf(path)} to…`, folders });
    if (folder && !ended) await move(path, folder);
  }

  async function move(path, folder) {
    if (folderOf(path) === folder) return;
    if (stays(path)) return say(stays(path), true);
    if (isIn(folder, path)) return say(`${nameOf(path)} can't be moved into itself.`, true);
    if (isIn(folder, SYSTEM)) return say('Nothing can be kept there. It is made afresh at every start.', true);
    await trying(async () => {
      const taken = await names(folder);
      let name = nameOf(path);
      if (taken.has(name)) {
        // What holds the thing that is moved, or an app, can't make room for it.
        const there = join(folder, name);
        const replaceable = !isIn(path, there) && !appIn(there);
        const answer = await asker.choice({ title: `${name} is there already`, text: `It is in ${short(folder)}.${replaceable ? ' If you replace it, the old one goes to the bin.' : ''}`,
          choices: [...(replaceable ? [{ text: 'Replace', value: 'replace', main: true }] : []), { text: 'Keep both', value: 'both', main: !replaceable }] });
        if (!answer || ended) return;
        if (answer === 'replace') await bin.put(there);
        else name = freeName(name, taken);
      }
      const to = join(folder, name);
      await disk.rename(path, to);
      worked();
      drafts.move(path, to);
      if (ended) return;
      tree.moved(path, to);
      if (viewer.path && isIn(viewer.path, path)) { viewer.renamed(to + viewer.path.slice(path.length)); remember({ path: viewer.path }); }
      await tree.show(to);
      say(name === nameOf(path) ? `${name} is now in ${short(folder)}.` : `${nameOf(path)} is now in ${short(folder)}, as ${name}.`);
      await refresh();
    });
  }

  async function remove(path) {
    // An app goes with its folder, so the question is the one before uninstalling. What it leaves shows by itself.
    const app = appIn(path);
    if (app?.fixed) return say(`${app.name} belongs to Harbour OS and can't be deleted.`, true);
    if (app?.all) return say('This folder holds all your apps. Uninstall those you don\'t want, one by one.', true);
    if (app) {
      const row = [...tree.element.querySelectorAll('[data-path]')].find((one) => one.dataset.path === path) ?? tree.element;
      const box = row.getBoundingClientRect();
      os.desktop.askUninstall(app.id, { x: box.left + 24, y: box.bottom, below: true });
      return;
    }
    const done = await trying(() => act('delete_file', { path }));
    if (!done || ended) return;
    if (viewer.path && isIn(viewer.path, path)) { viewer.clear(); pane('start'); remember({ path: null }); }
    say(`${nameOf(path)} is in the bin.`, false, { text: 'Put it back', press: () => trying(async () => {
      const last = (await bin.list()).find((one) => one.path === path);
      if (last) await restore(last.id);
    }) });
    await refresh();
  }

  async function restore(id) {
    const path = await bin.back(id);
    worked();
    if (ended) return;
    await tree.show(path);
    say(`${short(path)} is back.`);
    await refresh();
  }

  async function download(path, folder) {
    await trying(async () => {
      const given = (blob, name) => { hand(blob, name); os.desktop.notice?.({ text: `Handed \`${name}\` to this device` }); };
      if (!folder) {
        const bytes = await disk.read(path);
        const name = nameOf(path);
        // A phone opens nothing whose name has no ending.
        given(new Blob([bytes]), !/.\.[^.]+$/.test(name) && asText(bytes) !== null ? `${name}.txt` : name);
        return;
      }
      const zip = createZip();
      await pack(os, disk, zip, path, `${nameOf(path)}/`, (stage) => say(stage));
      given(zip.end(), `${nameOf(path)}.zip`);
      hush();
    });
  }

  /** @param {{ path: string, file?: File }[]} list */
  async function upload(folder, list) {
    if (!list.length) return;
    const taken = await names(folder);
    const tops = new Set(list.map((one) => one.path.split('/')[0]));
    const twice = [...tops].filter((name) => taken.has(name));
    const renamed = new Map();
    if (twice.length) {
      const one = twice.length === 1;
      const answer = await asker.choice({ title: one ? `${twice[0]} is there already` : `${twice.length} of these are there already`, text: `${one ? 'It is' : `${twice.slice(0, 5).join(', ')}${twice.length > 5 ? ' and others are' : ' are'}`} in ${short(folder)}. If you replace ${one ? 'it, the old one goes' : 'them, the old ones go'} to the bin.`,
        choices: [{ text: 'Replace', value: 'replace', main: true }, { text: 'Keep both', value: 'both' }] });
      if (!answer) return;
      for (const name of twice) {
        if (answer === 'replace') await bin.put(join(folder, name));
        else { const free = freeName(name, new Set([...taken, ...tops, ...renamed.values()])); renamed.set(name, free); }
      }
    }
    const count = list.filter((one) => one.file).length;
    let done = 0;
    for (const { path, file } of list) {
      const [top, ...rest] = path.split('/');
      const to = join(folder, [renamed.get(top) ?? top, ...rest].join('/'));
      if (file) { if (count > 1) say(`Uploading ${++done} of ${count} files`); await disk.write(to, new Uint8Array(await file.arrayBuffer())); } else await disk.makeFolder(to);
    }
    worked();
    if (ended) return;
    const top = [...tops][0];
    const first = join(folder, renamed.get(top) ?? top);
    await tree.show(first);
    say(count === 1 ? `${nameOf(first)} is in ${short(folder)}.` : `${count} files are in ${short(folder)}.`);
    if (count === 1 && list.length === 1) await openFile(first);
  }

  async function showBin() { pane('bin'); tree.mark(null); await drawBin(); }

  let binned = '';
  async function drawBin(items) {
    const list = items ?? await bin.list();
    const text = JSON.stringify(list);
    if (text === binned && binPane.childElementCount) return;
    binned = text;
    const day = (at) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
    // No two buttons have one name: with two of a name, each says where it was, and which of them it is.
    const named = new Map();
    const called = new Map(list.map((one) => {
      const twice = list.filter((other) => nameOf(other.path) === nameOf(one.path)).length > 1;
      const words = twice ? short(one.path) : nameOf(one.path);
      named.set(words, (named.get(words) ?? 0) + 1);
      return [one.id, named.get(words) > 1 ? `${words} (${named.get(words)})` : words];
    }));
    binPane.replaceChildren(
      make('div', { class: 'files-head' }, tool(icons.back, 'Back to the files', toTree, { class: 'files-quiet files-back' }), make('h2', { class: 'files-path' }, 'Bin'),
        make('div', { class: 'files-buttons' }, list.length ? make('button', { type: 'button', onclick: () => trying(async () => {
          const yes = await asker.choice({ title: 'Empty the bin?', text: `${list.length === 1 ? `${nameOf(list[0].path)} is` : `${list.length} things are`} deleted for good.`, choices: [{ text: 'Empty it', value: 'yes', main: true }] });
          if (yes) { await bin.empty(); worked(); await refresh(); heard('The bin is empty'); }
        }) }, 'Empty the bin') : null)),
      make('div', { class: 'files-body' }, make('p', { class: 'files-note muted' }, list.length ? 'What is in here is deleted for good after 30 days.' : 'The bin is empty. What you delete stays here for 30 days.'),
        make('ul', { class: 'files-list' }, ...list.map((one) => make('li', {}, make('span', { class: 'files-icon', html: one.folder ? icons.folder : icons.file }),
          make('span', { class: 'files-label', title: one.path }, short(one.path), make('small', { class: 'muted' }, `Deleted on ${day(one.at)}`)),
          make('div', { class: 'files-buttons' }, make('button', { type: 'button', 'aria-label': `Put ${called.get(one.id)} back`, onclick: () => trying(() => restore(one.id)) }, 'Put back'),
            tool(icons.close, `Delete ${called.get(one.id)} for good`, () => trying(async () => { await bin.remove(one.id); worked(); await refresh(); heard(`${nameOf(one.path)} is deleted for good`); }), { class: 'files-quiet files-only' })))))));
  }

  // Dragging in from the real computer
  let marked = null;
  const holding = make('div', { class: 'files-holding', role: 'status', hidden: true });
  root.append(holding);
  /** Marks where it would go, and says what letting go will do. */
  const mark = (row, folder) => {
    holding.hidden = !row;
    if (row) holding.textContent = `Copy here, into \`${short(folder)}\``;
    if (marked === row) return;
    marked?.classList.remove('files-over');
    marked = row;
    row?.classList.add('files-over');
  };
  const folderAt = (event) => {
    const path = event.target.closest?.('.files-row')?.dataset.path;
    if (!path || isIn(path, SYSTEM)) return HOME;
    return tree.isFolder(path) ? path : folderOf(path);
  };
  const isFiles = (event) => event.dataTransfer?.types.includes('Files');
  root.addEventListener('dragover', (event) => {
    if (!isFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'copy';
    const folder = folderAt(event);
    mark([...tree.element.children].find((one) => one.dataset.path === folder) ?? root, folder);
  });
  root.addEventListener('dragleave', (event) => { if (!root.contains(event.relatedTarget)) mark(null); });
  root.addEventListener('drop', (event) => {
    if (!isFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    mark(null);
    const folder = folderAt(event);
    const list = dropped(event.dataTransfer);
    trying(async () => upload(folder, await list));
  });

  // Dragging something in the tree onto a folder, or below all of them for Home
  let dragged = null;
  let into = null;
  const lit = (element) => {
    if (into === element) return;
    into?.classList.remove('files-over');
    into = element;
    element?.classList.add('files-over');
  };
  const destination = (event) => {
    const row = event.target.closest?.('.files-row');
    if (!dragged || (row && !tree.isFolder(row.dataset.path))) return null;
    const folder = row ? row.dataset.path : HOME;
    return folder === folderOf(dragged) || isIn(folder, dragged) || isIn(folder, SYSTEM) ? null : { folder, element: row ?? tree.element };
  };
  tree.element.addEventListener('dragstart', (event) => {
    dragged = event.target.closest?.('.files-row')?.dataset.path ?? null;
    if (!dragged) return;
    event.dataTransfer.setData(ROW, dragged);
    event.dataTransfer.effectAllowed = 'move';
  });
  tree.element.addEventListener('dragend', () => { dragged = null; lit(null); });
  tree.element.addEventListener('dragover', (event) => {
    if (!event.dataTransfer?.types.includes(ROW)) return;
    const to = destination(event);
    lit(to?.element ?? null);
    if (!to) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  });
  tree.element.addEventListener('dragleave', (event) => { if (!tree.element.contains(event.relatedTarget)) lit(null); });
  tree.element.addEventListener('drop', (event) => {
    if (!event.dataTransfer?.types.includes(ROW)) return;
    event.preventDefault();
    event.stopPropagation();
    const to = destination(event);
    const path = dragged;
    dragged = null;
    lit(null);
    if (to) move(path, to.folder);
  });

  // Noticing what programs change. At most once in 400 ms, and not while nobody sees the window.
  let timer = null;
  let stale = false;
  let last = 0;
  async function refresh() {
    if (ended) return;
    if (!root.offsetParent) { stale = true; return; }
    stale = false;
    await Promise.all([tree.refresh(), viewer.look(), bin.list().then((list) => {
      binButton.querySelector('.files-count').textContent = list.length || '';
      return inBin ? drawBin(list) : null;
    })]).catch(() => {});
    last = Date.now();
  }
  let more = false; // something changed while it was looking
  const soon = () => {
    if (timer) { more = true; return; }
    timer = setTimeout(async () => {
      more = false;
      await refresh();
      timer = null;
      if (more && !ended) soon();
    }, Math.max(80, last + 400 - Date.now()));
  };
  const offs = [
    disk.watch(HOME, soon),
    drafts.on(() => tree.draw()),
    files.on(soon),
  ];
  const seen = new ResizeObserver(() => { if (stale && root.offsetParent) soon(); });
  seen.observe(root);

  (async () => {
    const wanted = about ?? null;
    // After a reload `about` is still the first file, while the person had gone on to another one.
    const path = wanted && wanted !== kept.from ? wanted : kept.path ?? wanted;
    if (wanted !== kept.from) remember({ from: wanted });
    await refresh();
    if (!path || ended) return;
    const kind = await disk.kind(path).catch(() => null);
    if (ended) return;
    if (kind === 'folder') await tree.show(path, { folder: true });
    else if (kind || drafts.get(path)) { await tree.show(path); await openFile(path); }
    else if (wanted === path) say(`There is no ${short(path)} any more.`, true);
  })().catch((error) => { if (!ended) say(error.message, true); });

  const show = async (path) => { if (viewer.path === path && !viewer.element.hidden) return; await tree.show(path); await openFile(path); };
  const end = () => {
    ended = true;
    clearTimeout(timer);
    clearTimeout(quiet);
    clearTimeout(telling);
    for (const off of offs) off();
    seen.disconnect();
    asker.end();
    tree.end();
    viewer.end();
    root.remove();
    remember({ from: null });
  };
  return { end, show };
}
