// Desktop: windows, the dock, the terminal, and telling you things. Built from canon/harbour-os/desktop.md and its branch,
// and canon/parts.md, which says how this part meets the others.
//
// What it keeps:
// - in the browser, `harbour-os-3-look`: `light`, `dark` or `system`.
// - in the browser, `harbour-os-3-desktop`: JSON, { moved: true } once somebody has been told that windows go to an edge,
//   `sizes`, how large each app is shown (sizes.js), and `told` [VIEW], the views that Automatic has said it changed to.
// - in the workspace's values: `desktop-view` { x, y, zoom }; `desktop-extras` { MAIN_WINDOW: [{ port, x, y, width, height, size }] },
//   the places of extra pages; `desktop-front` MAIN_WINDOW, if one of its extra pages is what somebody saw last; `desktop-halves` { WINDOW: { width, height } }, the size a window had before it filled a half;
//   `desktop-turned` [WINDOW], those whose terminal was chosen although there is a page;
//   `desktop-shown` { home, pair, ratio }, what a phone or a tablet has in front.
// - in the browser, `harbour-os-3-layout`: `automatic`, `phone`, `tablet` or `desktop`.
import { h, errorOf, numbered } from './dom.js';
import { icons, createIcons } from './icons.js';
import { createLook } from './look.js';
import { createView } from './view.js';
import { createWindows } from './windows.js';
import { createPages } from './pages.js';
import { createPopups, onHold } from './popup.js';
import { createNotices } from './notices.js';
import { createDock } from './dock.js';
import { createApps } from './apps.js';
import { createList } from './list.js';
import { drawActivity } from './activity.js';
import { createHanding } from './handing.js';
import { createViews } from './views.js';
import { createSizes } from './sizes.js';
import { createPresses } from './presses.js';
import { overlap, fitSize, newPlace, beside, tidy, inSight, inView, SMALLEST, GAP } from './place.js';

const ALIVE = new Set(['waiting', 'starting', 'running', 'stopping']);
const NORMAL = { width: 640, height: 480 };
const fixed = (now) => `On a ${now} a window can’t be moved, sized or made smaller. Use \`front\` to bring one up.`;
const given = (value) => value !== undefined && value !== null;

