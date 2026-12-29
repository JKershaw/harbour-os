// The bar along the bottom. Pages: desktop/dock.md, desktop/around.md, files.md for the mark that says what is saved.
import { h, setText, againWords } from './dom.js';
import { icons } from './icons.js';
import { onHold } from './popup.js';
import { createSaving } from './saving.js';

export function createDock(d) {
  const { os } = d;
  const plus = h('button.desktop-plus', { title: 'Open something', 'aria-label': 'Open something', 'aria-expanded': 'false', svg: icons.plus, onclick: () => d.list.toggle() });
  const tiles = h('div.desktop-tiles', { role: 'group', 'aria-label': 'Open windows' });
  const place = h('button.desktop-place', { hidden: true, title: 'Workspaces', onclick: () => d.act('open', { screen: 'settings', about: 'workspaces' }) });
  const saved = h('button.desktop-saved', { onclick: () => pressSaved() }, h('i'), h('span'));
  const small = (name, svg, press) => h('button.desktop-small', { title: name, 'aria-label': name, svg, onclick: press });
  // A press on these says the new figure, for a screen reader.
  const zoomTo = (to) => { d.view.zoom(to, undefined, undefined, true); d.said(`Zoom ${Math.round(d.view.seen().zoom * 100)}%`); };
  const out = small('Zoom out', icons.less, () => zoomTo(step(-1)));
  const figure = h('button.desktop-figure', { title: 'Zoom, back to 100%', onclick: () => zoomTo(1) }, '100%');
  const into = small('Zoom in', icons.more, () => zoomTo(step(1)));
  const all = small('Show all', icons.all, () => d.showAll());
  const tidy = small('Tidy up', icons.tidy, () => d.tidyOrBack());
  // On a phone and a tablet the bar has Home, Open and the state of saving, in words and icons.
  const count = h('b.desktop-open-count');
  const home = h('button.desktop-bar-button.desktop-home-button', { onclick: () => d.views.goHome() }, h('span', { svg: icons.home }), h('span', {}, 'Home'));
  const open = h('button.desktop-bar-button.desktop-open-button', { onclick: () => d.views.openCards() }, h('span', { svg: icons.open }), h('span', {}, 'Open'), count);
  const bar = h('nav.desktop-dock', { 'aria-label': 'Dock' }, plus, home, open, tiles, h('div.desktop-dock-end', {}, place, saved, h('span.desktop-around', {}, out, figure, into, all, tidy)));
  d.root.append(bar);

  const STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 2, 2.5, 3];
  const step = (way) => {
    const { zoom } = d.view.seen();
    return way > 0 ? STEPS.find((one) => one > zoom + 0.01) ?? 3 : [...STEPS].reverse().find((one) => one < zoom - 0.01) ?? 0.25;
  };

  let told = h('div.desktop-tip', { role: 'tooltip', hidden: true });
  d.over.append(told);
  const tip = (button, text) => {
    const box = button.getBoundingClientRect();
    setText(told, text);
    told.hidden = false;
    const left = Math.max(8, Math.min(window.innerWidth - told.offsetWidth - 8, box.left + box.width / 2 - told.offsetWidth / 2));
    told.style.left = `${left}px`;
    told.style.top = `${bar.getBoundingClientRect().top - told.offsetHeight - 6}px`;
  };
  const untip = () => { told.hidden = true; };

  const made = new Map(); // by what the tile stands for
  function tileOf(key) {
    if (made.has(key)) return made.get(key);
    const button = h('button.desktop-tile', { data: {} });
    const tile = { key, button, icon: null, windows: [] };
    button.addEventListener('click', () => { untip(); choose(tile); });
    button.addEventListener('pointerenter', (event) => { if (event.pointerType === 'mouse') tip(button, tile.title); });
    button.addEventListener('pointerleave', untip);
    button.addEventListener('focus', () => { if (button.matches(':focus-visible')) tip(button, tile.title); });
    button.addEventListener('blur', untip);
    onHold(button, () => { untip(); menu(tile); });
    made.set(key, tile);
    return tile;
  }

  /** From the programs, the windows and the questions. Nothing about it is kept. */
  function draw() {
    const programs = new Map(os.records.all('programs').map((one) => [one.id, one]));
    const asked = new Set(os.records.all('questions').map((one) => one.for));
    const now = [];
    for (const record of os.records.all('windows')) {
      const { shows, id } = record;
      const key = shows.screen ? `screen ${id}` : `program ${shows.program}`;
      const tile = tileOf(key);
      if (!now.includes(tile)) { now.push(tile); tile.windows = []; }
      tile.windows.push(id);
      if (shows.port !== undefined) continue;
      tile.main = id; tile.program = shows.program ?? null; tile.screen = shows.screen ?? null;
      const program = programs.get(shows.program);
      const app = program && os.records.get('apps', program.app);
      const picture = shows.screen ? `${shows.screen} ${d.screens.has(shows.screen)}` : `${program?.app} ${app?.icon} ${app?.version} ${app?.name}`;
      if (tile.picture !== picture) {
        tile.picture = picture;
        tile.button.replaceChildren(shows.screen ? d.icons.screen(d.screens.get(shows.screen)?.icon) : d.icons.icon(program?.app), h('i'));
      }
      const state = !program ? '' : program.state === 'crashed' ? 'crashed' : program.state === 'waiting' || asked.has(program.id) ? 'waiting' : ['running', 'stopping'].includes(program.state) ? 'running' : program.state === 'starting' ? 'starting' : 'ended';
      tile.title = d.title(id);
      const words = { crashed: 'crashed', waiting: 'waiting for you', running: 'running', starting: 'starting', ended: 'ended' }[state];
      tile.button.dataset.state = state;
      const called = d.called(tile.main ?? id);
      tile.button.setAttribute('aria-label', words ? `${called}, ${words}` : called);
    }
    const front = d.front();
    for (const tile of now) {
      const on = tile.windows.includes(front);
      tile.button.classList.toggle('front', on);
      tile.button.setAttribute('aria-current', String(on));
    }
    for (const [key, tile] of made) if (!now.includes(tile)) { tile.button.remove(); made.delete(key); }
    now.forEach((tile, index) => { if (tiles.children[index] !== tile.button) tiles.insertBefore(tile.button, tiles.children[index] ?? null); });
    drawView();
  }

  const layerOf = (id) => os.records.get('windows', id)?.layer ?? 0;
  function choose(tile) {
    const front = d.front();
    const used = [...tile.windows].sort((a, b) => layerOf(b) - layerOf(a))[0];
    if (tile.windows.includes(front) && d.inSight(front)) return next(tile, front);
    d.goTo(used);
    d.said(`${d.called(used)} brought to the front`);
  }
  /** The one used last is in front already, so it goes to the program's next window, such as from its page to its terminal. */
  function next(tile, front) {
    // Turning over is only for a program with one window. With more, it goes from window to window, each as it is.
    const only = tile.windows.length === 1 && d.windows.map.get(front);
    const faces = only
      ? (only.page && os.records.get('windows', front).loaded ? [{ id: front, side: 'page' }, { id: front, side: 'terminal' }] : [{ id: front }])
      : tile.windows.map((id) => ({ id }));
    if (tile.screen || faces.length < 2) { d.said(`${d.called(front)} brought to the front`); return d.goTo(front); }
    const side = os.records.get('windows', front).side;
    const at = faces.findIndex((face) => face.id === front && (!face.side || face.side === side));
    const to = faces[(at + 1) % faces.length];
    d.act('arrange', { window: to.id, front: true, ...(to.side ? { side: to.side } : {}) }, { said: to.side ? `${d.called(to.id)} shows its ${to.side}` : `${d.called(to.id)} brought to the front` }).then(() => d.goTo(to.id));
  }

  function menu(tile) {
    const box = tile.button.getBoundingClientRect();
    const at = { x: box.left, y: bar.getBoundingClientRect().top - 6, below: false };
    const program = tile.program && os.records.get('programs', tile.program);
    const items = [];
    items.push({ note: tile.title });
    if (tile.windows.length > 1) for (const id of tile.windows) items.push({ text: d.called(id), press: () => { d.goTo(id); d.said(`${d.called(id)} brought to the front`); } });
    const alive = program && ['waiting', 'starting', 'running', 'stopping'].includes(program.state);
    if (alive) items.push({ text: 'Stop', off: program.state === 'stopping', press: () => d.act('stop', { program: program.id }, { said: `Stopping ${d.called(tile.main)}` }) });
    if (program) items.push({ text: againWords(program), press: () => d.startAgain(program.id, d.called(tile.main)) });
    items.push({ text: 'Close', press: () => d.act('close', { window: tile.main }, { said: `${d.called(tile.main)} closed` }) });
    if (program) { items.push(null); d.apps.menu(program.app, at, items); } else if (tile.screen) { items.push(null, { note: `${tile.title} belongs to Harbour OS.` }); d.popups.menu(items, at, { title: tile.title }); }
  }

  function drawView() {
    const { zoom } = d.view.seen();
    setText(figure, `${Math.round(zoom * 100)}%`);
    all.setAttribute('aria-pressed', String(d.view.showing));
    tidy.setAttribute('aria-pressed', String(Boolean(d.tidied)));
    const name = d.tidied ? 'Put them back' : 'Tidy up';
    if (tidy.title !== name) { tidy.title = name; tidy.setAttribute('aria-label', name); }
  }

  // What is saved
  const saving = createSaving(d);
  let state = {}, names = null;
  function drawSaved() {
    try { state = os.files.state() ?? {}; } catch { state = {}; }
    const typed = state.typed?.length ?? 0;
    const failed = state.saved === 'not saved';
    saved.dataset.state = failed ? 'bad' : typed ? 'typed' : state.saved ?? '';
    const words = { saved: 'Saved', 'without packages': 'Saved without packages', saving: 'Saving' };
    setText(saved.lastChild, failed ? 'Not saved' : typed ? `${typed} ${typed === 1 ? 'file' : 'files'} to save` : words[state.saved] ?? '');
    saved.hidden = !state.saved;
    saved.title = failed ? state.why || 'The last save failed' : typed ? 'Go to the file' : state.saved === 'without packages' ? 'What was saved without its packages' : state.at ? `Saved at ${new Date(state.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Saved in this browser';
    saving.draw(state);
  }
  async function drawPlace() {
    try {
      const list = await os.files.workspaces.list();
      const name = os.files.workspace?.name;
      names = list.length > 1 ? name : null;
    } catch { names = null; }
    place.hidden = !names;
    setText(place, names ?? '');
    d.titles();
  }
  function pressSaved() {
    if (state.saved !== 'not saved' && state.typed?.length) {
      const [path] = state.typed;
      const open = os.records.all('windows').find((one) => one.shows.screen === 'files');
      if (open) { d.goTo(open.id); os.files.show(path); } else d.act('open', { screen: 'files', about: path }).then((answer) => answer.ok && d.focus(answer.window));
      return;
    }
    const failed = state.saved === 'not saved';
    let panel;
    const copy = h('button', { onclick: () => { panel.close(); d.act('open', { screen: 'settings', about: 'this' }).then((answer) => answer.ok && d.focus(answer.window)); } }, 'Take a copy');
    if (!failed && state.saved !== 'without packages') copy.className = 'primary';
    panel = d.popups.popup(h('div.desktop-panel.desktop-saved-panel', { role: 'dialog', 'aria-label': 'What is saved' },
      saving.panel(() => panel.close()),
      failed ? null : h('p', {}, 'Saved in this browser, on this computer. To go on somewhere else, take a copy with you.'),
      failed ? null : copy),
    { at: { x: saved.getBoundingClientRect().left, y: bar.getBoundingClientRect().top - 6, below: false }, anchor: saved });
  }

  function drawBar(now) {
    home.setAttribute('aria-current', String(now.home));
    open.setAttribute('aria-pressed', String(now.cards));
    setText(count, String(now.open));
  }

  return { drawBar, element: bar, end: bar.querySelector('.desktop-dock-end'), plus, draw, drawView, drawSaved, drawPlace, get workspace() { return names; }, tiles };
}
