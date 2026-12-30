// Windows: what they are made of, where they stand, and moving and sizing them. Pages: desktop/windows.md, desktop/telling.md.
import { h, setText, label, numbered, againWords } from './dom.js';
import { icons } from './icons.js';
import { createTerminal } from './terminal.js';
import { SMALLEST, edgeAt } from './place.js';
import { onHold } from './popup.js';

const EDGES = ['n', 's', 'w', 'e', 'nw', 'ne', 'sw', 'se'];
const ENDED = new Set(['stopped', 'crashed']);

/** So long somebody waits for the address whose page shows a code, before the other one is offered. */
const WAIT_FOR_CODE = 8000;
/** How long until a waiting time reads differently: it is told in seconds, and after two minutes in minutes. */
const nextFigure = (wait) => { const unit = wait < 120000 ? 1000 : 60000; return unit - (wait % unit) + 5; };

export function createWindows(d) {
  const { os } = d;
  const map = new Map(); // id to window
  const titles = new Map(); // id to what its shell or program calls it
  let drag = null; // { id, x, y, width, height } while the person moves or sizes a window
  const outline = h('div.desktop-outline', { hidden: true });
  d.over.append(outline);

  const recordOf = (win) => os.records.get('windows', win.id);
  const programOf = (win) => (win.program ? os.records.get('programs', win.program) : undefined);
  const main = (program) => [...map.values()].find((win) => win.program === program && !win.extra);

  /** Where a window stands: on a phone or a tablet where the view says, when it is maximised all of the screen. `scale` keeps its content at 100%. */
  function standing(record) {
    if (d.compact) return { ...d.views.slot(record.id), scale: 1 };
    if (record.size === 'maximised') {
      const { zoom } = d.view.seen();
      return { ...d.view.whole(), scale: 1 / zoom };
    }
    return { x: record.x ?? 0, y: record.y ?? 0, width: record.width ?? 640, height: record.height ?? 480, scale: 1 };
  }
  const shown = () => os.records.all('windows').filter((record) => record.size !== 'minimised');

  function place(win) {
    const record = recordOf(win);
    if (!record) return;
    const inSight = win.going || (d.compact ? d.views.isShown(win.id) : record.size !== 'minimised');
    const { style } = win.element;
    style.display = inSight ? '' : 'none';
    if (!inSight) return;
    const at = (drag?.id === win.id && drag) || (d.view.showing && d.view.places.get(win.id)) || standing(record);
    const scale = at.scale ?? 1;
    style.transform = `translate(${at.x}px, ${at.y}px)${scale === 1 ? '' : ` scale(${scale})`}`;
    style.width = `${at.width / scale}px`;
    style.height = `${at.height / scale}px`;
    style.zIndex = Math.round(ranks.get(win.id) ?? 0);
    win.body.style.marginTop = d.notices?.room ? `${d.notices.room}px` : '';
    win.element.classList.toggle('maximised', record.size === 'maximised' || d.compact);
  }
  let ranks = new Map();
  function placeAll() {
    ranks = new Map([...os.records.all('windows')].sort((a, b) => a.layer - b.layer).map((record, index) => [record.id, index + 1]));
    const { zoom } = d.view.seen();
    for (const win of map.values()) {
      place(win);
      if (win.zoom !== zoom) { // the edges stay as wide on the screen, whatever the zoom
        win.zoom = zoom;
        const by = win.element.classList.contains('maximised') ? 1 : 1 / zoom;
        win.edges.forEach((edge) => { edge.style.setProperty('zoom', by); });
      }
    }
    if (d.compact) d.notices?.questions();
  }

  function title(id) {
    const record = os.records.get('windows', id);
    if (!record) return '';
    const { shows } = record;
    if (shows.screen) return d.screens.get(shows.screen)?.title ?? shows.screen[0].toUpperCase() + shows.screen.slice(1);
    if (shows.port !== undefined) return map.get(id)?.page?.title || `Port ${shows.port}`;
    const program = os.records.get('programs', shows.program);
    if (program?.line) return os.permissions.hide(program.line.split('\n')[0]);
    if (!program || program.app === 'terminal') return titles.get(id) || 'Terminal';
    return os.records.get('apps', program.app)?.name ?? program.app;
  }

  function make(record) {
    const { id, shows } = record;
    const button = (name, svg, press) => h('button.desktop-small', { title: name, 'aria-label': name, svg, onclick: press });
    const act = (input, said) => d.act('arrange', { window: id, ...input }, { said: said && said(d.called(id)) });
    const win = {
      id, map, program: null, extra: false, screen: null, page: null, term: null, zoom: 0,
      heading: h('span.desktop-title-text'), state: h('span.desktop-title-state', { hidden: true }),
      wrong: h('button.desktop-wrong', { hidden: true, onclick: () => { win.errorsOpen = !win.errorsOpen; draw(win); d.said(`Errors in ${d.called(id)} ${win.errorsOpen ? 'shown' : 'put away'}`); } }),
      reload: button('Load the page again', icons.reload, () => d.act('reload', { window: id }, { quiet: 'timed_out', said: `${d.called(id)} loaded again` })),
      turn: button('Show the terminal', icons.terminal, () => { const to = recordOf(win).side === 'page' ? 'terminal' : 'page'; act({ side: to }, (name) => `${name} shows its ${to}`).then(() => d.focus(id)); }),
      mini: button('Minimise', icons.minimise, () => act({ size: 'minimised' }, (name) => `${name} minimised`)),
      maxi: button('Maximise', icons.maximise, () => { const back = recordOf(win).size === 'maximised'; act({ size: back ? 'normal' : 'maximised' }, (name) => `${name} ${back ? 'put back' : 'maximised'}`); }),
      shut: button('Close', icons.close, () => d.act('close', { window: id }, { said: `${d.called(id)} closed` }).then(() => d.focus(d.front()))),
      holder: h('div.desktop-side.desktop-side-terminal'), paper: h('div.desktop-side.desktop-side-page'), sheet: h('div.desktop-screen', { tabIndex: -1 }),
      starting: h('div.desktop-starting', { hidden: true }, h('i'), h('span'), h('button', { hidden: true, onclick: () => d.startAgain(win.program, d.called(id)) }, 'Start it again')),
      asked: h('div.desktop-asked', { hidden: true }),
      errors: h('div.desktop-errors', { hidden: true, role: 'region', 'aria-label': 'Errors in this page' }),
      sign: h('div.desktop-strip.desktop-sign', { hidden: true }), late: h('div.desktop-strip', { hidden: true }),
      quiet: h('div.desktop-strip.desktop-quiet', { hidden: true, role: 'status' }, h('span', {}, 'Nothing has come from this page yet.'), h('button', { onclick: () => d.act('reload', { window: id }, { quiet: 'timed_out', said: `${d.called(id)} loaded again` }) }, 'Load the page again')),
      ended: h('div.desktop-strip.desktop-ended', { hidden: true }), keys: h('div.desktop-keys', { hidden: true, role: 'toolbar', 'aria-label': 'Keys' }),
      shield: h('div.desktop-shield', { onclick: () => d.goTo(id) }),
      draw: () => draw(win),
    };
    win.dots = button('What can be done with this window', icons.dots, () => dots(win));
    win.bar = h('header.desktop-title', {}, win.heading, win.state, win.wrong, h('span.desktop-title-buttons', {}, win.reload, win.turn, win.mini, win.maxi, win.shut, win.dots));
    win.body = h('div.desktop-body', {}, win.holder, win.paper, win.sheet, win.starting, win.asked);
    win.edges = EDGES.map((edge) => h(`div.desktop-edge.desktop-edge-${edge}`, { data: { edge } }));
    win.element = h('section.desktop-window', { data: { window: id }, tabIndex: -1 },
      h('div.desktop-frame-of-window', {}, win.bar, win.body, win.errors, win.sign, win.late, win.quiet, win.ended, win.keys), win.edges, win.shield);
    win.element.addEventListener('pointerdown', (event) => {
      if (event.button === 1 || win.shield.contains(event.target) || event.target.closest('.desktop-title-buttons')) return;
      if (d.front() !== id) act({ front: true });
    }, true);
    win.element.addEventListener('focusin', () => { win.holder.inert = false; });
    win.element.addEventListener('focusout', () => setTimeout(() => sides(win), 0));
    // On the desktop the right button gives Smaller and Larger. A phone and a tablet have them behind the three dots.
    onHold(win.bar, (at, event) => { if (!d.compact && !event.target.closest('button')) sizeMenu(win, at); });
    win.bar.addEventListener('pointerdown', (event) => { if (event.button === 0 && !event.target.closest('button')) move(win, event); });
    win.bar.addEventListener('click', (event) => { if (!event.target.closest('button')) d.focus(id); });
    win.bar.addEventListener('dblclick', (event) => { if (!d.compact && !event.target.closest('button')) act({ size: recordOf(win).size === 'maximised' ? 'normal' : 'maximised' }); });
    for (const edge of win.edges) edge.addEventListener('pointerdown', (event) => { if (event.button === 0) size(win, edge.dataset.edge, event); });
    map.set(id, win);
    d.layer.append(win.element);
    shows && fill(win, shows);
    return win;
  }

  /** Puts in what the window shows. Called again when it shows something else, as after "Start again". */
  function fill(win, shows) {
    const key = JSON.stringify([shows.program, shows.port !== undefined, shows.screen, shows.about]);
    if (key === win.key) return;
    win.key = key;
    if (win.program !== (shows.program ?? null) || shows.screen) {
      const text = win.term?.text;
      win.term?.end(); win.term = null;
      if (win.page) { clearTimeout(win.page.judge); clearTimeout(win.page.slide); win.page.room.remove(); win.page = null; }
      titles.delete(win.id);
      win.errorsOpen = false; win.spoke = false; win.since = Date.now(); win.signing = null; win.stop?.(); win.stop = null; win.sheet.replaceChildren();
      win.kept = text;
    }
    win.program = shows.program ?? null;
    win.extra = shows.port !== undefined;
    win.screen = shows.screen ?? null;
    if (win.screen) {
      const screen = d.screens.get(win.screen);
      if (screen) {
        win.stop?.();
        win.sheet.replaceChildren();
        win.stop = null;
        try { win.stop = screen.draw(win.sheet, shows.about); } catch (error) {
          console.error(error);
          win.sheet.replaceChildren(h('p.desktop-nothing', {}, `This screen can’t be shown: ${error.message}`));
        }
      } else win.key = null; // its part hasn't given it yet
    } else if (win.extra) {
      if (!win.page) d.pages.show(win, shows.port);
    } else if (!win.term) {
      win.term = createTerminal(d, win.program, {
        text: win.kept ?? d.sizes.textOf(win),
        title: (name) => { if (name) titles.set(win.id, os.permissions.hide(name)); else titles.delete(win.id); draw(win); d.titles(); },
        // Many programs send codes for the screen long before the first letter.
        output: () => { if (!win.spoke && String(os.programs.text(win.program) ?? '').trim()) { win.spoke = true; queueMicrotask(() => draw(win)); } },
        typed: () => { if (!win.spoke) { win.spoke = true; draw(win); } },
        size: (text) => d.sizes.keepText(win, text),
      });
      if (win.control) win.term.ctrl(win.control);
      win.holder.append(win.term.element);
      if (d.coarse || d.compact) makeKeys(win);
    }
  }

  function makeKeys(win) {
    if (win.keys.childElementCount) return;
    const key = (text, name, press) => h('button', { 'aria-label': name, title: name, onpointerdown: (event) => { if (event.pointerType !== 'touch') event.preventDefault(); }, onmousedown: (event) => event.preventDefault(), onclick: press }, text);
    const control = key('Ctrl', 'Ctrl', () => { ctrl.set(!ctrl.on); if (ctrl.on) win.term.focus(); });
    const ctrl = { on: false, set(on) { ctrl.on = on; control.setAttribute('aria-pressed', String(on)); } };
    ctrl.set(false);
    win.term.ctrl(ctrl);
    win.control = ctrl;
    const press = (name) => () => win.term.key(name);
    win.keys.append(key('Tab', 'Tab', press('Tab')), key('Esc', 'Esc', press('Escape')), control,
      key('←', 'Left', press('ArrowLeft')), key('↑', 'Up', press('ArrowUp')), key('↓', 'Down', press('ArrowDown')), key('→', 'Right', press('ArrowRight')),
      key('Paste', 'Paste', () => win.term.paste()), key('Copy', 'Copy', () => win.term.copyAll()));
  }

  const showsPage = (win) => win.extra || (recordOf(win)?.side === 'page' && Boolean(win.page));
  function sides(win) {
    const page = showsPage(win);
    // Whoever types in the terminal goes on typing there when a page slides over it.
    win.holder.inert = page && !win.holder.contains(document.activeElement);
    win.paper.inert = !page;
  }

  function draw(win) {
    const record = recordOf(win);
    if (!record || !map.has(win.id)) return;
    const program = programOf(win);
    const name = title(win.id);
    const { classList } = win.element;
    if (win.heading.textContent !== name) { setText(win.heading, name); d.later(); } // the dock and the tab's title say it too
    win.element.setAttribute('aria-label', name);
    win.element.setAttribute('role', 'group');
    if (win.page && win.page.frame.title !== name) win.page.frame.title = name;
    const page = showsPage(win);
    classList.toggle('shows-page', page);
    classList.toggle('shows-terminal', Boolean(win.program) && !page);
    classList.toggle('shows-screen', Boolean(win.screen));
    classList.toggle('front', d.front() === win.id);
    win.sheet.hidden = !win.screen;
    win.holder.hidden = !win.program || win.extra;
    win.paper.hidden = !win.page && !win.leaving;
    sides(win);
    win.paper.classList.toggle('loading', win.extra && !record.loaded);

    win.reload.hidden = d.compact || !win.page;
    win.turn.hidden = d.compact || win.extra || !win.page;
    win.shut.hidden = d.compact;
    win.dots.hidden = !d.compact;
    const other = page ? 'Show the terminal' : 'Show the page';
    if (win.turn.title !== other) { win.turn.title = other; win.turn.innerHTML = page ? icons.terminal : icons.page; }
    win.mini.hidden = win.maxi.hidden = d.compact;
    const large = record.size === 'maximised' ? 'Put it back' : 'Maximise';
    if (win.maxi.title !== large) { win.maxi.title = large; win.maxi.innerHTML = large === 'Maximise' ? icons.maximise : icons.normal; }

    const crashed = program?.state === 'crashed' && !win.extra;
    win.state.hidden = !crashed && program?.state !== 'waiting';
    win.state.className = `desktop-title-state ${crashed ? 'bad' : 'warning'}`;
    setText(win.state, crashed ? 'Crashed' : program?.state === 'waiting' ? 'Waiting for you' : '');

    const errors = win.page ? record.errors ?? [] : [];
    const count = errors.reduce((sum, one) => sum + one.times, 0);
    win.wrong.hidden = !count;
    if (!count) win.errorsOpen = false;
    setText(win.wrong, count > 999 ? '999+' : String(count));
    const said = `${count} ${count === 1 ? 'error' : 'errors'} in this page`;
    win.wrong.title = said; win.wrong.setAttribute('aria-expanded', String(Boolean(win.errorsOpen)));
    win.errors.hidden = !win.errorsOpen;
    if (win.errorsOpen) win.errors.replaceChildren(...errors.map((one) => h('div.desktop-error', {}, h('div', {}, h('p', {}, one.message), one.where ? h('code.muted', {}, one.where) : null), one.times > 1 ? h('b.desktop-count', {}, `${one.times}×`) : null)));

    // The line under a terminal whose program has ended. Drawn by the window, and not printed.
    const over = !win.extra && program && ENDED.has(program.state);
    if (over && win.term && !win.over) { win.over = true; win.term.ended(); }
    if (!over) win.over = false;
    win.ended.hidden = !over;
    if (over) {
      const code = program.exit ? ` (code ${program.exit})` : '';
      const text = program.state === 'crashed' ? `Crashed${code}` : program.asked ? 'Stopped' : `Finished${code}`;
      const words = againWords(program);
      const line = `${text}|${program.why ?? ''}|${words}`;
      if (win.endedLine !== line) {
        win.endedLine = line;
        win.ended.replaceChildren(h('span', {}, h(`b.${program.state === 'crashed' ? 'bad' : 'plain'}`, {}, text), program.why ? ` ${program.why}` : ''), h('button', { onclick: () => d.startAgain(win.program, d.called(win.id)) }, words));
      }
    }

    const run = win.program && d.pages.run(win.program);
    const alive = program && ['starting', 'running'].includes(program.state);
    const began = run?.first ?? win.since;
    const wait = Date.now() - began;
    const quiet = alive && !win.extra && !win.spoke && !run?.shown;
    win.starting.hidden = !quiet || wait < 990;
    clearTimeout(win.soon);
    if (quiet) win.soon = setTimeout(() => draw(win), wait < 990 ? 1000 - wait : wait < 30000 ? 30000 - wait : nextFigure(wait));
    const long = wait >= 30000;
    win.starting.classList.toggle('long', long);
    win.starting.lastChild.hidden = !long;
    if (!win.starting.hidden) setText(win.starting.children[1], long ? `${name} hasn’t shown anything for ${wait < 120000 ? `${Math.floor(wait / 1000)} seconds` : `${Math.floor(wait / 60000)} minutes`}. On a phone, starting can take a minute or more.` : `Starting ${name}`);
    clearTimeout(win.clock);
    const late = alive && !win.extra && run?.expects && !run.shown;
    win.quiet.hidden = !win.page?.quiet;
    win.late.hidden = !(late && wait >= 10000) || !win.quiet.hidden;
    if (late) {
      setText(win.late, `No page yet, after ${wait < 120000 ? `${Math.floor(wait / 1000)} seconds` : `${Math.floor(wait / 60000)} minutes`}.`);
      win.clock = setTimeout(() => draw(win), wait < 10000 ? 10000 - wait : nextFigure(wait));
    }
    if (win.term && (d.coarse || d.compact)) makeKeys(win);
    win.keys.hidden = !(win.term && (d.compact || d.coarse) && !page && !over);
    d.sizes.apply(win);
    nameAll();
  }

  /** Every button in a window names its window, so that no two that do different things sound the same. */
  function nameAll() {
    const records = os.records.all('windows');
    const names = numbered(records.map((record) => title(record.id)));
    records.forEach((record, at) => { const win = map.get(record.id); if (win) name(win, names[at]); });
  }
  function name(win, called) {
    const record = recordOf(win);
    const page = showsPage(win);
    label(win.reload, `Load ${called} again`);
    label(win.turn, `Show the ${page ? 'terminal' : 'page'} of ${called}`);
    label(win.mini, `Minimise ${called}`);
    label(win.maxi, record.size === 'maximised' ? `Put ${called} back` : `Maximise ${called}`);
    label(win.shut, `Close ${called}`);
    label(win.dots, `What can be done with ${called}`);
    const count = (record.errors ?? []).reduce((sum, one) => sum + one.times, 0);
    if (count) label(win.wrong, `${count} ${count === 1 ? 'error' : 'errors'} in ${called}`);
    // What is written on a button comes first in its name. An arrow has its word from `title`.
    for (const button of [win.starting.lastChild, win.quiet.lastChild, win.ended.querySelector('button')]) if (button) label(button, `${button.textContent}: ${called}`);
    for (const key of win.keys.children) label(key, `${key.title}: ${called}`);
    const field = win.term?.element.querySelector('textarea');
    if (field) label(field, called);
    for (const button of win.sign.querySelectorAll('button')) {
      label(button, button.textContent ? `${button.textContent}: ${called}` : `${button.title} for ${called}`);
    }
  }

  /** On a phone or a tablet the title bar has one button, and it has in words what the desktop has as icons. */
  function dots(win) {
    const record = recordOf(win);
    if (!record) return;
    const id = win.id;
    const box = win.dots.getBoundingClientRect();
    const items = [];
    if (win.page) items.push({ text: 'Load the page again', press: () => d.act('reload', { window: id }, { quiet: 'timed_out', said: `${d.called(id)} loaded again` }) });
    if (win.page && !win.extra) items.push({ text: showsPage(win) ? 'Show the terminal' : 'Show the page', press: () => { const to = showsPage(win) ? 'terminal' : 'page'; d.act('arrange', { window: id, side: to }, { said: `${d.called(id)} shows its ${to}` }).then(() => d.focus(id)); } });
    if (win.program && !win.extra) items.push({ text: againWords(programOf(win)), press: () => d.startAgain(win.program, d.called(id)) });
    items.push(...keepItems(win, { x: box.right, y: box.bottom, below: true }));
    if (d.views.wide) items.push({ text: 'Put another beside it', press: () => d.views.putBeside(id) });
    items.push({ text: 'Close', press: () => d.act('close', { window: id }, { said: `${d.called(id)} closed` }) });
    const all = () => { const more = sizeItems(win); return more.length ? [...items, null, ...more] : items; };
    d.popups.menu(all(), { x: box.right, y: box.bottom, below: true }, { title: title(id), again: all });
  }

  /** Smaller, the size and Larger in one row, which stays while somebody presses them. */
  function sizeItems(win) {
    const now = d.sizes.controls(win);
    if (!now) return [];
    const stay = (key, one) => ({ ...one, key, stay: true, press: (panel) => { one.press(); panel.draw(panel.again()); } });
    const items = [{ row: [stay('smaller', now.smaller), { ...stay('figure', now.figure), label: `${now.figure.text}, back to where it started` }, stay('larger', now.larger)] }];
    if (now.computer) items.push(stay('computer', now.computer));
    return items;
  }
  /** Page: apps.md, "Keeping what runs". */
  function keepItems(win, at) {
    return win.program && os.apps?.canKeep?.(win.program) ? [{ text: 'Keep as an app…', press: () => os.apps.keepForm(win.program, { ...at, window: main(win.program)?.id }) }] : [];
  }
  function sizeMenu(win, at) {
    const all = () => { const items = sizeItems(win), keep = keepItems(win, { ...at, below: true }); return items.length && keep.length ? [...keep, null, ...items] : [...keep, ...items]; };
    if (all().length) d.popups.menu(all(), { ...at, below: undefined }, { title: title(win.id), again: all });
  }

  /**
   * The strip for a program that signs somebody in through the browser. Page: programs.md. It comes at once, and says more
   * as Programs finds out more: `withCode`, the address whose page shows a code, and `lastStep`, who refuses web pages.
   */
  function signIn(program, sign) {
    const win = main(program);
    if (!win) return;
    if (win.signing?.address !== sign?.address) clearTimeout(win.signing?.timer);
    if (!sign) { win.signing = null; win.sign.hidden = true; win.sign.replaceChildren(); return; }
    // One that was sent away stays away, whatever else becomes known of it.
    if (win.signing?.address === sign.address) { win.signing.sign = sign; if (!win.signing.away) win.signing.draw(); return; }
    // Without a `state` nobody could tell which other address belongs to it, so none is waited for.
    const mine = win.signing = { address: sign.address, sign, away: false, opened: null, late: !new URL(sign.address).searchParams.get('state'), timer: null, draw };
    if (!mine.late) mine.timer = setTimeout(() => { mine.late = true; draw(); }, WAIT_FOR_CODE);

    const note = h('p.desktop-sign-note', { hidden: true, role: 'status' });
    const say = (text) => { setText(note, os.permissions.hide(text)); note.hidden = !text; };
    const words = h('p', { role: 'status' }), last = h('p.muted', { hidden: true }), row = h('div');
    const go = () => { mine.opened ??= mine.sign.withCode ?? mine.address; window.open(mine.opened, '_blank', 'noopener'); draw(); };
    const send = async (event) => {
      event.preventDefault();
      const field = row.querySelector('input'), button = row.querySelector('button.primary');
      const text = field.value.trim();
      if (mine.opened === mine.address) {
        let url = null;
        try { url = new URL(text); } catch { /* not an address */ }
        if (!url || !['localhost', '127.0.0.1'].includes(url.hostname) || Number(url.port || 80) !== Number(sign.port)) {
          say(`That isn’t the address that is needed. It begins with http://localhost:${sign.port}/ and stands at the top of the page your browser couldn’t reach.`);
          return;
        }
      }
      button.disabled = true;
      say('');
      try {
        await os.programs.finishSignIn(program, text);
        field.value = '';
        if (win.signing === mine) { win.signing = null; win.sign.replaceChildren(h('p', {}, 'Signed in. The program goes on in the terminal.')); setTimeout(() => { if (!win.signing) win.sign.hidden = true; }, 4000); }
        if (!d.compact && !d.coarse) win.term?.focus();
      } catch (error) { say(error.message); button.disabled = false; }
    };
    function draw() {
      const { withCode, site, lastStep } = mine.sign;
      const byCode = mine.opened ? mine.opened !== mine.address : Boolean(withCode);
      const isKnown = byCode || mine.late;
      const kind = `${isKnown} ${byCode} ${Boolean(mine.opened)}`;
      words.replaceChildren(h('b', {}, d.nameOf(program)), ' wants you to sign in at ', h('code', {}, site), '.', !isKnown ? '' : byCode
        ? ' At the end you get a code. Copy it, come back and paste it here.'
        : ' At the end, your browser may say that it can’t reach localhost. That is all right: copy the address of that page, come back and paste it here.');
      last.hidden = !lastStep || lastStep.relay === null;
      if (!last.hidden) last.replaceChildren(...(lastStep.relay
        ? [`What ${d.nameOf(program)} asks ${lastStep.by} goes through our server. It is encrypted from this tab to ${lastStep.by}, so our server can’t read it.`]
        : ['This can’t be finished here: ', h('code', {}, lastStep.host), ' doesn’t answer web pages. With an API key it works.']));
      if (row.dataset.kind === kind) return; // so that nothing goes that somebody is typing
      row.dataset.kind = kind;
      row.replaceChildren(mine.opened
        ? h('form.desktop-row', { onsubmit: send, autocomplete: 'off' },
          h('input', { type: 'text', autocomplete: 'one-time-code', placeholder: byCode ? 'The code' : `http://localhost:${sign.port}/…`, 'aria-label': byCode ? 'The code from the page' : 'The address of the page your browser couldn’t reach', spellcheck: false, data: { person: 'sign-in' } }),
          h('button.primary', { type: 'submit', data: { person: 'sign-in' } }, 'Finish signing in'), h('button', { onclick: go }, 'Open the page again'))
        // Which page it is to be is known in a moment.
        : h('div.desktop-row', {}, h('button.primary', { onclick: go, disabled: !isKnown }, 'Open the page')));
      nameAll();
    }
    draw();
    win.sign.replaceChildren(
      h('button.desktop-small.desktop-sign-away', { title: 'Dismiss', 'aria-label': 'Dismiss', svg: icons.close, onclick: () => { mine.away = true; clearTimeout(mine.timer); win.sign.hidden = true; } }),
      words, last, row, note);
    win.sign.hidden = false;
    nameAll();
  }

  // ---- Moving and sizing

  /**
   * Follows a pointer until it is lifted, cancelled or lost. Meanwhile no page sees it. One thing is dragged at a time: a
   * second finger on the same element makes it no drag, and `givenUp` puts back what has moved.
   */
  let pulling = null; // { element, pointerId, stop, giveUp }
  function pull(element, event, { moved, done, givenUp }) {
    event.preventDefault();
    if (pulling) {
      if (event.pointerId === pulling.pointerId) pulling.stop(); // the same pointer again: its lifting was never heard
      else { if (element === pulling.element) pulling.giveUp(); return; }
    }
    let begun = false, last = event;
    try { element.setPointerCapture(event.pointerId); } catch { /* it is gone already */ }
    const step = (next) => {
      if (next.pointerId !== event.pointerId) return;
      if (next.pointerType === 'mouse' && next.buttons === 0) return finish(false); // the button is up, though nobody said so
      last = next;
      if (!begun && Math.hypot(next.clientX - event.clientX, next.clientY - event.clientY) < 4) return;
      if (!begun) { begun = true; d.root.classList.add('desktop-dragging'); }
      moved(next);
    };
    const end = (next) => { if (next.pointerId === event.pointerId) finish(next.type !== 'pointerup'); };
    const heard = [['pointermove', step], ['pointerup', end], ['pointercancel', end], ['lostpointercapture', end]];
    function detach() {
      for (const [kind, fn] of heard) element.removeEventListener(kind, fn);
      d.root.classList.remove('desktop-dragging');
      pulling = null;
    }
    function finish(lost) { detach(); if (begun) done(last, lost); }
    for (const [kind, fn] of heard) element.addEventListener(kind, fn);
    pulling = { element, pointerId: event.pointerId, stop: () => finish(true), giveUp() { detach(); if (begun) givenUp?.(); } };
  }
  /** A drag that turned out to be none: the window goes back to where it stood. */
  function unmoved() { outline.hidden = true; drag = null; placeAll(); }
  /** The record is changed once, at the end. Until it is, the window stays where the person has put it. */
  function settle(input) {
    const mine = drag;
    return d.act('arrange', input).finally(() => { if (drag === mine) { drag = null; placeAll(); } });
  }

  function move(win, event) {
    if (d.compact) return;
    const record = recordOf(win);
    if (!record) return;
    const old = d.halves.get(win.id);
    let at = null;
    const begin = d.view.toDesktop(event.clientX, event.clientY);
    let from = { ...standing(record) }, edge = null;
    if (record.size === 'maximised' || old) {
      const { width, height } = old ?? record; // one that filled a half before it was maximised had another size
      // It takes its old size, with the pointer at the same part of the title bar.
      const part = (begin.x - from.x) / from.width;
      from = { x: begin.x - width * part, y: from.y, width, height };
      if (event.clientY - d.room.top > 32 && record.size === 'maximised') from.y = begin.y - 16;
    }
    delete from.scale;
    pull(win.bar, event, {
      moved(next) {
        const to = d.view.toDesktop(next.clientX, next.clientY);
        drag = at = { id: win.id, ...from, x: from.x + to.x - begin.x, y: from.y + to.y - begin.y };
        place(win);
        edge = edgeAt(next.clientX - d.room.left, next.clientY - d.room.top, d.room);
        outline.hidden = !edge;
        if (edge) Object.assign(outline.style, { left: `${d.room.left + (edge === 'right' ? d.room.width / 2 : 0) + 6}px`, top: `${d.room.top + 6}px`, width: `${d.room.width / (edge === 'maximised' ? 1 : 2) - 12}px`, height: `${d.room.height - 12}px` });
      },
      done(last, lost) {
        outline.hidden = true;
        const { x, y, width, height } = drag = at;
        if (edge && !lost) {
          // Where it stood is what it goes back to.
          const back = record.size === 'maximised' ? {} : { x: Math.round(from.x), y: Math.round(from.y), width: from.width, height: from.height };
          settle(edge === 'maximised' ? { window: win.id, ...back, size: 'maximised' } : { window: win.id, half: edge });
        } else settle({ window: win.id, x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height), size: 'normal' });
        d.movedOnce();
      },
      givenUp: unmoved,
    });
  }

  function size(win, edge, event) {
    const record = recordOf(win);
    if (!record || d.compact || record.size === 'maximised') return;
    event.stopPropagation();
    if (d.front() !== win.id) d.act('arrange', { window: win.id, front: true });
    const from = standing(record);
    const begin = d.view.toDesktop(event.clientX, event.clientY);
    let at = null;
    pull(event.currentTarget, event, {
      moved(next) {
        const to = d.view.toDesktop(next.clientX, next.clientY);
        const dx = to.x - begin.x, dy = to.y - begin.y;
        let { x, y, width, height } = from;
        if (edge.includes('e')) width = Math.max(SMALLEST.width, width + dx);
        if (edge.includes('s')) height = Math.max(SMALLEST.height, height + dy);
        if (edge.includes('w')) { const right = x + width; width = Math.max(SMALLEST.width, width - dx); x = right - width; }
        if (edge.includes('n')) { const bottom = y + height; height = Math.max(SMALLEST.height, height - dy); y = bottom - height; }
        drag = at = { id: win.id, x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
        place(win);
      },
      done() { const { x, y, width, height } = drag = at; settle({ window: win.id, x, y, width, height }); },
      givenUp: unmoved,
    });
  }

  /** Takes a window off the desktop. Its record goes, and what is in it. */
  function drop(id) {
    const win = map.get(id);
    if (!win) return;
    map.delete(id);
    titles.delete(id);
    clearTimeout(win.clock); clearTimeout(win.soon);
    win.watched?.disconnect();
    if (win.page) { clearTimeout(win.page.judge); clearTimeout(win.page.slide); clearTimeout(win.page.silence); }
    win.term?.end();
    win.element.remove();
    try { win.stop?.(); } catch (error) { console.error(error); }
    nameAll(); // the count of those with the same title
  }

  return {
    map, main, standing, shown, title, make, fill, draw, nameAll, drop, placeAll, signIn, pull,
    shut(id) { if (os.records.get('windows', id)) os.records.remove('windows', id); },
    drawAll() { for (const win of map.values()) draw(win); },
    get dragging() { return Boolean(drag); },
    /** Shows a place that the arrow keys have changed, until it is kept or given up. */
    try(id, at) { drag = at ? { id, ...at } : null; placeAll(); },
    settle,
  };
}