export function create(os) {
  const d = { os, screens: new Map(), stays: new Set(), phone: false, compact: false, now: 'desktop', coarse: matchMedia('(pointer: coarse)').matches, room: { left: 0, top: 0, width: innerWidth, height: innerHeight - 56 } };
  const slow = matchMedia('(prefers-reduced-motion: reduce)');
  d.still = () => slow.matches;
  const returning = new Set(); // main windows that came back with the workspace and whose program is still on its way
  let begun = false;
  let restoring = false; // from `ready` until Programs has asked for all of them, which it does at once

  // ---- What there is to see
  d.back = h('div.desktop-back');
  d.layer = h('div.desktop-windows');
  d.over = h('div.desktop-over');
  const room = h('div.desktop-room');
  d.root = h('div.desktop', {}, d.back, room, h('div.desktop-clip', {}, d.layer));
  d.look = createLook(d);
  d.presses = createPresses(); // first, so that a press that doesn't count reaches nobody
  d.popups = createPopups(d);
  d.icons = createIcons(os);
  d.view = createView(d);
  d.windows = createWindows(d);
  d.sizes = createSizes(d);
  d.pages = createPages(d);
  d.notices = createNotices(d);
  d.apps = createApps(d);
  d.dock = createDock(d);
  d.list = createList(d);
  d.handing = createHanding(d);
  d.views = createViews(d);
  d.root.insertBefore(h('div.desktop-behind', {}, d.views.elements), room.nextSibling);
  d.root.append(d.over);
  document.body.prepend(d.root); // first, so that what Starting shows meanwhile lies above it
  d.screens.set('activity', { title: 'Activity', about: 'What is running now, and what has happened', icon: icons.activity, draw: (element) => drawActivity(d, element) });

  // ---- Small things that everything uses
  const { records } = os;
  const windowsNow = () => records.all('windows');
  const get = (id) => records.get('windows', id);
  const need = (id) => {
    const record = get(id);
    if (record) return record;
    const all = windowsNow().slice(0, 12).map((one) => `\`${one.id}\` (${d.windows.title(one.id)})`);
    throw errorOf('not_found', `There is no window \`${id}\`. ${all.length ? `There are: ${all.join(', ')}.` : 'No window is open.'}`);
  };
  d.front = () => {
    let best;
    for (const one of windowsNow()) if (one.size !== 'minimised' && (!best || one.layer > best.layer)) best = one;
    return best?.id ?? null;
  };
  d.title = (id) => d.windows.title(id);
  // For a screen reader. Windows with the same title are counted, in the order in which they were opened.
  d.called = (id) => {
    const all = windowsNow();
    const at = all.findIndex((one) => one.id === id);
    return at < 0 ? d.windows.title(id) : numbered(all.map((one) => d.windows.title(one.id)))[at];
  };
  // The one line that says what a press changed. Emptied first, so that the same words are heard again.
  const spoken = h('p.desktop-said', { role: 'status' });
  d.root.append(spoken);
  let saying = 0;
  d.said = (text) => {
    clearTimeout(saying);
    spoken.textContent = '';
    saying = setTimeout(() => { spoken.textContent = os.permissions.hide(text); }, 50);
  };
  /** The front window, if somebody can see it: on a phone's home screen there is none. */
  d.current = () => { const id = d.front(); return !d.compact || (id && d.views.isShown(id)) ? id : null; };
  d.nameOf = (program) => {
    const win = d.windows.main(program);
    const record = records.get('programs', program);
    const title = win && d.windows.title(win.id);
    if (title && /\p{L}/u.test(title)) return title; // a shell that calls itself "~" names nothing
    return (record?.line && os.permissions.hide(record.line.split('\n')[0])) ?? records.get('apps', record?.app)?.name ?? 'A program';
  };
  /** Asks the Controls as the person. What goes wrong is said, unless it is only that it takes longer. `said` is for screen readers. */
  d.act = async (name, input, { quiet, said } = {}) => {
    const answer = await os.controls.do(name, input, { by: 'person' });
    if (!answer.ok && answer.code !== 'waiting' && answer.code !== quiet) d.notices.notice({ text: answer.message, bad: true });
    if (answer.ok && said) d.said(said);
    return answer;
  };
  d.focus = (id) => {
    const win = d.windows.map.get(id);
    const record = win && get(id);
    if (!record || record.size === 'minimised') return;
    const terminal = win.program && !win.extra && !(record.side === 'page' && win.page);
    if (d.compact && !d.views.isShown(id)) return;
    if ((d.compact || d.coarse) && !(terminal && records.get('programs', win.program)?.app === 'terminal')) return;
    if (terminal) win.term?.focus();
    else if (win.page) win.page.frame.focus({ preventScroll: true });
    else if (!win.element.contains(document.activeElement)) win.sheet.focus({ preventScroll: true });
  };
  d.space = () => {
    const whole = d.view.whole();
    if (d.compact || innerWidth < 900) return whole;
    const one = windowsNow().find((record) => record.shows.screen === 'assistant' && record.size === 'normal');
    if (!one) return whole;
    const right = whole.x + whole.width;
    if (one.x >= right || one.x + one.width <= whole.x || one.y >= whole.y + whole.height || one.y + one.height <= whole.y) return whole;
    const before = one.x - whole.x, after = right - one.x - one.width;
    if (Math.max(before, after) < 360) return whole;
    return before >= after ? { ...whole, width: before } : { ...whole, x: one.x + one.width, width: after };
  };
  d.halves = {
    get: (id) => records.value('desktop-halves')?.[id],
    set(id, size) {
      const all = { ...records.value('desktop-halves') };
      if (!size && !all[id]) return;
      if (size) all[id] = size; else delete all[id];
      records.setValue('desktop-halves', all);
    },
  };
  /** The windows that somebody has turned over from their page to their terminal, so that they come back that way. */
  const turned = {
    has: (id) => Boolean(records.value('desktop-turned')?.includes(id)),
    set(id, on) {
      const all = (records.value('desktop-turned') ?? []).filter((one) => one !== id);
      if (on !== turned.has(id)) records.setValue('desktop-turned', on ? [...all, id] : all);
    },
  };
  const extras = {
    of: (main) => records.value('desktop-extras')?.[main] ?? [],
    set(main, list) {
      const all = { ...records.value('desktop-extras') };
      if (!list.length && !all[main]) return;
      if (list.length) all[main] = list; else delete all[main];
      records.setValue('desktop-extras', all);
    },
    keep(record) {
      const main = d.windows.main(record.shows.program);
      if (!main || record.x === undefined) return;
      const { port } = record.shows;
      const { x, y, width, height, size } = record;
      const one = { port, x, y, width, height, size };
      const list = extras.of(main.id);
      const at = list.findIndex((old) => old.port === port);
      if (at >= 0 && JSON.stringify(list[at]) === JSON.stringify(one)) return;
      extras.set(main.id, at >= 0 ? list.with(at, one) : [...list, one]);
    },
    forget(record) { const main = d.windows.main(record.shows.program); if (main) extras.set(main.id, extras.of(main.id).filter((one) => one.port !== record.shows.port)); },
  };

  /** After a reload a page's own window is made afresh, so whether somebody was looking at it is kept beside: the main window's `id`. */
  const seen = {
    on: false, awaited: null,
    keep() {
      if (!seen.on) return; // while a workspace comes up, windows come and go by themselves
      if (seen.awaited) { if (d.current() !== seen.awaited.over) seen.awaited = null; else return; }
      const record = get(d.current());
      const main = record?.shows.port !== undefined ? d.windows.main(record.shows.program)?.id : undefined;
      if (records.value('desktop-front') !== main) records.setValue('desktop-front', main);
    },
    begin() { const main = records.value('desktop-front'), over = d.current(); seen.on = true; seen.awaited = main && over ? { main, over } : null; },
    /** Whether this window's page was what somebody saw, and nobody has gone on to something else. */
    wants: (main) => seen.awaited?.main === main && d.current() === seen.awaited.over,
  };

  // ---- Order
  const top = () => windowsNow().reduce((most, one) => Math.max(most, one.layer ?? 0), 0);
  function raise(id) { if (d.front() !== id || get(id).size === 'minimised') records.change('windows', id, { layer: top() + 1 }); }
  d.raise = raise;
  /** A page came up by itself. It comes to the front, unless somebody on a phone has gone on to something else. */
  d.bringUp = (id, program) => {
    const record = get(id);
    if (!record || record.size === 'minimised' || returning.has(d.windows.main(program)?.id)) return;
    if (d.compact && !d.views.shown().some((one) => get(one)?.shows.program === program)) return;
    raise(id);
    if (!d.compact && !d.view.showing) d.view.toPlace(d.windows.standing(get(id)), { full: false });
  };
  /** A window is no longer coming back once its program lives and shows again what it showed before. From then on its pages are news. */
  d.cameBack = (program) => {
    const main = d.windows.main(program);
    const record = records.get('programs', program);
    if (restoring || !main || !returning.has(main.id) || ['waiting', 'starting'].includes(record?.state)) return;
    // A shell comes back empty. A line comes back only if it served a page.
    if (record && ALIVE.has(record.state) && (record.app !== 'terminal' || record.line)) {
      const run = d.pages.run(program);
      if (record.line ? !d.pages.shows(program) : run?.expects && !main.page?.shown) return;
      if (extras.of(main.id).some((one) => !windowsNow().some((win) => win.shows.program === program && win.shows.port === one.port))) return;
    }
    returning.delete(main.id);
  };
  /** Whether somebody sees most of a window that isn't covered, at a size to work with. Otherwise a tile brings it into view first. */
  d.inSight = (id) => {
    if (d.view.showing) return false;
    if (d.compact || get(id).size === 'maximised') return true;
    const area = d.view.whole(), place = d.windows.standing(get(id));
    return d.view.seen().zoom >= 0.75 && overlap(place, area) >= 0.5 * Math.min(place.width * place.height, area.width * area.height);
  };
  /** The person goes to a window: it comes to the front and into sight, wherever it was. */
  d.goTo = async (id) => {
    if (!get(id)) return;
    await d.act('arrange', { window: id, front: true });
    await d.act('view', { window: id });
    d.focus(id);
  };

  // ---- Opening
  const obstacles = () => windowsNow().filter((one) => one.size === 'normal' && given(one.x) && one.shows.screen !== 'welcome')
    .map(({ id, x, y, width, height }) => ({ id, x, y, width, height }));
  function wanted(shows) {
    if (shows.screen === 'assistant') return { width: 380, height: 10000 };
    const app = records.get('apps', records.get('programs', shows.program)?.app);
    return { width: Number(app?.width) || NORMAL.width, height: Number(app?.height) || NORMAL.height };
  }
  /** A place for a new window, and room made for it. */
  function findPlace(shows, id) {
    const stack = () => obstacles().filter((one) => one.id !== id).sort((a, b) => get(b.id).layer - get(a.id).layer);
    const was = inView(stack(), d.space()); // before anything makes room
    const place = choosePlace(shows, id);
    // Whatever way the place was found, what was in sight stays so, as long as there is room for that.
    const moves = inSight(place, stack(), d.space(), was);
    for (const { id: other, x, y } of moves) records.change('windows', other, { x, y });
    if (moves.length) d.view.apply(true);
    return place;
  }
  function choosePlace(shows, id) {
    const area = d.space();
    const want = wanted(shows);
    const others = obstacles().filter((one) => one.id !== id);
    if (shows.screen === 'assistant' && innerWidth >= 900) {
      const size = fitSize(want, area);
      return { x: Math.round(area.x + area.width - size.width - GAP), y: Math.round(area.y + GAP), ...size };
    }
    if (shows.port !== undefined) {
      const main = d.windows.main(shows.program);
      const record = main && get(main.id);
      if (record?.size === 'normal' && given(record.x)) {
        const rest = others.filter((one) => one.id !== main.id);
        const narrow = area.width < d.view.whole().width;
        const found = beside(record, want, area, rest);
        if (found && narrow && (found.slide.x || found.slide.y)) {
          // Beside the Assistant the desktop can't slide, or the Assistant would slide too. So the main window makes room.
          const x = Math.round(Math.max(area.x + GAP, Math.min(record.x, area.x + area.width - GAP - 12 - found.place.width - record.width)));
          const y = Math.round(Math.max(area.y + GAP, Math.min(record.y, area.y + area.height - GAP - Math.max(record.height, found.place.height))));
          records.change('windows', main.id, { x, y });
          return { ...found.place, x: x + record.width + 12, y };
        }
        if (found) {
          if (found.slide.x || found.slide.y) { const now = d.view.seen(); d.view.change({ x: now.x + found.slide.x, y: now.y + found.slide.y }, true); }
          return found.place;
        }
      }
    }
    const titles = area.width < d.view.whole().width;
    const { place, moves } = newPlace(fitSize(want, area), area, others.filter((one) => !titles || get(one.id).shows.screen !== 'assistant'), { titles });
    for (const { id: other, x, y } of moves) records.change('windows', other, { x, y });
    if (moves.length) d.view.apply(true);
    return place;
  }
  function add(shows, { place, behind = false } = {}) {
    if (d.tidied) untidy();
    if (!place) d.view.ready();
    const at = place ?? (d.compact ? {} : findPlace(shows));
    let layer = top() + 1;
    if (behind && d.front()) { const front = get(d.front()); records.change('windows', front.id, { layer }); layer -= 0.5; }
    const made = records.add('windows', { shows, side: shows.port !== undefined ? 'page' : 'terminal', size: 'normal', ...at, layer, loaded: false, errors: [] });
    return idOf(made) ?? windowsNow().at(-1).id;
  }
  /** What the desktop's `open` does for everybody: a window that shows this. Gives its `id`. */
  function open(shows, { instead } = {}) {
    const old = instead && get(instead);
    if (old) {
      if (old.shows.program && old.shows.program !== shows.program) d.notices.forget(old.shows.program);
      records.change('windows', instead, { shows, side: 'terminal', loaded: false, errors: [] });
      if (!returning.has(instead)) { unhide(instead); raise(instead); }
      return instead;
    }
    if (shows.screen) {
      if (!d.screens.has(shows.screen)) throw errorOf('not_found', `There is no screen called \`${shows.screen}\`. There are: ${[...d.screens.keys()].map((name) => `\`${name}\``).join(', ')}.`);
      const there = windowsNow().find((one) => one.shows.screen === shows.screen);
      if (there) {
        if (given(shows.about) && there.shows.about !== shows.about) records.change('windows', there.id, { shows });
        come(there.id);
        return there.id;
      }
      return add(given(shows.about) ? shows : { screen: shows.screen });
    }
    if (shows.port !== undefined) return d.openExtra(shows.program, shows.port);
    return add(shows);
  }
  /** Makes a minimised window visible again, as large as it was. */
  const large = new Set(); // windows that were maximised when they were minimised
  function unhide(id) {
    if (get(id).size !== 'minimised') return;
    records.change('windows', id, { size: large.delete(id) ? 'maximised' : 'normal' });
  }
  d.unhide = unhide;
  function come(id) {
    unhide(id);
    raise(id);
    d.views.hush();
    if (d.compact) d.views.show(id); else { d.view.end({ smooth: false }); d.view.toPlace(d.windows.standing(get(id))); }
  }
  d.openExtra = (program, port) => {
    const there = windowsNow().find((one) => one.shows.program === program && one.shows.port === port);
    if (there) return there.id;
    const main = d.windows.main(program);
    const back = main && returning.has(main.id);
    const known = main ? extras.of(main.id) : [];
    const free = known.filter((one) => one.port === port || !d.pages.address(program, one.port));
    const old = free.find((one) => one.port === port) ?? (back && free.length === 1 ? free[0] : null);
    const front = get(d.front());
    const behind = (d.compact && front && !d.views.shown().some((one) => get(one)?.shows.program === program)) || Boolean(back);
    const wanted = back && seen.wants(main.id);
    if (old && old.port !== port) extras.set(main.id, known.filter((one) => one !== old));
    const place = old && { x: old.x, y: old.y, width: old.width, height: old.height, ...(back ? { size: old.size } : {}) };
    if (wanted) seen.awaited = null;
    const id = add({ program, port }, { place, behind: behind && !wanted });
    if (place && !behind && !d.compact) d.view.toPlace(d.windows.standing(get(id)));
    return id;
  };

  // ---- Closing
  function shut(id) {
    const record = get(id);
    if (!record) return null;
    const { program, port } = record.shows;
    if (port !== undefined) { extras.forget(record); records.remove('windows', id); return null; }
    if (!program) { records.remove('windows', id); return null; }
    const alive = ALIVE.has(records.get('programs', program)?.state);
    for (const one of windowsNow()) if (one.shows.program === program && one.id !== id) records.remove('windows', one.id);
    extras.set(id, []);
    records.remove('windows', id);
    d.notices.forget(program);
    if (alive) Promise.resolve().then(() => os.programs.stop(program)).catch(() => { /* Programs has said so in a notice */ });
    return alive ? program : null;
  }
  /**
   * **Close**. A page that would lose what was typed into it is asked first, by the browser. Closing a program's main window
   * takes its other windows along, so their pages are asked as well, and before it: whatever the person keeps, the main
   * window and the program are still there.
   */
  const ASKING = 1000; // a page that asks nothing has left long before
  function close(id, from) {
    const record = need(id);
    const { program, port } = record.shows;
    const own = d.windows.map.get(id);
    // A program that has ended is just cleared away.
    const alive = program && (port !== undefined || ALIVE.has(records.get('programs', program)?.state));
    const others = alive && port === undefined ? [...d.windows.map.values()].filter((win) => win !== own && win.program === program && win.page) : [];
    if (!alive || (!own?.page && !others.length)) return { stopped: shut(id) };
    const called = d.called(id);
    return new Promise((done, fail) => {
      let late = false;
      const timer = setTimeout(() => { late = true; fail(errorOf('waiting', `The page of ${called} hasn’t left yet. If it asks whether to, the window closes when the person says so.`)); }, ASKING);
      const finish = () => {
        clearTimeout(timer);
        const stopped = shut(id);
        if (!late) return done({ stopped });
        if (from?.by === 'person') { d.said(`${called} closed`); d.focus(d.front()); }
      };
      const next = () => {
        const win = others.shift();
        if (win) d.pages.askToLeave(win, () => { shut(win.id); next(); });
        else if (own?.page) d.pages.askToLeave(own, finish);
        else finish();
      };
      next();
    });
  }
  const isEnded = (record) => record.shows.program && record.shows.port === undefined && !ALIVE.has(records.get('programs', record.shows.program)?.state);

  // ---- Putting in order
  function untidy() { d.tidied?.end(); d.tidied = null; d.dock.drawView(); }
  function tidyUp() {
    if (d.compact) throw errorOf('failed', fixed(d.now));
    if (d.view.showing) d.view.end({ smooth: false });
    const before = d.tidied?.before ?? windowsNow().filter((one) => one.size !== 'minimised').map(({ id, x, y, size }) => ({ id, x, y, size }));
    const view = d.tidied?.view ?? { ...d.view.seen() };
    const all = windowsNow().filter((one) => one.size !== 'minimised');
    if (!all.length) return;
    const places = tidy(all, d.view.whole());
    for (const { id, x, y } of places) records.change('windows', id, { x, y, size: 'normal' });
    d.view.showAll();
    d.tidied?.end();
    d.tidied = { before, view, end: d.notices.notice({ text: 'Your windows are side by side now.', button: 'Put them back', press: putBack }) };
    d.dock.drawView();
  }
  function putBack() {
    const old = d.tidied;
    if (!old) return;
    untidy();
    d.view.end({ smooth: false });
    for (const { id, x, y, size } of old.before) if (get(id)) records.change('windows', id, { x, y, size });
    d.view.change(old.view, true);
    d.said('Windows put back');
  }
  d.tidyOrBack = () => (d.tidied ? putBack() : d.act('arrange', { tidy: true }));
  d.showAll = () => {
    if (document.activeElement?.tagName === 'IFRAME') document.activeElement.blur(); // so that Escape is heard here
    if (d.compact) return void d.views.openCards(); // Open takes its place
    if (d.view.showing) d.view.end(); else d.act('view', { all: true });
  };
  d.movedOnce = () => {
    const key = 'harbour-os-3-desktop';
    try {
      const known = JSON.parse(localStorage.getItem(key) ?? '{}');
      if (known.moved) return;
      localStorage.setItem(key, JSON.stringify({ ...known, moved: true }));
    } catch { return; }
    d.notices.notice({ text: 'Drag a window to the left or right edge to fill that half, or to the top to maximise it.' });
  };

  // ---- What the app list, tiles and menus ask for
  d.openApp = (app, more = {}) => d.act('open', { app, ...more });
  d.openScreen = (screen) => d.act('open', { screen });
  d.startAgain = async (program, called) => {
    const win = d.windows.main(program);
    if (win) { returning.delete(win.id); d.stays.delete(win.id); }
    const answer = await d.act('start_again', { program }, { said: called && `${called} started again` });
    if (answer.ok) { const id = answer.window?.id ?? answer.window ?? win?.id; if (get(id)) d.goTo(id); }
  };
  /** Page: apps.md, "Keeping what runs". Said when a program from a terminal shows a page, once in a workspace. */
  d.offerKeep = (program) => {
    if (records.value('desktop-keep-offered') || !os.apps?.canKeep?.(program)) return;
    records.setValue('desktop-keep-offered', true);
    d.notices.notice({ text: 'Keep this as an app?', button: 'Keep as an app…', press: () => os.apps.keepForm(program, { window: d.windows.main(program)?.id }) });
  };
  d.commands = () => {
    const id = d.current(), record = id && get(id), win = id && d.windows.map.get(id);
    const arrange = (input) => () => d.act('arrange', { window: id, ...input }).then(() => d.focus(id));
    const all = [];
    const one = (name, press, more) => all.push({ name, press, window: true, ...more });
    const everywhere = windowsNow().length > 0;
    if (record) {
      if (!d.compact) {
        one('Move', () => byKeys(id, 'move'), { about: 'With the arrow keys, until Enter' });
        one('Size', () => byKeys(id, 'size'), { about: 'With the arrow keys, until Enter' });
        one('Minimise', arrange({ size: 'minimised' }));
        if (record.size === 'maximised') one('Put it back', arrange({ size: 'normal' }), { also: 'maximise restore' }); else one('Maximise', arrange({ size: 'maximised' }));
        one('Left half', arrange({ half: 'left' }));
        one('Right half', arrange({ half: 'right' }));
      }
      if (win?.page) {
        if (!win.extra) one('Turn over', arrange({ side: record.side === 'page' ? 'terminal' : 'page' }), { about: record.side === 'page' ? 'Show the terminal' : 'Show the page' });
        one('Load the page again', () => d.act('reload', { window: id }, { quiet: 'timed_out' }));
      }
      if (win?.program && os.apps?.canKeep?.(win.program)) one('Keep as an app…', () => os.apps.keepForm(win.program, { window: d.windows.main(win.program)?.id }), { about: 'It gets a place among your apps', also: 'save install' });
      const sizes = d.sizes.controls(win);
      if (sizes) {
        const more = { also: 'size zoom text bigger' };
        if (!sizes.smaller.off) one('Smaller', sizes.smaller.press, more);
        if (!sizes.figure.off) one(sizes.figure.text, sizes.figure.press, { ...more, about: 'Its size now. This goes back to where it started' });
        if (!sizes.larger.off) one('Larger', sizes.larger.press, more);
        if (sizes.computer) one(sizes.computer.text, sizes.computer.press, { about: sizes.computer.on ? 'On. This goes back' : 'Laid out 1280 wide, and shown small' });
      }
      if (d.compact && d.views.wide) one('Put another beside it', () => d.views.putBeside(id), { also: 'two split' });
      one('Close', () => d.act('close', { window: id }, { said: `${d.called(id)} closed` }).then(() => d.focus(d.front())), { also: 'window' });
      if (d.compact) one('Home', () => d.views.goHome(), { window: false, about: 'The home screen' });
    }
    if (everywhere) {
      one(d.view.showing ? 'Stop showing all' : 'Show all', () => d.showAll(), { window: false, about: 'Every window at once' });
      if (!d.compact) one(d.tidied ? 'Put them back' : 'Tidy up', () => d.tidyOrBack(), { window: false, about: d.tidied ? 'Where the windows stood before' : 'Side by side, none covering another' });
      const over = windowsNow().filter(isEnded);
      if (over.length) one('Close what has ended', () => { for (const { id: gone } of over) d.act('close', { window: gone }); }, { window: false, about: 'Every window that has nothing running in it', also: 'finished' });
    }
    return all;
  };

  /** Moving or sizing the front window with the arrow keys, until Enter. */
  function byKeys(id, way) {
    const record = get(id);
    if (!record) return;
    let { x, y, width, height } = d.windows.standing(record);
    if (record.size === 'maximised') ({ x, y, width, height } = record);
    const element = d.windows.map.get(id).element;
    const says = h('div.desktop-label.desktop-by-keys', { role: 'status' }, h('span', {}, `${way === 'move' ? 'Move' : 'Size'} with the arrow keys, smaller steps with Shift. Enter keeps it, Escape doesn’t.`));
    d.over.append(says);
    element.focus({ preventScroll: true });
    element.classList.add('desktop-used');
    const end = (keep) => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('pointerdown', leave, true);
      says.remove();
      element.classList.remove('desktop-used');
      if (keep) d.windows.settle({ window: id, x, y, width, height, size: 'normal' }).then(() => d.focus(id));
      else { d.windows.try(id, null); d.focus(id); }
    };
    const leave = () => end(true);
    const key = (event) => {
      const by = event.shiftKey ? 2 : 20;
      const [dx, dy] = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] }[event.key] ?? [];
      if (dx === undefined && !['Enter', 'Escape'].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Enter') return end(true);
      if (event.key === 'Escape') return end(false);
      if (way === 'move') { x += dx; y += dy; } else { width = Math.max(SMALLEST.width, width + dx); height = Math.max(SMALLEST.height, height + dy); }
      d.windows.try(id, { x, y, width, height });
      if (!get(id)) end(false);
    };
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerdown', leave, true);
  }

  // ---- The actions
  const idOf = (one) => (one && typeof one === 'object' ? one.id : one);
  const missing = (app) => (app.wants ?? []).filter((want) => !want.optional && want.name !== 'GITHUB_TOKEN' && !given(app.settings?.[want.name]) || (!want.optional && app.settings?.[want.name] === '' && want.name !== 'GITHUB_TOKEN'));

  async function doOpen({ app: id, args, new: another, screen, about, port }, from) {
    const asked = [id, screen, port].filter(given).length;
    if (asked !== 1) throw errorOf('bad_input', 'Say one of these: `app`, `screen` or `port`.');
    const done = (answer) => { if (from?.by === 'person') { d.views.show(answer.window); d.focus(answer.window); } return answer; };
    if (given(screen)) {
      const was = windowsNow().some((one) => one.shows.screen === screen);
      return done({ window: open({ screen, ...(given(about) ? { about } : {}) }), program: null, was_open: was });
    }
    if (given(port)) {
      const program = d.pages.serving(port);
      const was = program && windowsNow().some((one) => d.windows.map.get(one.id)?.page?.port === port);
      const window = program && d.pages.go(port, null, false);
      if (!window) {
        const ports = d.pages.ports().map((one) => one.port);
        throw errorOf('not_found', `Nothing is served on port ${port}. ${ports.length ? `Pages are served on: ${ports.join(', ')}.` : 'No page is being served.'}`);
      }
      const record = get(window);
      if (record.shows.port === undefined && record.loaded) records.change('windows', window, { side: 'page' });
      come(window);
      return done({ window, program, was_open: Boolean(was) });
    }
    const app = records.get('apps', id);
    if (!app) throw errorOf('not_found', `There is no app called \`${id}\`. There are: ${records.all('apps').map((one) => `\`${one.id}\``).join(', ')}.`);
    if (missing(app).length) return done({ window: open({ screen: 'store', about: id }), program: null, was_open: false });
    if (id !== 'terminal' && !another && !args?.length) {
      const mine = windowsNow().filter((one) => one.shows.program && one.shows.port === undefined && records.get('programs', one.shows.program)?.app === id)
        .sort((a, b) => Number(isEnded(a)) - Number(isEnded(b)) || b.layer - a.layer)[0];
      if (mine) {
        returning.delete(mine.id);
        d.stays.delete(mine.id);
        let program = mine.shows.program;
        if (isEnded(mine)) program = idOf((await os.programs.startAgain(program)).program);
        come(mine.id);
        return done({ window: mine.id, program, was_open: true });
      }
    }
    const { program, window } = await os.programs.start(id, args?.length ? { args } : {});
    return done({ window: idOf(window), program: idOf(program), was_open: false });
  }

  function doArrange(input) {
    const { window: id, x, y, width, height, size, side, front, half } = input;
    if (input.tidy) {
      if (given(id)) throw errorOf('bad_input', '`tidy` is for all windows, so it goes without `window`.');
      tidyUp();
      return { windows: windowsNow() };
    }
    if (!given(id)) throw errorOf('bad_input', 'Say which `window`, or `tidy`: true for all of them.');
    const record = need(id);
    const place = [x, y, width, height].some(given);
    const sizes = size === 'minimised' || (given(size) && record.size !== 'minimised' && size !== record.size);
    if (d.compact && (place || given(half) || sizes)) throw errorOf('failed', fixed(d.now));
    if (given(half) && (place || given(size))) throw errorOf('bad_input', '`half` says the place and the size already, so it goes without them.');
    const change = {};
    if (given(side)) {
      if (record.shows.program === undefined || record.shows.port !== undefined) throw errorOf('bad_input', 'This window has only one side.');
      if (side === 'page' && !d.windows.map.get(id)?.page) throw errorOf('not_ready', 'This program serves no page now, so there is only its terminal.');
      change.side = side;
      d.stays.delete(id);
      if (d.windows.map.get(id)?.page) turned.set(id, side === 'terminal');
    }
    if (given(half)) {
      const area = d.view.whole();
      if (!d.halves.get(id)) d.halves.set(id, { width: record.width, height: record.height });
      const w = Math.floor(area.width / 2);
      Object.assign(change, { x: Math.round(half === 'left' ? area.x : area.x + area.width - w), y: Math.round(area.y), width: w, height: Math.floor(area.height), size: 'normal' });
    } else if (place) {
      if (given(x)) change.x = x;
      if (given(y)) change.y = y;
      if (given(width)) change.width = Math.max(SMALLEST.width, width);
      if (given(height)) change.height = Math.max(SMALLEST.height, height);
      if (!given(size)) change.size = record.size === 'minimised' ? 'minimised' : 'normal';
      if (Object.keys(change).some((key) => ['x', 'y', 'width', 'height'].includes(key) && change[key] !== record[key]) && size !== 'maximised') d.halves.set(id, null);
    }
    if (given(size)) {
      change.size = size;
      if (size === 'minimised') { if (record.size === 'maximised') large.add(id); } else large.delete(id);
    }
    if (front && !given(size) && record.size === 'minimised' && !change.size?.startsWith('n')) change.size = large.delete(id) ? 'maximised' : 'normal';
    // What was minimised or maximised comes to the front, as it does when the person presses the button.
    if ((front || (given(size) && size !== 'minimised' && size !== record.size) || given(half)) && (d.front() !== id || record.size === 'minimised')) change.layer = top() + 1;
    if (d.tidied && (place || given(half) || (given(size) && size !== record.size))) untidy();
    if (Object.keys(change).length) records.change('windows', id, change);
    if (change.x !== undefined || change.width !== undefined || change.size) d.view.apply(true);
    if (d.compact && front) d.views.show(id);
    return { ...get(id) };
  }

  function doView({ x, y, zoom, window: id, all }) {
    if (given(id)) { need(id); come(id); }
    else if (all) { if (d.compact) d.views.openCards(true); else if (!d.view.showing) d.view.showAll(); }
    else if ([x, y, zoom].some(given)) {
      if (d.compact) throw errorOf('failed', `On a ${d.now} the desktop can’t be moved or zoomed. Use \`window\` to go to one, or \`all\`.`);
      if (d.view.showing) d.view.end({ smooth: false });
      if (given(zoom) && !given(x) && !given(y)) d.view.zoom(zoom, undefined, undefined, true);
      else d.view.change({ ...(given(x) ? { x } : {}), ...(given(y) ? { y } : {}), ...(given(zoom) ? { zoom } : {}) }, true);
    }
    const now = d.view.seen();
    return { x: Math.round(now.x), y: Math.round(now.y), zoom: Math.round(now.zoom * 1000) / 1000 };
  }

  async function doRead({ program: id, what, last }) {
    const program = records.get('programs', id);
    if (!program) {
      const all = records.all('programs').map((one) => `\`${one.id}\` (${d.nameOf(one.id)})`);
      throw errorOf('not_found', `There is no program \`${id}\`. ${all.length ? `There are: ${all.join(', ')}.` : 'None is running.'}`);
    }
    const win = d.windows.main(id);
    let text = what !== 'all' && win?.term ? await win.term.screen() : String(os.programs.text(id) ?? '');
    if (given(last)) text = last > 0 ? text.replace(/\n+$/, '').split('\n').slice(-last).join('\n') : '';
    return { text: os.permissions.hide(text) };
  }

  // ---- What the other parts tell
  let waiting = false;
  /** The dock and the title follow a moment later, once for many changes. */
  const later = () => { if (waiting) return; waiting = true; queueMicrotask(() => { waiting = false; d.dock.draw(); d.views.sync(); d.titles(); }); };
  d.later = later;
  d.titles = () => {
    const front = d.current();
    const title = [front && d.windows.title(front), d.dock.workspace, 'Harbour OS'].filter(Boolean).join(' · ');
    if (document.title !== title) document.title = title;
    for (const win of d.windows.map.values()) {
      const name = d.windows.title(win.id);
      if (win.heading.textContent !== name) win.draw();
    }
  };
  const states = new Map(); // program to the state it was seen in, so that only news is news
  const came = new Map(); // program to its turn: `since` is when it came into its state, which says nothing of who came last
  let turns = 0;
  const arrive = (id) => came.set(id, ++turns);
  d.cameAt = (id) => came.get(id) ?? 0;

  function heard({ kind, id, record }) {
    if (kind === 'windows') {
      const win = d.windows.map.get(id);
      if (!record) { d.views.gone(id); d.windows.drop(id); returning.delete(id); large.delete(id); d.stays.delete(id); if (d.view.showing) d.view.showAll(); d.halves.set(id, null); turned.set(id, false); }
      else if (win) d.windows.fill(win, record.shows);
      else { d.windows.make(record); if (begun) d.views.hush(); }
      if (record?.shows.port !== undefined && begun) extras.keep(record);
      if (begun) seen.keep();
      d.windows.placeAll();
      d.windows.drawAll();
      d.notices.questions();
      later();
    } else if (kind === 'programs') {
      const was = states.get(id);
      if (!record) { states.delete(id); d.pages.forget(id); later(); return; }
      states.set(id, record.state);
      if (!was || (ALIVE.has(record.state) && !ALIVE.has(was))) arrive(id);
      d.pages.follow(record);
      if (record.state === 'crashed' && was && was !== 'crashed') d.notices.crashed(record);
      if (record.state !== was && ALIVE.has(record.state)) d.notices.forget(id);
      d.windows.main(id)?.draw();
      d.cameBack(id);
      later();
    } else if (kind === 'questions') { d.notices.questions(); d.windows.drawAll(); later(); }
    else if (kind === 'apps') { d.windows.drawAll(); later(); }
    else if (kind === 'values' && id === 'desktop-shown') { if (os.starting.state().ready === false) d.views.load(); }
    else if (kind === 'values' && id === 'desktop-view') {
      const now = d.view.seen();
      const saved = records.value('desktop-view');
      if (saved && !d.view.showing && !d.compact && ['x', 'y', 'zoom'].some((name) => saved[name] !== now[name])) d.view.load();
    }
  }
  /** Makes what is on the screen agree with the records, whatever was told before. */
  function agree() {
    for (const id of [...d.windows.map.keys()]) if (!get(id)) d.windows.drop(id);
    for (const record of records.all('programs')) if (!states.has(record.id)) { states.set(record.id, record.state); arrive(record.id); d.pages.follow(record); }
    for (const record of windowsNow()) { const win = d.windows.map.get(record.id); if (win) d.windows.fill(win, record.shows); else d.windows.make(record); }
    settleAll();
    d.windows.placeAll();
    d.windows.drawAll();
    d.notices.questions();
    later();
  }
  /** What was opened on a phone gets its place as if it were opened now. */
  function settleAll() {
    if (d.compact) return;
    for (const record of windowsNow()) if (!given(record.x)) records.change('windows', record.id, findPlace(record.shows, record.id));
  }

  // ---- While something is dragged, all pages ignore the pointer: a window, but also a selection in a terminal or a text.
  // A press in a page isn't heard here, so whatever is held down that is heard began outside one.
  const held = (on) => d.root.classList.toggle('desktop-held', on);
  // When the browser drags something itself, as selected text, it cancels the pointer, and `dragend` comes when that is over.
  let carried = false;
  window.addEventListener('pointerdown', () => { carried = false; held(true); }, true);
  window.addEventListener('dragstart', () => { carried = true; held(true); }, true);
  for (const kind of ['pointerup', 'pointercancel']) window.addEventListener(kind, () => held(carried), true);
  for (const kind of ['dragend', 'drop']) window.addEventListener(kind, () => { carried = false; held(false); }, true);
  // What was never heard to end: the mouse moves with no button down, or another window of the computer has the keyboard.
  window.addEventListener('pointermove', (event) => { if (event.pointerType === 'mouse' && !event.buttons) { carried = false; held(false); } }, { capture: true, passive: true });
  window.addEventListener('blur', () => held(carried));

  // ---- The size of the tab
  // A phone's keyboard takes the height and leaves the width, while something is being typed into.
  let tall = { width: 0, height: 0 };
  d.keyboard = false;
  function lookForKeyboard() {
    const { width } = document.documentElement.getBoundingClientRect();
    const height = d.root.offsetHeight;
    // Turned with the keyboard up, it is still up, and how high the screen is without it isn't known.
    const turned = width !== tall.width;
    if (turned) tall = { width, height: d.keyboard ? height + 121 : height };
    else if (height > tall.height) tall.height = height;
    const typing = document.activeElement?.matches('input, textarea, iframe, [contenteditable]');
    d.keyboard = Boolean((d.coarse || d.phone) && tall.height - height > 120 && typing);
    d.root.classList.toggle('desktop-keyboard', d.keyboard && d.compact);
    d.notices.makeRoom();
    return turned;
  }
  window.addEventListener('focusin', (event) => { if (!d.keyboard && event.target.matches?.('input, textarea, iframe, [contenteditable]')) lookForKeyboard(); });
  /** `asked`: somebody has chosen the view, here or in another tab. */
  function measure(asked) {
    const seen = window.visualViewport;
    const flat = !seen || Math.abs(seen.scale - 1) < 0.01;
    const height = flat && seen ? seen.height : innerHeight;
    d.root.style.height = `${height}px`;
    d.root.style.top = `${flat && seen ? seen.offsetTop : 0}px`;
    const turned = lookForKeyboard();
    const was = measured ? d.now : null;
    measured = true;
    d.now = d.views.decide({ keyboard: d.keyboard, turned });
    d.phone = d.now === 'phone';
    d.compact = d.now !== 'desktop';
    const changed = was !== d.now;
    d.root.dataset.layout = d.now;
    d.root.classList.toggle('desktop-phone', d.phone);
    d.root.classList.toggle('desktop-tablet', d.now === 'tablet');
    d.root.classList.toggle('desktop-compact', d.compact);
    d.root.classList.toggle('desktop-coarse', d.coarse);
    d.root.classList.toggle('desktop-finger', d.coarse || matchMedia('(any-pointer: coarse)').matches);
    d.root.classList.toggle('desktop-keyboard', d.keyboard && d.compact);
    const box = room.getBoundingClientRect();
    d.room = { left: box.left, top: box.top, width: Math.max(1, box.width), height: Math.max(1, box.height) };
    if (changed) {
      d.view.end({ smooth: false });
      d.views.changed(was);
      if (begun) settleAll();
    }
    d.view.apply();
    if (d.view.showing) d.view.showAll();
    if (begun) { d.windows.drawAll(); d.views.update(); d.dock.drawView(); }
    if (asked === true) d.views.hush();
    else if (changed && was && d.views.chosen === 'automatic') d.views.tell(was);
  }
  d.choose = (value) => { d.views.choose(value); measure(true); };
  let measured = false;

  // ---- The empty background, the wheel and the keyboard
  const fingers = new Map();
  let pinch = null;
  d.back.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    d.back.setPointerCapture(event.pointerId);
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    pinch = null;
    d.root.classList.add('desktop-dragging');
  });
  d.back.addEventListener('pointermove', (event) => {
    const old = fingers.get(event.pointerId);
    if (!old) return;
    const now = { x: event.clientX, y: event.clientY };
    if (fingers.size === 1) d.view.pan(now.x - old.x, now.y - old.y);
    fingers.set(event.pointerId, now);
    if (fingers.size !== 2) return;
    const [a, b] = [...fingers.values()];
    const wide = Math.hypot(a.x - b.x, a.y - b.y), middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (pinch) { d.view.pan(middle.x - pinch.middle.x, middle.y - pinch.middle.y); d.view.zoom(d.view.seen().zoom * (wide / (pinch.wide || 1)), middle.x, middle.y); }
    pinch = { wide, middle };
  });
  const lifted = (event) => { fingers.delete(event.pointerId); pinch = null; if (!fingers.size) d.root.classList.remove('desktop-dragging'); };
  for (const kind of ['pointerup', 'pointercancel', 'lostpointercapture']) d.back.addEventListener(kind, lifted);
  onHold(d.back, (at) => {
    if (d.compact) return;
    fingers.clear(); d.root.classList.remove('desktop-dragging');
    const any = windowsNow().some((one) => one.size !== 'minimised');
    d.popups.menu([
      { text: d.view.showing ? 'Stop showing all' : 'Show all', off: !any, press: () => d.showAll() },
      { text: d.tidied ? 'Put them back' : 'Tidy up', off: !any && !d.tidied, press: () => d.tidyOrBack() }, null,
      { text: 'Terminal', press: () => d.openApp('terminal') }, { text: 'Store', press: () => d.openScreen('store') }, { text: 'Settings', press: () => d.openScreen('settings') },
    ], { ...at, below: undefined }, { title: 'Desktop' });
  });
  d.root.addEventListener('pointerdown', (event) => {
    if (event.button !== 1 || d.compact) return;
    event.stopPropagation();
    let old = { x: event.clientX, y: event.clientY };
    d.windows.pull(d.root, event, { moved(next) { d.view.pan(next.clientX - old.x, next.clientY - old.y); old = { x: next.clientX, y: next.clientY }; }, done() {} });
  }, true);
  for (const kind of ['mousedown', 'auxclick']) d.root.addEventListener(kind, (event) => { if (event.button === 1) { event.preventDefault(); if (kind === 'mousedown') event.stopPropagation(); } }, true);
  // In Show all the windows are only looked at, but their crosses work. A finger has 44px around each, also outside the window.
  const crossAt = (x, y, touch) => {
    let best = null, near = Infinity;
    for (const win of d.windows.map.values()) {
      const cross = win.shut.getBoundingClientRect();
      if (!cross.width) continue;
      const box = win.element.getBoundingClientRect();
      const far = Math.max(Math.abs(x - cross.left - cross.width / 2), Math.abs(y - cross.top - cross.height / 2));
      // However small a window is drawn, most of it still leads to it.
      if (far > (touch ? 22 : Math.max(10, cross.width / 2)) || x < box.left + box.width / 2 || y > box.top + box.height / 2) continue;
      if (far < near) [best, near] = [win.id, far];
    }
    return best;
  };
  let pressed = null;
  d.root.addEventListener('pointerdown', (event) => { pressed = { x: event.clientX, y: event.clientY }; }, true);
  d.root.addEventListener('click', (event) => {
    if (!d.view.showing || !event.detail || !pressed || !(event.target === d.back || event.target.closest('.desktop-shield'))) return;
    if (Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > 10) return; // the desktop was moved
    const id = crossAt(event.clientX, event.clientY, event.pointerType === 'touch');
    if (!id) return;
    event.stopPropagation();
    d.act('close', { window: id });
  }, true);
  d.root.addEventListener('wheel', (event) => {
    const lines = event.deltaMode ? 33 : 1;
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      if (!event.target.closest('.desktop-over, .desktop-dock')) d.view.zoom(d.view.seen().zoom * Math.exp(-Math.max(-30, Math.min(30, event.deltaY * lines)) / 150), event.clientX, event.clientY);
    } else if (event.target === d.back) {
      event.preventDefault();
      const across = event.shiftKey && !event.deltaX;
      d.view.pan(-(across ? event.deltaY : event.deltaX) * lines, -(across ? 0 : event.deltaY) * lines);
    }
  }, { passive: false });
  window.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k') { event.preventDefault(); event.stopPropagation(); d.popups.closeAll({ keepFocus: true }); d.list.open({ find: true }); }
    else if (event.key === 'Escape' && d.view.showing && !d.popups.open) { event.preventDefault(); event.stopPropagation(); d.view.end(); }
    else if (event.key === 'Escape' && d.views.cards && !d.popups.open) { event.preventDefault(); event.stopPropagation(); d.views.openCards(false); }
  }, true);

  // Edges are wider for a finger than for a mouse, so what was used last decides.
  const pointed = (event) => { const kind = event.pointerType === 'mouse' ? 'mouse' : 'touch'; if (d.root.dataset.pointer !== kind) d.root.dataset.pointer = kind; };
  d.root.dataset.pointer = d.coarse ? 'touch' : 'mouse';
  for (const kind of ['pointerover', 'pointerdown', 'pointermove']) window.addEventListener(kind, pointed, { capture: true, passive: true });

  // A page without our script, such as plain text, doesn't say that it was clicked. But then it has the keyboard.
  window.addEventListener('blur', () => setTimeout(() => {
    const win = document.activeElement?.tagName === 'IFRAME' && [...d.windows.map.values()].find((one) => one.page?.frame === document.activeElement);
    if (win && begun && d.front() !== win.id && get(win.id).size !== 'minimised') d.act('arrange', { window: win.id, front: true });
  }, 0));

  window.addEventListener('resize', measure);
  matchMedia('(pointer: coarse)').addEventListener?.('change', (event) => { d.coarse = event.matches; measure(); });
  // Another tab may change it, because it is the same in every workspace of this device.
  window.addEventListener('storage', (event) => { if (event.key === 'harbour-os-3-layout' || event.key === null) { d.views.read(); measure(true); } });
  window.visualViewport?.addEventListener('resize', measure);
  window.visualViewport?.addEventListener('scroll', measure);
  measure();

  return {
    begin() {
      begun = true;
      records.on(heard);
      os.controls.handle('open', doOpen);
      os.controls.handle('close', ({ window: id, finished }, from) => {
        if (finished) {
          if (given(id)) throw errorOf('bad_input', 'Say `window` or `finished`, not both.');
          const over = windowsNow().filter((one) => isEnded(one) && (records.get('programs', one.shows.program)?.app ?? 'terminal') === 'terminal');
          for (const one of over) shut(one.id);
          return { closed: over.length };
        }
        if (!given(id)) throw errorOf('bad_input', 'Say which `window`, or `finished`: true.');
        return close(id, from);
      });
      os.controls.handle('arrange', doArrange);
      os.controls.handle('view', doView);
      os.controls.handle('read_terminal', doRead);
      os.controls.onPage(d.pages.heard);
      os.runtime.onLink((address) => { d.pages.asked(address).catch(console.error); });
      os.runtime.onPageError(d.pages.wrong);
      os.programs.onSignIn(({ program, signIn }) => { const id = idOf(program); d.pages.signIn(id, signIn); d.windows.signIn(id, signIn); });
      os.files.on(() => { d.dock.drawSaved(); d.dock.drawPlace(); });
      let ready = false, timer = 0;
      const stage = () => {
        const now = os.starting.state();
        if (now.ready !== ready) {
          ready = now.ready;
          if (ready) d.views.load();
          clearTimeout(timer);
          seen.on = false;
          if (ready) {
            for (const record of windowsNow()) {
              const program = record.shows.program && record.shows.port === undefined && records.get('programs', record.shows.program);
              if (!program || program.state === 'crashed') continue;
              returning.add(record.id);
              // Who had turned an app over to its terminal finds it that way.
              if (record.side === 'terminal' && turned.has(record.id)) d.stays.add(record.id);
            }
            seen.begin();
            restoring = true;
            setTimeout(() => { restoring = false; for (const win of d.windows.map.values()) if (win.program && !win.extra) d.cameBack(win.program); }, 0);
            timer = setTimeout(() => { returning.clear(); d.stays.clear(); seen.awaited = null; }, 120000); // for what never shows its page again
          }
        }
        d.view.load();
        agree();
      };
      os.starting.on(stage);
      d.view.load();
      d.views.load();
      agree();
      stage();
      d.dock.drawSaved();
      d.dock.drawPlace();
    },
    screen(name, about) { d.screens.set(name, { title: name[0].toUpperCase() + name.slice(1), ...about }); if (begun) agree(); },
    open,
    close: shut,
    windowOf(program, port) {
      if (!given(port)) return d.windows.main(program)?.id;
      return [...d.windows.map.values()].find((win) => win.program === program && win.page?.port === port)?.id;
    },
    title: d.title,
    element: (id) => d.windows.map.get(id)?.element,
    frame: (id) => d.windows.map.get(id)?.page?.frame,
    reload: (id) => d.pages.reload(id),
    space() {
      const { x, y, width, height } = d.space();
      return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height), zoom: Math.round(d.view.seen().zoom * 1000) / 1000 };
    },
    screens: () => [...d.screens].map(([name, { title }]) => ({ name, title })),
    notice: d.notices.notice,
    using: d.notices.using,
    label: d.notices.label,
    /** What one can start from: the home screen, or on a computer the list of apps. */
    home() { if (d.compact) d.views.goHome(); else d.list.open({ find: true }); },
    appMenu: (app, at) => { d.apps.menu(idOf(app), at); },
    askUninstall: (app, at) => { d.apps.askUninstall(idOf(app), at); },
    look: d.look.set,
    /** Sets the view for this device, or without a value says which was chosen and which it is now. */
    layout(value) {
      if (value === undefined) return { chosen: d.views.chosen, now: d.now };
      d.choose(value);
      return { chosen: d.views.chosen, now: d.now };
    },
  };
}
