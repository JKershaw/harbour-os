// Phone and Tablet: which view a device gets, the home screen, Open, two beside each other, and Back. Page: desktop/views.md.
import { h, setText } from './dom.js';
import { icons } from './icons.js';
import { onHold } from './popup.js';
import { ORDER } from './list.js';

const KEY = 'harbour-os-3-layout';
const VALUES = ['automatic', 'phone', 'tablet', 'desktop'];
const ALIVE = new Set(['waiting', 'starting', 'running', 'stopping']);
const RATIOS = [1 / 3, 1 / 2, 2 / 3];
/** Where everything is, for the notice that says that Automatic has changed the view. */
const WHERE = {
  phone: 'Home has all your apps and the Store.',
  tablet: 'Home has all your apps and the Store.',
  desktop: 'The + in the dock has all your apps and the Store.',
};
const LINE = 8; // between two windows
const TIME = 250;

export function createViews(d) {
  const { os } = d;
  const get = (id) => os.records.get('windows', id);
  const all = () => os.records.all('windows');

  // ---- Which view
  let chosen = 'automatic';
  const read = () => { try { const kept = localStorage.getItem(KEY); chosen = VALUES.includes(kept) ? kept : 'automatic'; } catch { /* no storage: automatic */ } };
  read();
  let now = null;
  /** `keyboard`: a keyboard on the screen has taken height, so the height says nothing. `turned`: the width has changed. */
  function decide({ keyboard, turned }) {
    if (chosen !== 'automatic') now = chosen;
    else if (!keyboard) now = innerWidth < 600 || innerHeight < 450 ? 'phone' : d.coarse ? 'tablet' : 'desktop';
    else if (turned || !now) now = innerWidth < 600 ? 'phone' : d.coarse ? 'tablet' : 'desktop';
    return now;
  }

  // ---- Saying so, when Automatic has changed it by itself
  const told = new Set(); // for where the browser keeps nothing
  let takeAway = null;
  /** What was said is about the view that was then, so it goes with any change. */
  function hush() { takeAway?.(); takeAway = null; }
  /** Once for each view on this device. */
  function firstTime(view) {
    const key = 'harbour-os-3-desktop';
    if (told.has(view)) return false;
    told.add(view);
    try {
      const known = JSON.parse(localStorage.getItem(key) ?? '{}');
      if (known.told?.includes(view)) return false;
      localStorage.setItem(key, JSON.stringify({ ...known, told: [...(known.told ?? []), view] }));
    } catch { /* then once until the page is loaded again */ }
    return true;
  }
  /** `was`: the view before, which the button goes back to and stays with. */
  function tell(was) {
    hush();
    if (!firstTime(d.now)) return;
    takeAway = d.notices.notice({
      text: `This is the ${d.now} view now. ${WHERE[d.now]}`,
      button: `Back to ${was} view`,
      press: () => { d.choose(was); d.said(`This is the ${was} view now`); },
      brief: true,
    });
  }

  // ---- What is in front
  let home = false, cards = false, beside = null, pair = null, ratio = 0.5;
  let last = null; // the front window as it was seen last, so that only news is news
  const known = new Map(); // window to { program, layer }, to know where to go when it has closed
  let seen = []; // what was on the screen last time

  const wide = () => d.now === 'tablet' && innerWidth >= 900;
  /** The windows that are on the screen, left one first. */
  function shown() {
    if (!d.compact) return all().filter((one) => one.size !== 'minimised').map((one) => one.id);
    if (home || cards) return [];
    const front = d.front();
    if (!front) return [];
    if (wide() && pair?.includes(front) && pair.every((id) => get(id) && get(id).size !== 'minimised')) return [...pair];
    return [front];
  }
  const isShown = (id) => shown().includes(id);
  /** Where a window stands on a phone or a tablet. */
  function slot(id) {
    const all = d.view.whole();
    const whole = { ...all, height: all.height - (d.notices?.below ?? 0) };
    const two = shown();
    if (two.length < 2 || !two.includes(id)) return whole;
    const left = Math.round((whole.width - LINE) * ratio);
    return two[0] === id ? { ...whole, width: left } : { ...whole, x: whole.x + left + LINE, width: whole.width - left - LINE };
  }

  const keep = () => {
    if (!d.compact || os.starting?.state?.()?.ready === false) return;
    os.records.setValue('desktop-shown', { home, pair, ratio });
  };
  /** After a reload it comes up with what was in front before. */
  function load() {
    const saved = os.records.value('desktop-shown');
    if (!saved) return;
    home = Boolean(saved.home);
    pair = Array.isArray(saved.pair) && saved.pair.length === 2 ? saved.pair : null;
    ratio = RATIOS.includes(saved.ratio) ? saved.ratio : 0.5;
    last = d.front();
  }

  /** The person, or whoever, goes to a window. */
  function show(id) {
    if (!get(id)) return;
    hush(); // something is opened
    if (!d.compact) return;
    d.unhide(id);
    d.raise(id);
    if (beside && beside !== id && get(beside)) pair = [beside, id];
    beside = null;
    home = false; cards = false;
    last = id;
    update();
  }

  function goHome() {
    d.popups.closeAll({ keepFocus: true });
    beside = null; cards = false; home = true;
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    update();
  }

  function openCards(on = !cards) {
    if (!d.compact) return;
    d.popups.closeAll({ keepFocus: true });
    if (on) hush();
    // Closing what was opened from an app leads back to it, and from the home screen back there.
    cards = on; beside = null;
    if (on && document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    update();
  }

  /** A window has closed. */
  function gone(id) {
    const was = seen.includes(id);
    const { program, layer = Infinity } = known.get(id) ?? {};
    known.delete(id);
    if (beside === id) beside = null;
    const other = pair?.includes(id) ? pair.find((one) => one !== id) : null;
    if (other !== null) pair = null;
    const front = d.front();
    if (d.compact && was && get(front)?.layer > layer) home = false; // something newer is there already, as when Welcome goes
    else if (d.compact && was) {
      const to = other && seen.includes(other) ? other : program && d.windows.main(program)?.id;
      if (to && to !== id && get(to)) d.raise(to); else home = true;
    }
    if (![...all()].some((one) => one.id !== id)) { cards = false; home = true; } // nothing is left to choose from
    last = d.front();
  }

  /** Called a moment after the records have changed: what has come to the front by itself is shown. */
  function sync() {
    for (const one of all()) known.set(one.id, { program: one.shows.program, layer: one.layer });
    const front = d.front();
    if (front !== last) {
      if (front && os.starting?.state?.()?.ready !== false && d.compact) {
        // A program's window is there before the press that asked for it is answered, so it is paired here too.
        if (beside && beside !== front && get(beside)) pair = [beside, front];
        home = false; cards = false; beside = null;
      }
      last = front;
    }
    update();
  }

  // ---- The home screen
  const find = h('button.desktop-find', { onclick: () => d.list.open({ find: true }) }, h('span', { svg: icons.search }), h('span', {}, 'Find an app, a file or a command'));
  const grid = h('div.desktop-grid');
  const note = h('p.desktop-beside-note', { hidden: true, role: 'status' });
  const homeScreen = h('div.desktop-home', { hidden: true }, find, note, grid);
  const strip = h('div.desktop-cards', { hidden: true, role: 'region', 'aria-label': 'Open windows' });
  const line = h('div.desktop-edge.desktop-divider', { hidden: true, role: 'separator', tabIndex: 0, 'aria-orientation': 'vertical', 'aria-label': 'Divide the screen' }, h('i'));
  d.over.append(line);

  /** The app under which a window stands. One that another program opened stands under none, but by itself. */
  const appOf = (win) => { const program = win.shows.program && os.records.get('programs', win.shows.program); return program && !program.opened ? program.app : null; };
  const windowsOf = (app) => all().filter((one) => one.shows.program && one.shows.port === undefined && appOf(one) === app);

  function pressApp(id, button) {
    const open = windowsOf(id).filter((one) => one.id !== beside).sort((a, b) => b.layer - a.layer);
    if (open.length < (id === 'terminal' ? 1 : 2)) return d.openApp(id, beside && id === 'terminal' ? { new: true } : {});
    const box = button.getBoundingClientRect();
    const name = os.records.get('apps', id)?.name ?? id;
    d.popups.menu([
      ...open.map((one) => ({ text: d.title(one.id), press: () => d.goTo(one.id) })), null,
      { text: 'New', press: () => d.openApp(id, { new: true }) },
    ], { x: box.left, y: box.bottom, below: true }, { title: name });
  }

  const made = new Map(); // by what it stands for
  function entry(key, picture, press, hold) {
    let one = made.get(key);
    if (!one) {
      const button = h('button.desktop-app');
      one = { button, picture: null, name: h('span.desktop-app-name'), dot: h('i.desktop-dot'), count: h('b.desktop-count'), icon: h('span.desktop-app-icon') };
      button.append(one.icon, h('span.desktop-app-label', {}, one.dot, one.name, one.count));
      button.addEventListener('click', () => one.press(button));
      onHold(button, (at) => one.hold?.(at));
      made.set(key, one);
    }
    one.press = press; one.hold = hold;
    if (one.picture !== picture.key) { one.picture = picture.key; one.icon.replaceChildren(picture.make()); }
    return one;
  }
  function fill(one, name, state = '', count = 0) {
    setText(one.name, name);
    one.dot.hidden = !state;
    one.dot.dataset.state = state;
    one.count.hidden = count < 2;
    setText(one.count, String(count));
    const words = { running: 'running', crashed: 'crashed', waiting: 'waiting for you' }[state];
    one.button.setAttribute('aria-label', [name, words, count > 1 ? `${count} programs` : ''].filter(Boolean).join(', '));
  }

  function drawHome() {
    const parts = [];
    const programs = os.records.all('programs');
    const asked = new Set(os.records.all('questions').map((one) => one.for));
    const apps = os.records.all('apps');
    for (const app of apps) {
      const mine = programs.filter((one) => one.app === app.id && !one.opened);
      const state = mine.some((one) => one.state === 'waiting' || (ALIVE.has(one.state) && asked.has(one.id))) ? 'waiting'
        : mine.some((one) => one.state === 'crashed' && d.windows.main(one.id)) ? 'crashed'
          : mine.some((one) => ALIVE.has(one.state)) ? 'running' : '';
      const one = entry(`app ${app.id}`, { key: `${app.icon} ${app.version} ${app.name}`, make: () => d.icons.icon(app.id) },
        (button) => pressApp(app.id, button), (at) => d.apps.menu(app.id, { ...at, below: undefined }));
      fill(one, app.name, state, mine.filter((program) => ALIVE.has(program.state)).length);
      parts.push(one);
    }
    const place = (name) => { const at = ORDER.indexOf(name); return at < 0 ? ORDER.length : at; };
    for (const [name, screen] of [...d.screens].sort((a, b) => place(a[0]) - place(b[0]))) {
      const one = entry(`screen ${name}`, { key: screen.icon ?? '', make: () => d.icons.screen(screen.icon) },
        () => d.openScreen(name), (at) => d.popups.menu([{ note: `${screen.title} belongs to Harbour OS.` }], at, { title: screen.title }));
      fill(one, screen.title);
      parts.push(one);
    }
    const listed = new Set(apps.map((app) => app.id));
    const others = all().filter((one) => one.shows.program && !listed.has(appOf(one)));
    const extra = others.map((win) => {
      const one = entry(`window ${win.id}`, { key: 'window', make: () => d.icons.screen(icons.window) }, () => d.goTo(win.id),
        (at) => d.popups.menu([{ text: 'Close', press: () => d.act('close', { window: win.id }, { said: `${d.called(win.id)} closed` }) }], at, { title: d.title(win.id) }));
      fill(one, d.called(win.id));
      return one;
    });
    const used = new Set([...parts, ...extra]);
    for (const [key, one] of made) if (!used.has(one)) { one.button.remove(); made.delete(key); }
    const buttons = [...parts.map((one) => one.button)];
    if (extra.length) buttons.push(also, ...extra.map((one) => one.button));
    else also.remove();
    // Only what has moved is moved, so that whoever holds or focuses one keeps it.
    buttons.forEach((button, index) => { if (grid.children[index] !== button) grid.insertBefore(button, grid.children[index] ?? null); });
  }
  const also = h('h2.desktop-also', {}, 'Also open');

  /**
   * The home screen begins below what stands at its top, and it and Open end above what stands at the bottom.
   * `top`: where the first ends, or 0. `under`: how much of the bottom the second takes, or 0.
   */
  function makeWay(top, under) {
    const set = (element, name, value) => { if (element.style[name] !== value) element.style[name] = value; };
    set(homeScreen, 'paddingTop', top && d.root.classList.contains('desktop-at-home') ? `${top - homeScreen.offsetTop + 12}px` : '');
    set(homeScreen, 'paddingBottom', under ? `${under}px` : '');
    set(strip, 'paddingBottom', under ? `${under}px` : '');
  }

  // ---- Open: the windows as cards, the one used last first
  const drawn = new Map(); // window to its card
  function card(id) {
    if (drawn.has(id)) return drawn.get(id);
    const picture = h('span.desktop-card-picture');
    const title = h('span.desktop-card-title');
    const open = h('button.desktop-card-open', { onclick: () => { d.goTo(id); d.said(`${d.called(id)} brought to the front`); } }, title, picture);
    const shut = h('button.desktop-small.desktop-card-shut', { svg: icons.close, onclick: () => close() });
    const element = h('div.desktop-card', { data: { window: id } }, open, shut);
    const close = () => d.act('close', { window: id }, { said: `${d.called(id)} closed` });

    // Pushing a card up closes it. Sideways belongs to the row.
    let from = null, lift = 0, up = false;
    const start = (x, y) => { from = { x, y }; lift = 0; up = false; };
    const move = (x, y, event) => {
      if (!from) return;
      const dx = x - from.x, dy = y - from.y;
      if (!up && Math.hypot(dx, dy) < 8) return;
      if (!up && !(dy < 0 && -dy > Math.abs(dx))) { from = null; return; }
      up = true;
      if (event.cancelable) event.preventDefault();
      lift = Math.min(0, dy);
      element.style.translate = `0 ${lift}px`;
      element.style.opacity = String(Math.max(0.3, 1 + lift / 300));
    };
    const end = (keepIt) => {
      from = null;
      element.style.translate = element.style.opacity = '';
      if (up && !keepIt && lift < -80) close();
    };
    element.addEventListener('touchstart', (event) => { if (event.touches.length === 1) start(event.touches[0].clientX, event.touches[0].clientY); }, { passive: true });
    element.addEventListener('touchmove', (event) => move(event.touches[0].clientX, event.touches[0].clientY, event), { passive: false });
    element.addEventListener('touchend', () => end(false));
    element.addEventListener('touchcancel', () => end(true));
    element.addEventListener('pointerdown', (event) => {
      if (event.pointerType !== 'mouse' || event.button !== 0) return;
      start(event.clientX, event.clientY);
      const { pointerId } = event;
      // Captured only once it is being pushed, or a press wouldn't reach the button in the card.
      const moved = (next) => {
        if (next.pointerId !== pointerId) return;
        move(next.clientX, next.clientY, next);
        if (up && !element.hasPointerCapture(pointerId)) try { element.setPointerCapture(pointerId); } catch { /* it is gone already */ }
      };
      const done = (next) => {
        if (next.pointerId !== pointerId) return;
        for (const [on, kind, fn] of heard) on.removeEventListener(kind, fn);
        end(next.type !== 'pointerup');
      };
      const heard = [[window, 'pointermove', moved], [window, 'pointerup', done], [window, 'pointercancel', done], [element, 'lostpointercapture', done]];
      for (const [on, kind, fn] of heard) on.addEventListener(kind, fn);
    });
    element.addEventListener('click', (event) => { if (up) { event.stopPropagation(); event.preventDefault(); up = false; } }, true);
    const one = { element, open, title, picture, shut, key: null };
    drawn.set(id, one);
    return one;
  }
  function drawCards() {
    const list = [...all()].sort((a, b) => b.layer - a.layer);
    for (const [id, one] of drawn) if (!get(id)) { one.element.remove(); drawn.delete(id); }
    list.forEach((record, index) => {
      const one = card(record.id);
      const name = d.title(record.id);
      setText(one.title, name);
      const called = d.called(record.id);
      one.open.setAttribute('aria-label', called);
      one.shut.setAttribute('aria-label', `Close ${called}`);
      one.shut.title = 'Close';
      // A terminal can be pictured by what it shows. A page belongs to another site, so it has its icon.
      const win = d.windows.map.get(record.id);
      const terminal = win?.program && !win.extra && !(record.side === 'page' && win.page);
      const text = terminal ? os.permissions.hide(String(os.programs.text(win.program) ?? '')).replace(/\s+$/, '').split('\n').slice(-18).join('\n') : '';
      const app = appOf(record);
      const key = text ? `text ${text}` : `icon ${record.shows.screen ?? app}`;
      if (one.key !== key) {
        one.key = key;
        one.picture.replaceChildren(text ? h('pre', {}, text) : record.shows.screen ? d.icons.screen(d.screens.get(record.shows.screen)?.icon) : d.icons.icon(app));
      }
      if (strip.children[index] !== one.element) strip.insertBefore(one.element, strip.children[index] ?? null);
    });
    if (!list.length) strip.replaceChildren(h('p.muted.desktop-no-cards', {}, 'Nothing is open.'));
    else strip.querySelector('.desktop-no-cards')?.remove();
  }

  // ---- The line between two
  function setRatio(to) { ratio = to; keep(); update(); }
  line.addEventListener('keydown', (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    setRatio(RATIOS[Math.max(0, Math.min(2, RATIOS.indexOf(ratio) + step))]);
  });
  line.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const was = ratio;
    d.windows.pull(line, event, {
      givenUp() { setRatio(was); },
      moved(next) { ratio = Math.max(RATIOS[0], Math.min(RATIOS[2], (next.clientX - d.room.left) / d.room.width)); d.windows.placeAll(); placeLine(); },
      done() { setRatio(RATIOS.reduce((best, one) => (Math.abs(one - ratio) < Math.abs(best - ratio) ? one : best))); },
    });
  });
  function placeLine() {
    line.hidden = seen.length < 2 || !d.compact;
    if (line.hidden) return;
    Object.assign(line.style, { left: `${d.room.left + Math.round((d.room.width - LINE) * ratio)}px`, top: `${d.room.top}px`, height: `${d.room.height - (d.notices?.below ?? 0)}px` }); // it ends where the windows do
    line.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
  }

  // ---- Coming up from its icon, and going back there
  function iconOf(id) {
    const record = get(id);
    if (!record) return null;
    const key = record.shows.screen ? `screen ${record.shows.screen}` : `app ${appOf(record)}`;
    const one = made.get(key) ?? made.get(`window ${id}`);
    const box = one?.icon.getBoundingClientRect();
    return box?.width ? box : null;
  }
  function zoom(id, out) {
    const win = d.windows.map.get(id);
    if (!win || d.still()) return;
    if (out) { win.going = true; d.windows.placeAll(); }
    const box = iconOf(id);
    const { style } = win.element;
    const full = { transform: style.transform || 'none', opacity: 1 };
    const small = box
      ? { transform: `translate(${box.left - d.room.left}px, ${box.top - d.room.top}px) scale(${box.width / (parseFloat(style.width) || d.room.width)}, ${box.height / (parseFloat(style.height) || d.room.height)})`, opacity: 0.3 }
      : { transform: `translate(${d.room.width * 0.4}px, ${d.room.height * 0.4}px) scale(0.2)`, opacity: 0 };
    if (!win.element.animate) { win.going = false; return; }
    const run = win.element.animate(out ? [full, small] : [small, full], { duration: TIME, easing: 'ease' });
    if (out) run.finished.catch(() => {}).then(() => { win.going = false; d.windows.placeAll(); });
  }

  // ---- Back: every step forward is one entry in the browser's history
  let pushed = Number(history.state?.harbour) || 0, travelling = 0, asked = false;
  const depth = () => (d.compact ? (seen.length || cards || beside ? 1 : 0) + d.popups.count : 0);
  function keepHistory() {
    // Until things are ready, what was in front isn't back yet, so a reload's history stays as it is.
    if (travelling || os.starting?.state?.()?.ready === false) return;
    const want = depth();
    while (pushed < want) history.pushState({ harbour: ++pushed }, '');
    if (pushed > want) {
      const by = pushed - want;
      pushed = want;
      travelling = setTimeout(() => { travelling = 0; }, 1000);
      history.go(-by);
    }
  }
  const soon = () => { if (asked) return; asked = true; setTimeout(() => { asked = false; keepHistory(); }, 0); };
  window.addEventListener('popstate', (event) => {
    if (travelling) { clearTimeout(travelling); travelling = 0; soon(); return; }
    const to = Number(event.state?.harbour) || 0;
    const back = to < pushed;
    pushed = to;
    if (back && d.compact) {
      if (d.popups.count) d.popups.closeTop();
      else if (beside) show(beside);
      else if (cards || seen.length) goHome();
    }
    soon();
  });

  // ---- What all of this looks like now
  let updating = false;
  function update() {
    if (updating) return;
    updating = true;
    try {
      const compact = d.compact;
      const before = seen;
      seen = compact ? shown() : [];
      const atHome = compact && !cards && !seen.length;
      d.root.classList.toggle('desktop-at-home', atHome);
      homeScreen.hidden = !compact;
      homeScreen.classList.toggle('covered', compact && !atHome);
      const opens = strip.hidden && compact && cards;
      strip.hidden = !compact || !cards;
      note.hidden = !beside;
      setText(note, beside ? `Choose what to put beside ${d.title(beside)}.` : '');
      homeScreen.style.setProperty('--columns', String(d.now === 'phone' ? (innerWidth > innerHeight ? 6 : 4) : innerWidth > innerHeight ? 8 : 6));
      if (compact) drawHome();
      else for (const win of d.windows.map.values()) win.going = false;
      if (compact && cards) drawCards();
      if (opens) strip.scrollLeft = 0; // the browser would keep where it was left
      d.windows.placeAll();
      placeLine();
      d.notices.makeRoom(); // before anything goes to its icon
      if (compact && !before.length) for (const id of seen) zoom(id, false);
      if (compact && atHome) for (const id of before) if (get(id)) zoom(id, true);
      d.dock?.drawBar({ home: atHome, cards, open: all().length });
      d.notices.questions();
      d.windows.drawAll();
      d.titles();
      if (compact) keep();
      soon();
    } finally { updating = false; }
  }

  /** The view has changed to another one. What was in front stays in front. */
  function changed(was) {
    if (!was || (was !== 'desktop' && d.compact)) return; // at the start, and between phone and tablet, nothing changes
    cards = false; beside = null;
    home = !d.front();
    last = d.front();
  }

  return {
    elements: [homeScreen, strip],
    decide, shown, isShown, slot, show, makeWay, placeLine, goHome, openCards, gone, sync, update, load, changed, tell, hush, soon,
    get chosen() { return chosen; },
    get cards() { return cards; },
    get wide() { return wide(); },
    choose(value) {
      if (!VALUES.includes(value)) throw Object.assign(new Error('The view is `automatic`, `phone`, `tablet` or `desktop`.'), { code: 'bad_input' });
      chosen = value;
      try { localStorage.setItem(KEY, value); } catch { /* it lasts until the page is reloaded */ }
    },
    read,
    /** "Put another beside it": the next app that is pressed takes the right half. */
    putBeside(id) { goHome(); beside = id; update(); },
  };
}
